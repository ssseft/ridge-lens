import unittest

import numpy as np

from analysis.terrain import derive_slope_aspect, trace_horizon


class TerrainTest(unittest.TestCase):
    def test_flat_and_eastern_ridge(self):
        z = np.zeros((7, 7), np.float32)
        z[3, 4] = 100
        self.assertAlmostEqual(trace_horizon(z, (1000, 1000), 90, 1000)[3, 3], 5.710593, places=5)
        self.assertEqual(trace_horizon(z, (1000, 1000), 270, 1000)[3, 3], 0)
        self.assertTrue(np.isnan(trace_horizon(z, (1000, 1000), 90, 1000)[3, -1]))
        z[3, 4] = np.nan
        self.assertTrue(np.isnan(trace_horizon(z, (1000, 1000), 90, 1000)[3, 3]))

    def test_aspect_and_flat(self):
        z = np.tile(np.arange(5.0), (5, 1))
        for data, expected in ((z, 270), (-z, 90), (z * 0, 0)):
            _, aspect = derive_slope_aspect(data, 1, 1)
            self.assertEqual(aspect[2, 2], expected)
