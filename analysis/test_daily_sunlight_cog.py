import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import rasterio
from rasterio.transform import from_origin

from .daily_sunlight_cog import BANDS, prepare
from .terrain_input import sha256


class DailySunlightCogTest(unittest.TestCase):
    def test_preserves_zero_nodata_and_applies_daily_bounds(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            transform = from_origin(310000, 4100000, 30, 30)
            source = root / "total.tif"
            manifest = root / "sunlight.json"
            manifest.write_text(json.dumps(dict(
                total=dict(start="2026-01-08T00:00:00+09:00", end="2026-01-09T00:00:00+09:00", raster=source.name),
                fullDay=True, timezone="Asia/Seoul", daylightMinutes=575,
                crs="EPSG:32652", transform=list(transform)[:6], analysisId="test",
                mountainId="test", terrainVersion="test", trailSha256="test", dsmSha256="test",
            )))
            values = np.array([[[0, np.nan]], [[0, 180]], [[1440, 600]]], dtype="float32")
            for dirname, confirmed in (("valid", 180), ("invalid", 576)):
                values[1, 0, 1] = confirmed
                with rasterio.open(source, "w", driver="GTiff", width=2, height=1, count=3,
                                   dtype="float32", crs="EPSG:32652", transform=transform, nodata=np.nan) as dst:
                    dst.write(values)
                    for index, name in enumerate(BANDS, 1):
                        dst.set_band_description(index, name)
                        dst.set_band_unit(index, "min")
                output = root / dirname
                if dirname == "invalid":
                    with self.assertRaisesRegex(ValueError, "Invalid daily"):
                        prepare(manifest, output)
                    self.assertFalse((output / "raster.json").exists())
                else:
                    before = sha256(source)
                    prepare(manifest, output)
                    self.assertEqual(sha256(source), before)
                    with rasterio.open(output / "sunlight.tif") as published:
                        np.testing.assert_array_equal(published.read(), values)
