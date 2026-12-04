"""Exercise the bucket export with in-memory CSV/Parquet source objects."""

import io
import json
import os
from pathlib import Path
import runpy
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pandas as pd


def parquet(rows):
    stream = io.BytesIO()
    pd.DataFrame(rows).to_parquet(stream, index=False)
    return stream.getvalue()


class FakeResponse:
    def __init__(self, data):
        self.data = data

    def read(self):
        return self.data

    def close(self):
        pass

    def release_conn(self):
        pass


class PrepareDataTest(unittest.TestCase):
    def test_records_numeric_columns_and_cutout_bands(self):
        jname = "J000025.5+283211.9"
        database = [
            dict(JNAME=jname, RA="0.106464", DEC="28.53665", record_id="7", Original_ID="123",
                 Alternative_Name="SDSS J0000+2832; SILO eBOSS 1091", z_L="0.35", Grade="A",
                 mag_System="AB", Reference="Talbot et al. (2021) - doi:x"),
            dict(JNAME=jname, RA="0.106464", DEC="28.53665", record_id="8", Original_ID="J0000+2832",
                 Alternative_Name=None, z_L=None, Grade="4.0", mag_System=None,
                 Reference="Other et al. (2020) - doi:y"),
        ]
        consolidated = [dict(JNAME=jname, RA="0.106464", DEC="28.53665", System_Class="lens candidate",
                             Lens_Type="GALAXY", z_L="0.35", z_LRef="Talbot et al. (2021) - doi:x")]
        common = dict(JNAME=jname, survey="DES", cutout_size="20asec")
        fits = [
            common | dict(band="y", tile="t", file_name=f"{jname}_DES0001_Y.fits.fz", file_path="FITS/a.fits.fz"),
            common | dict(band="g", tile="t", file_name=f"{jname}_DES0001_g.fits.fz", file_path="FITS/b.fits.fz"),
        ]
        images = [
            common | dict(processing="lsb", is_rgb=True, file_name=f"{jname}.jpeg", file_path="lsb.jpeg"),
            common | dict(processing="trilogy", is_rgb=False, file_name=f"{jname}_DES0001_Y.png", file_path="y.png"),
            common | dict(processing="trilogy", is_rgb=True, file_name=f"{jname}_DES_DES0001_20asec.png", file_path="rgb.png"),
            common | dict(processing="trilogy", is_rgb=False, file_name=f"{jname}_DES0001_g.png", file_path="g.png"),
            common | dict(cutout_size="4amin", processing="lsb", is_rgb=True, file_name=f"{jname}.jpeg", file_path="big.jpeg"),
        ]
        objects = {
            "Data/Database.csv": pd.DataFrame(database).to_csv(index=False).encode(),
            "Data/Consolidated_Data.csv": pd.DataFrame(consolidated).to_csv(index=False).encode(),
            "Cutouts/FITS.parquet": parquet(fits),
            "Cutouts/Processed_Cutouts.parquet": parquet(images),
        }

        class FakeMinio:
            def __init__(self, *args, **kwargs):
                pass

            def get_object(self, bucket, key):
                assert bucket == "slcomp"
                return FakeResponse(objects[key])

        script = Path(__file__).resolve().parents[1] / "prepare_data.py"
        original_directory = Path.cwd()
        with tempfile.TemporaryDirectory() as directory:
            try:
                os.chdir(directory)
                with (
                    patch.dict("sys.modules", {"minio": SimpleNamespace(Minio=FakeMinio)}),
                    patch.dict(os.environ, {"S3_ENDPOINT_URL": "example.org"}),
                ):
                    runpy.run_path(str(script), run_name="__main__")
                output = Path("public/data")
                data = json.loads((output / "database.json").read_text())
                self.assertEqual(len(data), 2)
                self.assertEqual(data[0]["RA"], 0.106464)
                self.assertEqual(data[0]["record_id"], 7)
                self.assertEqual(data[0]["Original_ID"], "123")
                self.assertEqual(data[1]["Grade"], "4.0")
                self.assertIsNone(data[1]["z_L"])
                cons = json.loads((output / "consolidated_database.json").read_text())
                self.assertEqual(cons[0]["z_L"], 0.35)
                self.assertEqual(cons[0]["z_LRef"], "Talbot et al. (2021) - doi:x")
                cutouts = json.loads((output / "cutouts.json").read_text())
                self.assertEqual([c["band"] for c in cutouts], ["g", "y", "trilogy", "lsb"])
                self.assertEqual([c["file_path"] for c in cutouts], ["g.png", "y.png", "rgb.png", "lsb.jpeg"])
            finally:
                os.chdir(original_directory)


if __name__ == "__main__":
    unittest.main()
