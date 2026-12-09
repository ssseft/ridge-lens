import unittest
from datetime import datetime, timezone
from unittest.mock import patch
import tempfile
from pathlib import Path

import numpy as np
from rasterio.transform import from_origin

from analysis.ndvi_refresh import align_quality_mask, evaluate, rank_candidates, refresh_season
from analysis.refresh_season import season_of, enqueue, prepare


class RefreshCalculationTest(unittest.TestCase):
    def test_winter_uses_seoul_date_and_next_season_year(self):
        self.assertEqual(season_of("2025-12-31T18:00:00Z"), ("winter", 2026, "2026-01-01"))
        self.assertEqual(season_of("2025-12-01T00:00:00Z"), ("winter", 2026, "2025-12-01"))

    def test_enqueue_uses_existing_ndvi_job_contract(self):
        import json
        from io import BytesIO
        class Opener:
            def open(self, request):
                self.request = request
                return BytesIO(b'{"id":"job-1"}')
        opener = Opener()
        result = enqueue((opener, "csrf-value"), "http://example.test/api/", "mountain", "asset")
        self.assertEqual(result["id"], "job-1")
        self.assertEqual(opener.request.full_url, "http://example.test/api/admin/jobs")
        self.assertEqual(json.loads(opener.request.data),
                         {"kind": "NDVI", "mountainId": "mountain", "assetId": "asset"})
        self.assertEqual(opener.request.get_header("X-ridgelens-csrf"), "csrf-value")

    @patch("analysis.refresh_season.load_candidates")
    def test_prepares_registered_manifest_from_local_bands(self, load):
        import rasterio
        from rasterio.warp import transform_geom
        with tempfile.TemporaryDirectory() as tmp:
            grid = from_origin(320000, 4140000, 10, 10)
            assets = {}
            for name, value in (("red", 2000), ("nir", 6000), ("scl", 4)):
                path = Path(tmp) / (name + ".tif")
                with rasterio.open(path, "w", driver="GTiff", width=2, height=2, count=1,
                                   dtype="uint16", crs="EPSG:32652", transform=grid, nodata=0) as ds:
                    ds.write(np.full((2, 2), value, dtype="uint16"), 1)
                assets[name] = {"href": str(path), "raster:bands": [{"scale": 0.0001, "offset": 0}]}
            geom = {"type": "Polygon", "coordinates": [[(320000, 4140000), (320020, 4140000),
                    (320020, 4139980), (320000, 4139980), (320000, 4140000)]]}
            area = transform_geom("EPSG:32652", "EPSG:4326", geom)
            load.return_value = (area, [{"id": "sample", "collection": "sentinel", "_ridge_provider": "earth",
                                 "properties": {"datetime": "2025-04-01T00:00:00Z"}, "assets": assets}])
            start = datetime(2025, 3, 1, tzinfo=timezone.utc)
            end = datetime(2025, 6, 1, tzinfo=timezone.utc)
            report, manifest = prepare(None, "mountain", "spring", 2025, start, end, 0.8, Path(tmp) / "out")
            self.assertEqual(report["selected"], "sample")
            self.assertEqual(manifest["quality_mask_status"], "applied")
            with rasterio.open(Path(tmp) / "out" / "ndvi.tif") as result:
                self.assertEqual(result.tags(ns="IMAGE_STRUCTURE")["LAYOUT"], "COG")
                np.testing.assert_allclose(result.read(1, masked=True).compressed(), 0.5)
    def test_reflectance_quality_and_full_aoi_denominator(self):
        red = np.array([[2000, 0, 2000, 2000, 2000]])
        nir = np.array([[6000, 0, 6000, 6000, 6000]])
        scl = np.array([[4, 4, 9, 11, 0]])
        result, report = evaluate(red, nir, scl, np.ones_like(scl), np.ones_like(scl),
                                  np.ones_like(scl), 0.0001, 0, 0.0001, 0)
        self.assertAlmostEqual(result[0, 0], 0.5)
        self.assertTrue(np.isnan(result[0, 1:]).all())
        self.assertEqual(report["observed_pixels"], 4)
        self.assertEqual(report["quality_pixels"], 2)
        self.assertEqual(report["ndvi_pixels"], 1)
        self.assertEqual(report["quality_ratio"], 0.4)

    def test_scl_nearest_neighbour(self):
        result = align_quality_mask(np.array([[4, 9]], dtype=np.uint8),
                                    from_origin(0, 2, 2, 2), "EPSG:32652", (2, 4),
                                    from_origin(0, 2, 1, 1), "EPSG:32652")
        np.testing.assert_array_equal(result, [[4, 4, 9, 9], [4, 4, 9, 9]])

    def test_nonzero_product_offset(self):
        result, report = evaluate(np.array([[1587]]), np.array([[4220]]),
                                  np.array([[4]]), np.array([[1]]), np.array([[1]]),
                                  np.array([[1]]), 0.0001, -0.1, 0.0001, -0.1)
        self.assertAlmostEqual(result[0, 0], (0.322 - 0.0587) / (0.322 + 0.0587))
        self.assertEqual(report["out_of_range_pixels"], 0)

    @patch("analysis.ndvi_refresh.process_candidate")
    def test_ranking_rejects_insufficient_quality_and_breaks_ties(self, process):
        process.return_value = (np.ones((1, 1)), {"quality_ratio": 0.9, "aoi_pixels": 10,
                                "ndvi_pixels": 9, "out_of_range_pixels": 0}, None, None)
        def item(id, date):
            return {"id": id, "properties": {"datetime": date}}
        start = datetime(2025, 3, 1, tzinfo=timezone.utc)
        end = datetime(2025, 5, 1, tzinfo=timezone.utc)
        items = [item("b", "2025-04-01T00:00:00Z"), item("a", "2025-04-01T00:00:00Z")]
        self.assertEqual([r["id"] for r in rank_candidates({}, items, start, end, 0.8)], ["a", "b"])
        self.assertTrue(all(r["status"] == "rejected" for r in
                            rank_candidates({}, items, start, end, 0.95)))

    @patch("analysis.ndvi_refresh.rank_candidates")
    def test_failed_selection_preserves_existing_output(self, rank):
        rank.return_value = [{"id": "cloudy", "status": "rejected"}]
        start = datetime(2025, 3, 1, tzinfo=timezone.utc)
        end = datetime(2025, 5, 1, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            existing = Path(tmp) / "ndvi.tif"
            existing.write_bytes(b"previous")
            report = refresh_season({}, [], start, end, 0.8, tmp)
            self.assertIsNone(report["selected"])
            self.assertEqual(existing.read_bytes(), b"previous")


if __name__ == "__main__":
    unittest.main()
