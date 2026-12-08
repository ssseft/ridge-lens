import tempfile
import unittest
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from shapely.geometry import LineString

from analysis.segment_stats import summarize_segment


class SegmentStatsTest(unittest.TestCase):
    def sample(self, values, qa=None, raster_mask=None, *, quality_applied=False):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.tif"
            with rasterio.open(
                path, "w", driver="GTiff", width=8, height=1, count=1,
                dtype="float32", transform=from_origin(0, 1, 1, 1),
                crs="EPSG:32652", nodata=-9999,
            ) as target:
                target.write(np.array([values], dtype="float32"), 1)
                if raster_mask is not None:
                    target.write_mask(np.array([raster_mask], dtype=bool))
            with rasterio.open(path) as source:
                line = LineString([(0.5, 0.5), (9.5, 0.5)])
                return summarize_segment(source, line, 0.49, qa, quality_applied=quality_applied)

    def test_preregistered_screening_counts_retained_pixels(self):
        result = self.sample([0] * 6 + [-9999] * 2, quality_applied=True)
        self.assertEqual(result["nNumeric"], 6)
        self.assertEqual(result["nValid"], 6)
        self.assertEqual(result["validCoverage"], 0.6)
        self.assertEqual(result["mean"], 0)
        self.assertEqual(result["meanStatus"], "verified")

    def test_partial_coverage_with_qa(self):
        qa = np.array([[True] * 6 + [False, True, True, True]])
        result = self.sample([-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1, -9999], qa)
        self.assertEqual(
            [result[key] for key in ("nTarget", "nInside", "nNumeric", "nValid")],
            [10, 8, 7, 6],
        )
        self.assertAlmostEqual(result["mean"], 0.3)
        self.assertEqual(result["validCoverage"], 0.6)

    def test_missing_and_zero_are_distinct_with_unknown_qa(self):
        missing = self.sample([-9999] * 8)
        zero = self.sample([0] * 7 + [0.8], raster_mask=[True] * 7 + [False])
        self.assertIsNone(missing["mean"])
        self.assertEqual(missing["missingReason"], "no_numeric_pixels")
        self.assertEqual(zero["mean"], 0)
        self.assertEqual(zero["nNumeric"], 7)
        self.assertIsNone(zero["nValid"])
        self.assertIsNone(zero["validCoverage"])
        self.assertEqual(zero["meanStatus"], "provisional")


if __name__ == "__main__":
    unittest.main()
