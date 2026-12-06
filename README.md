<p align="center">
  <img src="https://raw.githubusercontent.com/CosmoObs/slcomp/refs/heads/main/.figures/slcomp.png" alt="slcomp Logo" width="100%" />
</p>

# slcomp: Strong Gravitational Lensing Compilation

`slcomp` is a compilation of strong gravitational lensing systems. It provides tabular data, raw `FITS` image cutouts, and processed color images from multiple wide-field surveys. This dataset is intended for astrophysical research, including statistical studies, preparation for upcoming surveys (e.g., Rubin LSST), machine learning model training, and planning follow-up observations.

**📄 Citation & Further Details:**
For a comprehensive description of the compilation, data processing, and scientific applications, please refer to:

```bibtex
  @article{lastberu,
    title        = {{The Last Stand Before Rubin: a consolidated sample of strong lensing systems in wide-field surveys}},
    author       = {{Alves de Oliveira}, Renan and {França}, João P. C. and {Makler}, Martín},
    year         = 2025,
    month        = sep,
    journal      = "arXiv e-prints",
    doi          = "10.48550/arXiv.2509.09798",
    keywords     = "Astronomical Databases: Miscellaneous, Gravitational Lensing: Strong, Catalogues, Surveys",
    eid          = "arXiv:2509.09798",
    archiveprefix = "arXiv",
    eprint       = "2509.09798",
    primaryclass = "astro-ph.GA",
    url       = "https://arxiv.org/abs/2509.09798"
  }
```

```bibtex
  @phdthesis{Oliveira:2024,
      author = "Alves de Oliveira, Renan",
      title = "Probing cosmology with an eye on Rubin : from strong lensing to the large scale structure of the universe",
      school = "Universidade Federal do Espírito Santo",
      year = 2024,
      month = apr,
      url = "https://arxiv.org/abs/2509.09798"
  }
```

[![License: CC BY-NC 4.0](https://img.shields.io/badge/License-CC_BY--NC_4.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc/4.0/)

## Key Contents

* **Large Catalog:** 30,824 systems built from 45,369 literature records (79 references), classified as lens candidates, rejected candidates, lensed images or arcs, and non-lens catalogue entries (`System_Class`).
* **Homogenized Tabular Data:** Includes redshifts, magnitudes, Einstein radii, and velocity dispersions where available, per record (`Database.csv`) and consolidated per system (`Consolidated_Data.csv`).
* **Image Archive:**
    * Raw `FITS` cutouts ($20^{\prime\prime}$ and $4^{\prime}$) from CFHTLenS, CS82, DES, DESI Legacy (DR10), HSC, KiDS and RCSLenS.
    * Processed color and single-band images: Trilogy PNGs and DESI Legacy Sky Browser JPEGs (including the DES, HSC and SDSS layers).
* **Cross-Matched Information:** Data enhanced through cross-matching with major photometric and spectroscopic surveys.

## Explore Data via Dashboard

Use the interactive dashboard to select and view systems.
<p align="center">
  <img src=".figures/dashboard.gif" width="75%" alt="Animated GIF of the slcomp interactive dashboard" />
</p>

➡️ **[Dashboard Link](https://cosmoobs.github.io/slcomp)**
Search by `JNAME`, any catalogue name (e.g. `SDSS J1243+2455`, `Abell 2744`) or reference, run a cone search around RA/Dec, filter by system class, lens/source type and survey, and inspect image cutouts.

## Download Data

Tabular data, `FITS` cutouts and processed images are available from an S3-compatible bucket (`slcomp`, served by [RustFS](https://rustfs.com)):

* **S3 API endpoint:** `https://l5s5a0sibv6w.share.zrok.io` (any S3 client, e.g. the `minio` Python package; anonymous download, or read-only user `slcomp` / `slcomp@data`).
* **Web console:** ➡️ **[RustFS Console](https://3t611xfvhvp2.share.zrok.io/rustfs/console/)**, to browse and download files with the read-only user.
* **Layout:** `Data/{Database,Consolidated_Data,Photometric_Match,Spectroscopic_Match}.csv`, `Cutouts/FITS.parquet` and `Cutouts/Processed_Cutouts.parquet` (file indexes; `file_path` is relative to `Cutouts/`), `Cutouts/FITS/`, `Cutouts/Processed_Cutouts/` and `Cutouts/Processed_Cutouts_DESI_Legacy/`.

**Instructions & Examples:**
* Data access instructions: **[Data Access Notebook](./notebooks/how_to.ipynb)**.
* Other notebooks ([`notebooks/`](./notebooks/README.md)): survey footprints, **[proposal planning](./notebooks/proposals/proposals.ipynb)**, image processing (Trilogy parameters and method comparison) and a minicourse.

## Support

* **Contact:** For questions or support, email [fisica.renan@gmail.com](mailto:fisica.renan@gmail.com).
* **Community:** Join the `CosmoObs Slack channel`.

## Acknowledgements

- The developers of Python (including standard libraries: argparse, collections, concurrent.futures, gc, getpass, glob, io, itertools, json, multiprocessing, os, pathlib, re, shutil, subprocess, sys, urllib, warnings), Astropy, Astroquery, astro-datalab, Cython, emcee, GetDist, healpy, Joblib, matplotlib_venn, Matplotlib, MOCPy, NumPy, pandarallel, pandas, parmap, Pillow, pqdm, PyArrow, pyvenn, PyVO, Requests, SciPy, SciServer, SEP, tqdm, Trilogy, UpSetPlot, xmatch.
- This work made use of the CHE cluster, managed and funded by COSMO/CBPF/MCTI, with financial support from CNPq, FINEP and FAPERJ.
- The authors would like to acknowledge the use of the computational resources provided by the Sci-Com Lab of the Department of Physics at UFES, which was funded by FAPES and CNPq.
- This research uses services or data provided by the Astro Data Lab at NSF's NOIRLab. NOIRLab is operated by the Association of Universities for Research in Astronomy (AURA), Inc. under a cooperative agreement with the National Science Foundation.
- This research has made use of the VizieR catalogue access tool, CDS, Strasbourg, France.
- This research is based on data collected at the Subaru Telescope and retrieved from the HSC data archive system, which is operated by the Subaru Telescope and Astronomy Data Center (ADC) at NAOJ. Data analysis was in part carried out with the cooperation of Center for Computational Astrophysics (CfCA), NAOJ. We are honored and grateful for the opportunity of observing the Universe from Maunakea, which has the cultural, historical and natural significance in Hawaii. This research includes data that has been provided by AAO Data Central.
- This study was financed in part by:
  - Coordenação de Aperfeiçoamento de Pessoal de Nível Superior (CAPES) - Brasil (Finance Code 001)
  - Conselho Nacional de Desenvolvimento Científico e Tecnológico (CNPq) - Brasil (Finance Code 140210/2021-0 and 316239/2023-2)
  - AGENCIA I+D+i - Argentina (project PICT-2021-GRF-TI-00816)
  - State of Rio de Janeiro (FAPERJ - E-26/202.687/2019 and E-26/210.079/2020)
