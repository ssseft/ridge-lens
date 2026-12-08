import unittest

import numpy as np
import pandas as pd

from analysis.sunlight import interpolate_horizon, make_steps, sunlit_minutes


class SunlightTest(unittest.TestCase):
    def test_weighted_minutes_and_missing_bin(self):
        start = pd.Timestamp("2026-01-08T09:00:00+09:00")
        _, durations = make_steps(start, start + pd.Timedelta(minutes=12), 5)
        self.assertEqual(durations, [5, 5, 2])
        grid = np.zeros((1, 1))
        cube = np.full((180, 1, 1), 10.)
        terrain = (grid, grid, grid, cube, 0)
        angles = [(0, 8, 82), (2, 15, 75), (4, 20, 70)]
        for horizon, expected in ((10, (7, 12)), (np.nan, (2, 7))):
            cube[1] = horizon
            confirmed, valid = sunlit_minutes(terrain, angles, durations)
            self.assertEqual((confirmed.item(), valid.item()), expected)
        self.assertEqual(sunlit_minutes(terrain, [(2, -1, 91)], [5])[1].item(), 5)
        self.assertEqual(sunlit_minutes(terrain, [(2, -1, 91)], [5])[0].item(), 0)
        steep = (grid, grid + 60, grid, cube, 0)
        self.assertEqual(sunlit_minutes(steep, [(180, 20, 70)], [5])[0].item(), 0)

    def test_circular_interpolation(self):
        bins = np.full((180, 1, 1), np.nan)
        bins[-1], bins[0] = 8, 12
        self.assertEqual(interpolate_horizon(bins, 359).item(), 10)
        self.assertEqual(interpolate_horizon(bins, 0).item(), 12)
