import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from shapely.geometry import LineString

from analysis.segment_sunlight import summarize_sunlight


class SegmentSunlightTest(unittest.TestCase):
    def test_spatial_average_night_and_missing(self):
        line = LineString([(0.5, 0.5), (2.5, 0.5)])
        with MemoryFile() as mem:
            with mem.open(driver="GTiff", width=3, height=1, count=1, dtype="float32",
                          transform=from_origin(0, 1, 1, 1), nodata=np.nan) as src:
                src.write(np.array([[10, 20, np.nan]], dtype="float32"), 1)
                self.assertEqual(summarize_sunlight(src, line, 0.4),
                                 {"mean_sun_minutes": 15, "coverage": 2 / 3})
                src.write(np.array([[0, 0, 0]], dtype="float32"), 1)
                self.assertEqual(summarize_sunlight(src, line, 0.4),
                                 {"mean_sun_minutes": 0, "coverage": 1})
                src.write(np.full((1, 3), np.nan, dtype="float32"), 1)
                self.assertEqual(summarize_sunlight(src, line, 0.4),
                                 {"mean_sun_minutes": None, "coverage": 0})
