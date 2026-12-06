"""Helpers for the image-processing notebooks.

`survey_trilogy_params`, `select_rgb_bands` and `wcs_flips` are copies of the
functions used by the release pipeline (slcomp-dev, `03_Cutouts/trilogyaux.py`
and `03_Cutouts/cutouts_utils.py`), so the images made here match the PNGs in
the bucket.
"""

import io
import shutil
import subprocess
import tempfile
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from astropy.io import fits
from astropy.visualization import make_lupton_rgb
from astropy.wcs import WCS, FITSFixedWarning
from minio import Minio
from PIL import Image
from trilogy import Trilogy

BUCKET = "slcomp"
CACHE = Path(__file__).parent / "data"

client = Minio(
    "l5s5a0sibv6w.share.zrok.io",
    access_key="slcomp",
    secret_key="slcomp@data",
    secure=True,
)


def read_index(key):
    """Read a Parquet index of the bucket (e.g. ``Cutouts/FITS.parquet``)."""
    return pd.read_parquet(io.BytesIO(client.get_object(BUCKET, key).data))


def fetch(file_path):
    """Download ``Cutouts/<file_path>`` once into ``data/`` and return the local path."""
    local = CACHE / file_path
    if not local.exists():
        client.fget_object(BUCKET, f"Cutouts/{file_path}", str(local))
    return local


def survey_trilogy_params(survey, size, rgb=False):
    """Trilogy parameters used for the release, per survey, cutout size and mode."""
    params = {
        "correctbias": True,
        "combine": "sum",
        "samplesize": 20000,
        "stampsize": 20000,
        "maxstampsize": 20000,
        "colorsatfac": 1.0,
    }
    if survey == "CFHTLenS":
        params.update(noiselum=0.08, noisesig=1.0, noisesig0=1.0, satpercent=1e-2)
    elif survey == "CS82":
        params.update(noiselum=0.10, noisesig=2.0, noisesig0=1.0, satpercent=1e-3)
    elif survey == "DES":
        params.update(noiselum=0.175, noisesig=4.0, noisesig0=1.0, satpercent=1e-3)
    elif survey == "HSC":
        params.update(noiselum=0.15, noisesig=3.5, noisesig0=0.1, satpercent=1e-3)
    elif survey == "DESI Legacy":
        params.update(noiselum=0.10, noisesig=2.25, noisesig0=0.1, satpercent=1e-2)
    elif survey == "RCSLenS":
        params.update(noiselum=0.12, noisesig=3.2, noisesig0=0.1, satpercent=1e-3)
    elif survey == "KiDS":
        params.update(noiselum=0.50, satpercent=1e-3)
        if not rgb:
            if size == "20asec":
                params.update(noisesig=27.5, noisesig0=3.0, samplesize=100)
            else:
                params.update(
                    correctbias=False,
                    noisesig=1.0,
                    noisesig0=0.001,
                    satpercent=0.25,
                    samplesize=1200,
                )
        else:
            params.update(
                combine="average", correctbias=False, noisesig=2.5, noisesig0=1.0
            )
            if size == "20asec":
                params.update(samplesize=50, satpercent=0.25)
            else:
                params.update(samplesize=100, satpercent=1e-3)
    else:
        raise ValueError(f"No Trilogy parameters for {survey!r}")
    return params


def select_rgb_bands(files, survey):
    """Rows of ``files`` (one system, survey and size) used as R, G, B, or None.

    R is the reddest available of i, z, y (i, y, z for CFHTLenS and RCSLenS,
    where y is the second i filter), G is r and B is g; all from the same tile.
    """
    red_priority = (
        ("i", "y", "z") if survey in ("CFHTLenS", "RCSLenS") else ("i", "z", "y")
    )
    red = next(
        (
            files[files.band == b].iloc[0]
            for b in red_priority
            if (files.band == b).sum() == 1
        ),
        None,
    )
    green, blue = files[files.band == "r"], files[files.band == "g"]
    if red is None or len(green) != 1 or len(blue) != 1:
        return None
    rows = red, green.iloc[0], blue.iloc[0]
    if len({row.tile for row in rows}) != 1:
        return None
    return rows


def as_tuple(paths):
    """One FITS path, or (R, G, B) paths, as a tuple."""
    return (paths,) if isinstance(paths, (str, Path)) else tuple(paths)


def cutout_paths(fits_index, jname, survey, size="20asec"):
    """Local (R, G, B) FITS paths of a cutout, or the single band when there is only one."""
    files = fits_index[
        (fits_index.JNAME == jname)
        & (fits_index.survey == survey)
        & (fits_index.cutout_size == size)
    ]
    rows = select_rgb_bands(files, survey) if len(files) > 1 else [files.iloc[0]]
    if rows is None:
        raise ValueError(f"No R, G, B bands from one tile for {jname} in {survey}")
    return tuple(fetch(row.file_path) for row in rows)


def image_hdu(path):
    """First HDU with data (HSC cutouts keep the image in extension 1)."""
    with fits.open(path) as hdul:
        hdu = next(h for h in hdul if h.data is not None)
        return hdu.data.astype(float), hdu.header


def wcs_flips(path):
    """(flip_lr, flip_tb) that make a Trilogy image North up, East left."""
    data, header = image_hdu(path)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", FITSFixedWarning)
        wcs = WCS(header, naxis=2)
    if not wcs.has_celestial:
        return False, False
    ny, nx = data.shape[-2:]
    c0, c_dx, c_dy = wcs.all_pix2world(
        [[nx / 2, ny / 2], [nx / 2 + 1, ny / 2], [nx / 2, ny / 2 + 1]], 1
    )
    dra = ((c_dx[0] - c0[0] + 180) % 360) - 180
    return bool(dra > 0), bool(c_dy[1] - c0[1] < 0)


def orient(image, reference_fits):
    """Flip an image (row 0 at the top, FITS row 0 at the bottom) to North up, East left."""
    flip_lr, flip_tb = wcs_flips(reference_fits)
    if flip_lr:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if flip_tb:
        image = image.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    return image


def trilogy_image(paths, survey, size, **overrides):
    """Trilogy image from one FITS path (grayscale) or an (R, G, B) tuple of paths."""
    paths = as_tuple(paths)
    params = survey_trilogy_params(survey, size, rgb=len(paths) == 3)
    params.update(overrides)
    if len(paths) == 1:
        images, channels = str(paths[0]), "L"
    else:
        images, channels = {c: [str(p)] for c, p in zip("RGB", paths)}, "RGB"
    noiselums = dict.fromkeys(channels, params["noiselum"])
    image = Trilogy(
        images=images, noiselums=noiselums, auto_adjust=False, verbose=False, **params
    ).run()
    return orient(image, paths[0])


def lupton_image(paths, Q, stretch):
    """Lupton et al. (2004) image (`astropy.visualization.make_lupton_rgb`)."""
    paths = as_tuple(paths)
    bands = [image_hdu(p)[0] for p in paths]
    rgb = make_lupton_rgb(*(bands * 3)[:3], Q=Q, stretch=stretch)
    return orient(Image.fromarray(np.flipud(rgb)), paths[0])


def stiff_image(paths):
    """STIFF (Bertin 2012) image, with the options used for the paper; needs ``stiff``."""
    paths = as_tuple(paths)
    with tempfile.TemporaryDirectory() as tmp:
        inputs = []
        for i, p in enumerate(paths):
            data, header = image_hdu(p)
            inputs.append(f"{tmp}/{i}.fits")
            fits.writeto(inputs[-1], data, header)
        out = f"{tmp}/out.tif"
        subprocess.run(
            [
                shutil.which("stiff"),
                *inputs,
                "-OUTFILE_NAME",
                out,
                "-BITS_PER_CHANNEL",
                "8",
            ]
            + ["-GAMMA_TYPE", "REC.709", "-SATUR_LEVEL", "100000"]
            + ["-VERBOSE_TYPE", "QUIET", "-WRITE_XML", "N", "-COPY_HEADER", "N"],
            check=True,
            capture_output=True,
        )
        image = Image.open(out).convert("RGB")
    return orient(image, paths[0])
