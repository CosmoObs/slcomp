"""Export the slcomp bucket tables to the JSON sources of the dashboard build.

Reads Data/Database.csv (one row per literature record), Data/Consolidated_Data.csv
(one row per system) and the two cutout manifests from the S3 bucket, and writes
database.json, consolidated_database.json and cutouts.json to public/data/.
scripts/prepare-browser-data.mjs turns them into the browser catalog and shards.

Environment: S3_ENDPOINT_URL (host, no scheme), and optionally S3_ACCESS_KEY and
S3_SECRET_KEY; without keys the bucket is read anonymously.
"""

import io
import os
import pathlib
import re

import pandas as pd
from minio import Minio

BUCKET = "slcomp"
DATA_PATH = pathlib.Path("public/data")
CUTOUT_SIZE = "20asec"
BANDS = ["u", "g", "r", "i", "z", "y", "trilogy", "lsb"]
NUMERIC_COLUMN = re.compile(
    r"^(RA|DEC|Separation|record_id|Record_RA|Record_DEC|N_Lens_Records|EBV"
    r"|z_[LS]|z_[LS]Err|velDisp|velDispErr|theta_E|theta_EErr|A_\w+"
    r"|mag_(u|g|r|i|z|y|F814W)(Err|S)?)$"
)


def bucket_client() -> Minio:
    endpoint = os.environ["S3_ENDPOINT_URL"]
    return Minio(
        endpoint,
        access_key=os.getenv("S3_ACCESS_KEY") or None,
        secret_key=os.getenv("S3_SECRET_KEY") or None,
        secure=True,
    )


def read_object(client: Minio, key: str) -> bytes:
    response = client.get_object(BUCKET, key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


def read_table(client: Minio, key: str) -> pd.DataFrame:
    table = pd.read_csv(io.BytesIO(read_object(client, key)), dtype=object)
    for column in table.columns:
        if NUMERIC_COLUMN.match(column):
            table[column] = pd.to_numeric(table[column], errors="raise")
    return table


def stem(file_name: str) -> str:
    return re.sub(r"\.(fits(\.fz)?|png|jpe?g)$", "", file_name)


def cutout_table(client: Minio) -> pd.DataFrame:
    images = pd.read_parquet(io.BytesIO(read_object(client, "Cutouts/Processed_Cutouts.parquet")))
    fits = pd.read_parquet(io.BytesIO(read_object(client, "Cutouts/FITS.parquet")))
    images = images[images.cutout_size == CUTOUT_SIZE].copy()
    fits = fits[fits.cutout_size == CUTOUT_SIZE]

    # Single-band images share the FITS file stem; RGB images take their processing name.
    band_of = dict(zip(zip(fits.survey, fits.file_name.map(stem)), fits.band))
    keys = zip(images.survey, images.file_name.map(stem))
    images["band"] = [band_of.get(key) for key in keys]
    images.loc[images.is_rgb.astype(bool), "band"] = images.processing
    missing = images.band.isna()
    if missing.any():
        raise ValueError(f"{missing.sum()} single-band images without a matching FITS band")
    unknown = set(images.band) - set(BANDS)
    if unknown:
        raise ValueError(f"Unexpected cutout bands: {sorted(unknown)}")

    images["band"] = pd.Categorical(images.band, categories=BANDS)
    images = images.sort_values(["JNAME", "survey", "band"], kind="stable")
    images["band"] = images.band.astype(str)
    return images[["JNAME", "survey", "band", "processing", "is_rgb", "file_path"]]


def write_records(table: pd.DataFrame, name: str) -> None:
    table.to_json(DATA_PATH / f"{name}.json", orient="records", force_ascii=False)


def main() -> None:
    client = bucket_client()
    DATA_PATH.mkdir(parents=True, exist_ok=True)
    write_records(read_table(client, "Data/Database.csv"), "database")
    write_records(read_table(client, "Data/Consolidated_Data.csv"), "consolidated_database")
    write_records(cutout_table(client), "cutouts")


if __name__ == "__main__":
    main()
