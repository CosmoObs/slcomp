# Notebooks

All notebooks read the data from the `slcomp` S3 bucket (see the main [README](../README.md#download-data)).

| Notebook | Content | Extra packages |
|---|---|---|
| [`how_to.ipynb`](how_to.ipynb) | Read every table and download the cutouts of one system (the Cosmic Horseshoe) | |
| [`footprints/`](footprints/footprints.ipynb) | Footprints of the imaging, photometric and spectroscopic surveys used in the catalogue | `mocpy`, `astropy` |
| [`proposals/`](proposals/proposals.ipynb) | Target selection for an observing proposal, with image mosaics | |
| [`image_processing/`](image_processing/) | Trilogy parameters per survey (1); Lupton, STIFF and Trilogy compared, and the image figures of the paper (2) | `astropy`, `trilogy`; STIFF optional (`conda install -c conda-forge astromatic-stiff`) |
| [`minicourse/`](minicourse/README.md) | Minicourse *Using and contributing to the LaStBeRu strong lensing compilation*, with its own environment | see its README |
| `modified-gravity-tests/` | Applications presented in the paper | |

## Installation

```bash
pip install jupyterlab minio pandas pyarrow matplotlib pillow
pip install mocpy astropy trilogy  # footprints and image_processing
jupyter lab
```

Use the kernel of the environment where these packages are installed; the minicourse has its own environment.
