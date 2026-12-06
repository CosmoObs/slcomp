"""Export notebook MOCs as static Mollweide overlays (not object-selection masks).

Run manually when updating footprints; regular website builds use the versioned
WebP images and manifest, without contacting CDS. Cached FITS are kept in .cache/.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import time
from urllib.parse import quote
from urllib.request import urlopen

import astropy.units as u
from astropy.coordinates import SkyCoord
from mocpy import MOC
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter

ROOT = Path(__file__).resolve().parent
LOCAL = ROOT.parent / 'notebooks/footprints/data/mocs'
SOURCES = ROOT / 'footprint-sources'
CACHE = ROOT / '.cache/footprints'
OUTPUT = ROOT / 'public/footprints'
WIDTH, HEIGHT = 2048, 1024
# Display-only smoothing in projected pixels; source MOCs stay unchanged.
CLOSING_RADIUS = 12
BUFFER_RADIUS = 3
SMOOTHING_SIGMA = 3


def smooth_coverage(pixels, valid):
    """Join nearby cells, buffer and round outlines inside the sky ellipse."""
    padding = CLOSING_RADIUS + BUFFER_RADIUS + 1
    mask = np.pad(pixels.astype(bool), padding)
    # Disk closing bridges small gaps without rectangular filter artifacts.
    dilated = distance_transform_edt(~mask) <= CLOSING_RADIUS
    closed = distance_transform_edt(dilated) > CLOSING_RADIUS
    buffered = distance_transform_edt(~closed) <= BUFFER_RADIUS
    rounded = gaussian_filter(buffered.astype(np.float32), SMOOTHING_SIGMA) >= .5
    return (rounded[padding:-padding, padding:-padding] & valid).astype(np.uint8)

# Labels name the release used by the catalog (cutouts, photometric or spectroscopic
# cross-match). Where no MOC of that release exists, the label names the coverage drawn.
# CDS viz-bin/moc was down on 2026-12-04; new sources use the CDS MocServer.
MOCSERVER = 'https://alasky.cds.unistra.fr/MocServer/query?get=moc&fmt=fits&ID='


def mocserver(identifier):
    return MOCSERVER + quote(identifier, safe='/')


LEGACY_DR8 = ['https://cdsarc.cds.unistra.fr/ftp/VII/292/tab_7292_1_VII_292_north.moc.fits',
              'https://cdsarc.cds.unistra.fr/ftp/VII/292/tab_7292_2_VII_292_south.moc.fits']
SPECS = [
    # Cutouts: DESI Legacy DR10 (HiPS coverage of the DR10 colour images).
    ('legacy-dr10', 'DESI Legacy DR10', ['surveys'], '#80a7ec', 'extended', [mocserver('CDS/P/DESI-Legacy-Surveys/DR10/color')]),
    # Photometric cross-match: DESI Legacy DR9, which is not in VizieR; DR8 (VII/292) covers the same sky.
    ('legacy-dr9', 'DESI Legacy DR9 (DR8 coverage)', ['photometry'], '#5f86d6', 'legacy', LEGACY_DR8),
    ('des', 'DES DR2', ['surveys', 'photometry'], '#85c89a', 'extended', ['II/371/des_dr2']),
    # HSC PDR3: HEALPix order-11 cells of pdr3_wide/pdr3_dud.mosaic_hpx11, from the HSC CAS
    # (notebooks/footprints/data/hscReleaseQuery.py).
    ('hsc', 'HSC PDR3', ['surveys', 'photometry'], '#72d0cf', 'combined', [
        'source:hsc_pdr3_wide_moc.fits', 'source:hsc_pdr3_dud_moc.fits']),
    # Cutouts: KiDS DR4.0 tiles. No MOC of the DR4 release exists; the KiDS DR4 source
    # catalogue of Nakoneczny et al. (2021) covers it.
    ('kids-dr4', 'KiDS DR4 (J/A+A/649/A81 coverage)', ['surveys'], '#ed8694', 'extended', [mocserver('CDS/J/A+A/649/A81/all')]),
    # Photometric cross-match: KiDS DR3.
    ('kids', 'KiDS DR3', ['photometry'], '#c9606f', 'extended', ['II/347/kids_dr3']),
    ('rcslens', 'RCSLenS', ['surveys'], '#bd99df', 'extended', ['J/A+A/584/A44/table3']),
    ('cs82', 'CS82', ['surveys', 'photometry'], '#dfd283', 'extended', ['J/A+A/578/A79/tablea1']),
    ('cfhtlens', 'CFHTLenS / CFHTLS', ['surveys', 'photometry'], '#eba56e', 'cfht', ['II/317/cfhtls_w']),
    # SDSS DR17 photometry and spectra; DR17 has no new imaging after DR16 (V/154).
    ('sdss', 'SDSS DR17 (DR16 coverage)', ['photometry', 'spectroscopy'], '#adb7c6', 'extended', ['V/154/sdss16']),
    ('delve', 'DELVE DR2', ['photometry'], '#dca1d3', 'raw', ['local:moc_delve_objects.fits']),
]
for sid, label, tables, color in [
    ('gama', 'GAMA DR3', ['J/MNRAS/474/3875/gamadr3'], '#8aa4ed'),
    ('ozdes', 'OzDES DR2', [mocserver('CDS/J/MNRAS/496/19/ozdesdr2')], '#88caa5'),
    ('wigglez', 'WiggleZ DR1', ['J/MNRAS/401/1429/wigglez1'], '#bd99df'),
    ('2slaq', '2SLAQ QSO', ['J/MNRAS/392/19/2slaqqso'], '#ee8796'),
    ('2df', '2dFGRS', ['VII/250/2dfgrs'], '#d7d07e'),
    ('6df', '6dFGS DR3', ['VII/259/spectra'], '#aa9bdf'),
    ('lamost', 'LAMOST DR7 LRS', ['V/156/dr7lrs'], '#dc8e83'),
    ('ssrs', 'SSRS2', ['J/AJ/116/1/galaxies'], '#72c8d6'),
    ('lcrs', 'LCRS', ['VII/203/catalog'], '#a9b4c1'),
    ('vipers', 'VIPERS PDR2', [mocserver('CDS/J/A+A/609/A84/vipersw1'), mocserver('CDS/J/A+A/609/A84/vipersw4')], '#e6ad7b'),
    ('deep2', 'DEEP2 DR4', ['III/268/deep2all'], '#80baca'),
    # zCOSMOS-bright DR3 (20k); the group catalogue built from it gives the coverage.
    ('zcosmos', 'zCOSMOS DR3', ['J/ApJ/753/121/table5'], '#bd92ca'),
    ('ages', 'AGES', ['J/ApJS/200/8/table2'], '#87bfa6'),
    ('mgc', 'MGC', ['VII/240/mgczcat'], '#86a8df'),
    ('2mrs', '2MRS', ['J/ApJS/199/26/table3'], '#e1838a'),
    ('pscz', 'PSCz', ['VII/221/pscz'], '#dfb481'),
    ('cfa', 'CfA ZCAT', ['VII/193/zcat'], '#83acdb'),
]:
    SPECS.append((sid, label, ['spectroscopy'], color, 'combined' if len(tables) == 2 else 'extended', tables))
SPECS.append(('vvds', 'VVDS', ['spectroscopy'], '#e0ca7e', 'vvds', [
    f'J/A+A/559/A14/{table}' for table in ('cdfsdeep', 'f02deep', 'f02udeep', 'f10wide', 'f14wide', 'f22wide')]))


# CFHTLS Deep: the four 1 deg2 fields of the II/317 ReadMe; its VizieR MOC is incomplete.
CFHTLS_DEEP = [('02:25:59', '-04:29:40'), ('10:00:28', '+02:23:30'),
               ('14:19:27', '+52:40:56'), ('22:15:31', '-17:43:56')]


def cfhtls_deep_moc(side=1.0, order=9):
    mocs = []
    for ra, dec in CFHTLS_DEEP:
        centre = SkyCoord(ra, dec, unit=(u.hourangle, u.deg))
        half = side / 2 / np.cos(centre.dec.radian)
        corners = SkyCoord(centre.ra.deg + np.array([-half, half, half, -half]),
                           centre.dec.deg + np.array([-1, -1, 1, 1]) * side / 2, unit='deg')
        mocs.append(MOC.from_polygon_skycoord(corners, max_depth=order))
    return mocs[0].union(*mocs[1:]).extended()


def source_path(source, offline):
    if source.startswith('local:'):
        return LOCAL / source[6:]
    if source.startswith('source:'):
        return SOURCES / source[7:]
    path = CACHE / (hashlib.sha256(source.encode()).hexdigest()[:20] + '.fits')
    if path.exists():
        return path
    if offline:
        raise RuntimeError(f'Missing cached MOC: {source}')
    url = source if source.startswith('https:') else f'https://cdsarc.cds.unistra.fr/viz-bin/moc/{source}?order=11'
    for attempt in range(3):
        try:
            with urlopen(url, timeout=45) as response:
                data = response.read()
            if not data.startswith(b'SIMPLE'):
                raise ValueError(f'Expected FITS from {url}')
            path.write_bytes(data)
            return path
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def combine(paths, operation):
    mocs = [MOC.load(str(p), 'fits') for p in paths]
    if operation == 'extended':
        return mocs[0].extended()
    if operation == 'raw':
        return mocs[0]
    if operation in ('legacy', 'combined'):
        return mocs[0].extended().union(mocs[1].extended()).extended()
    if operation == 'cfht':
        return mocs[0].extended().union(cfhtls_deep_moc()).extended()
    if operation == 'vvds':
        # Each of the six VVDS tables is extended before union, then once again.
        result = mocs[0].extended()
        for moc in mocs[1:]:
            result = result.union(moc.extended())
        return result.extended()
    raise ValueError(operation)


def inverse_projection():
    # Pixel centers, with the exact inverse of the browser's RA-left Mollweide.
    x, y = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 4 * np.sqrt(2) - 2 * np.sqrt(2),
                       (np.arange(HEIGHT) + .5) / HEIGHT * 2 * np.sqrt(2) - np.sqrt(2))
    theta = np.arcsin(-y / np.sqrt(2))
    lon = np.pi * x / (2 * np.sqrt(2) * np.cos(theta))
    valid = (x / (2 * np.sqrt(2))) ** 2 + (y / np.sqrt(2)) ** 2 <= 1
    ra = (-np.rad2deg(lon[valid])) % 360
    dec = np.rad2deg(np.arcsin(np.clip((2 * theta[valid] + np.sin(2 * theta[valid])) / np.pi, -1, 1)))
    return valid, ra * u.deg, dec * u.deg


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true', help='Only use local/cached FITS')
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    sources = sorted({source for spec in SPECS for source in spec[5]})
    with ThreadPoolExecutor(max_workers=6) as pool:
        paths = dict(zip(sources, pool.map(lambda src: source_path(src, args.offline), sources)))
    valid, ra, dec = inverse_projection()
    layers = []
    rendered = {}
    for sid, label, groups, color, operation, refs in SPECS:
        moc = combine([paths[r] for r in refs], operation)
        pixels = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
        pixels[valid] = moc.contains_lonlat(ra, dec).astype(np.uint8)
        if not pixels.any():
            raise ValueError(f'Empty rendered footprint: {sid}')
        pixels = smooth_coverage(pixels, valid)
        if not pixels.any():
            raise ValueError(f'Empty smoothed footprint: {sid}')
        image = Image.fromarray(pixels).convert('P')
        rgb = [int(color[i:i+2], 16) for i in (1, 3, 5)]
        image.putpalette([0, 0, 0] + rgb + [0] * (256 * 3 - 6))
        buffer = io.BytesIO()
        image.info['transparency'] = 0
        image.convert('RGBA').save(buffer, format='WEBP', lossless=True, method=6)
        rendered[f'{sid}.webp'] = buffer.getvalue()
        # Draw the inner edge of the smoothed display coverage.
        eroded = np.asarray(Image.fromarray(pixels).filter(ImageFilter.MinFilter(5)))
        border = Image.fromarray(pixels - eroded).convert('P')
        border.putpalette([0, 0, 0] + rgb + [0] * (256 * 3 - 6))
        buffer = io.BytesIO()
        border.info['transparency'] = 0
        border.convert('RGBA').save(buffer, format='WEBP', lossless=True, method=6)
        rendered[f'{sid}-border.webp'] = buffer.getvalue()
        layers.append(dict(id=sid, label=label, groups=groups, color=color, image=f'{sid}.webp', border=f'{sid}-border.webp',
                           displayed_pixels=int(pixels.sum()), operation=operation, moc_order=int(moc.max_order), sky_fraction=float(moc.sky_fraction),
                           sources=[dict(source=r, sha256=hashlib.sha256(paths[r].read_bytes()).hexdigest()) for r in refs]))
        print(f'{label}: {moc.sky_fraction:.6f} of sky, {pixels.sum()} displayed pixels', flush=True)
    manifest = dict(projection='Mollweide', frame='ICRS', width=WIDTH, height=HEIGHT,
                    generated_at=datetime.now(timezone.utc).isoformat(),
                    source_notebook='notebooks/footprints/footprints.ipynb', mocpy_version='0.20.0',
                    visualization=dict(closing_radius_px=CLOSING_RADIUS, buffer_radius_px=BUFFER_RADIUS, gaussian_sigma_px=SMOOTHING_SIGMA),
                    note='Smoothed and buffered visualizations of survey MOCs; labels name the release used by the catalog, and the coverage drawn when it differs; source coverage statistics are unchanged. Not exact survey selection functions.',
                    layers=layers)
    # Do not overwrite versioned assets until every source and mask succeeds.
    for name, data in rendered.items():
        (OUTPUT / name).write_bytes(data)
    # Remove overlays of layers that are no longer defined.
    for path in OUTPUT.iterdir():
        if path.suffix in ('.png', '.webp') and path.name not in rendered:
            path.unlink()
    (OUTPUT / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')


if __name__ == '__main__':
    main()
