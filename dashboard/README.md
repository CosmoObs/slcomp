# LaStBeRu Dashboard

Interactive dashboard for exploring astronomical lens data.

## Features
* Search by JNAME, any catalogue name (`Original_ID`, `Alternative_Name`) or reference
* Cone search around RA/Dec (degrees or sexagesimal), nearest first
* Filters by system class, lens/source type, survey with images, reference, RA/Dec and redshifts
* Sky map
* Record and consolidated parameter tables
* Image cutout gallery

## Requirements

The dashboard uses Node 24 LTS/npm 11, React 19, Material UI 9 and Vite 8.
The bucket exporter (`prepare_data.py`) uses Python 3.14, pandas 3 and PyArrow. TypeScript stays
on the 6.0 patch line because the ESLint integration currently supports versions below
6.1; see [typescript-eslint compatibility](https://typescript-eslint.io/users/dependency-versions/).

## Quick Start
```bash
nvm use          # Node 24 LTS, npm 11
npm ci
npm run dev      # http://localhost:5173
```

## Data Files (place in `public/data/`)
| File | Source in the bucket | Purpose |
|------|----------------------|---------|
| `database.json` | `Data/Database.csv` | One row per literature record |
| `consolidated_database.json` | `Data/Consolidated_Data.csv` | One row per system |
| `cutouts.json` | `Cutouts/Processed_Cutouts.parquet` + `Cutouts/FITS.parquet` | 20″ images; single-band images take the band of the FITS file with the same stem, RGB images are `trilogy` or `lsb` |

`npm run dev` and `npm run build` generate `catalog.json` and
`objects/<bucket>.json` from these source files. The index carries, per system,
the consolidated position and redshifts, `System_Class`, `Lens_Type`,
`Source_Type`, all record names, reference indexes, surveys with images and
record/image counts; it also lists the reference strings once. 256 deterministic
shards keep every non-empty value of the detail rows, in source order. A selected
object loads its shard on demand, with a two-minute inactive cache. The three
large source datasets are omitted from `dist/`. No bucket credentials or network
requests are needed by this export step.

## Search

`src/catalogSearch.js` is shared by the app and `tests/catalog-search.test.mjs`.

* **Names:** the query, ignoring case, spaces and underscores, must occur in the
  JNAME or in one of the system's names (`SDSS J1243+2455` matches
  `SDSSJ1243+2455`). The result list shows the matching name.
* **References:** every word of the query must occur in one reference string
  (`storfer 2024`, or a DOI fragment).
* **Cone search:** RA in degrees or `h:m:s`, Dec in degrees or `d:m:s`, radius
  in arcsec, arcmin or degrees. Results are sorted by separation (haversine).
  "Search around" on an object starts a 60″ cone at its position.
* **Facets** (system class, lens type, source type, survey with images,
  reference) combine with AND across groups and OR within a group.

On the full catalog (30,824 systems) the index builds once in about 35 ms and a
filter pass takes at most about 7 ms in Node 26, so the filtering runs on the main
thread without a WebAssembly engine; the cost that users notice is the network.

## Theming
Edit `src/theme.ts` (palette, breakpoints, shadows, transitions).


## Scripts
```bash
npm run dev    # Start dev server
npm run build  # Production bundle
npm run lint   # ESLint, including scripts/configuration; zero warnings
npm run typecheck # TypeScript source and Vite configuration
npm run check  # Lint, typecheck and export regression tests
npm test       # Export/provenance regression tests
```

## Deployment (GitHub Pages)
When deploying to `https://<user>.github.io/<repo>/` you must build with the correct base path so that static JSON (in `public/data/`) and bundled assets resolve properly.

```bash
# Example for this repository if the dashboard lives at /slcomp/
export BASE_PATH=/slcomp/
npm run build
```

`.github/workflows/dashboard-ci.yml` checks pull requests with deterministic
example data, without bucket credentials. It runs the Python export test, lint, type checking, JavaScript regression
tests, the production build and artifact checks (Pages paths, all 256 detail
shards, WebP assets and omission of redundant source catalogs).

`.github/workflows/deploy.yml` exports real data from the S3 bucket (RustFS)
with the repository secrets `S3_ENDPOINT_URL`, `S3_ACCESS_KEY` and
`S3_SECRET_KEY` (read-only user), builds with `VITE_S3_ENDPOINT` for image URLs, and publishes the
Pages artifact after a push to `main` or `streamlit`, or a manual run on either
branch. Both workflows use Ubuntu 24.04, Node 24, dependency caches and Actions
pinned to release commit hashes. Deployment permissions belong to the deploy
job. Both build checkouts disable credential persistence. Dependabot checks npm
dependencies and Actions monthly, allowing Node 24 type updates and TypeScript
6.0 patches. Newer Node types or TypeScript versions require a coordinated runtime
or ESLint migration; the ignore rules in `.github/dependabot.yml` must be reviewed
when that compatibility changes.

Install the reproducible exporter environment with:

```bash
python3.14 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements-deploy.txt
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
# Export real data; without keys the bucket is read anonymously:
S3_ENDPOINT_URL=l5s5a0sibv6w.share.zrok.io .venv/bin/python prepare_data.py
```

To refresh the Python lock after editing `requirements-deploy.in`, from the
repository root:

```bash
uv pip compile dashboard/requirements-deploy.in --python-version 3.14 \
  --generate-hashes -o dashboard/requirements-deploy.txt
```

The fixture generator (`node scripts/prepare-ci-data.mjs`) overwrites
`public/data/` and is intended for a disposable checkout. Keep real local data
when building outside CI. After a Pages build, run
`node scripts/check-build.mjs` to validate the artifact. The browser loads
`<BASE_URL>data/catalog.json` and object shards; ensure `BASE_PATH` includes the
repository subpath and trailing slash when publishing.


## Sky coverage layers

The map's **Layers** menu groups 30 MOC overlays into imaging surveys,
photometry and spectroscopy, with independent survey toggles. Layers start off
and use bright outlines by default; the menu also offers an area view at 45%
opacity. They do not filter catalog objects, and share the map's pan/zoom transform.
Lossless WebP overlays retain transparency. Only active layers are loaded; decoded
bitmaps are sized to 1024×512, reused while selected, and explicitly released on
deselection/unmount. Selected layers are composited once so each pan/zoom draws
one texture. The pulse uses a small drawing region at at most 30 fps, pauses
outside the viewport or in a hidden tab, and stops if the selected point is off
screen. Canvas pixel ratio is capped at 2.

The versioned files in `public/footprints/` follow the MOC definitions of
`notebooks/footprints/footprints.ipynb`, including its
`.extended()` operations. Each label names the release the catalog uses: DESI
Legacy DR10 and KiDS DR4 for the cutouts, DESI Legacy DR9 and KiDS DR3 for the
photometric cross-match, HSC PDR3, SDSS DR17, OzDES DR2 and VIPERS PDR2. Where
no MOC of that release exists, the label also names the coverage drawn: DR8
(VII/292) for DESI Legacy DR9, DR16 imaging (V/154) for SDSS DR17, and the KiDS
DR4 source catalogue J/A+A/649/A81 for KiDS DR4. HSC PDR3 uses the HEALPix
order-11 cells of `pdr3_{wide,dud}.mosaic_hpx11` from the HSC CAS, kept in
`footprint-sources/`. CFHTLS Deep is drawn as the four 1 deg² fields of the
II/317 ReadMe, since its VizieR MOC is incomplete. These are visualizations of catalog/HiPS MOC coverage, not exact survey selection
functions. Display masks at 2048×1024 use disk closing (12 px), a small buffer
(3 px), and Gaussian smoothing (sigma 3 px) to join nearby fragments and round
contours. Smoothing is applied only to the display assets, clipped to the sky
ellipse; source MOCs, their sky fractions and catalog data remain unchanged.
`manifest.json` records source identifiers, input SHA-256, MOC order, sky fraction
generation time and display smoothing parameters. Network services are only needed during regeneration:

```bash
pip install -r requirements-footprints.txt
python prepare_footprints.py
# Reuse all previously downloaded FITS without contacting CDS:
python prepare_footprints.py --offline
```

Raw downloaded FITS remain in the ignored `.cache/footprints/`; the HSC PDR3 MOCs
are read from `footprint-sources/` and DELVE from the notebook's directory. New
sources use the CDS MocServer, since the VizieR `viz-bin/moc` service was down on
2026-12-04. A failed source download or
empty rendered mask aborts regeneration; retain the previously published assets.
Regular npm/GitHub Pages builds copy the versioned overlays without running this
script or adding Python dependencies.

## Image loading

Cutouts load straight into `<img loading="lazy">` from
`<VITE_S3_ENDPOINT>/slcomp/Cutouts/<file_path>`, one request per image, cached
by the browser. The bucket sends no CORS headers, so the earlier `fetch()` with
the zrok interstitial header failed its preflight before falling back to the same
URL, doubling the latency of each image (about 0.6 s per request through zrok).
The zrok share no longer shows an interstitial page to browsers. Clicking an image
opens the full file. In `npm run dev`, images go through the Vite proxy in
`vite.config.ts`. The observatory photo is a lazy WebP asset; only its WebP is
stored in `.extras/`. The header uses a 352 px lossless WebP logo rather than
decoding the 3839 px original.

See [PERFORMANCE.md](PERFORMANCE.md) for the production review and validation.
