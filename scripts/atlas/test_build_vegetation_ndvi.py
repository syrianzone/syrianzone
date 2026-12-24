#!/usr/bin/env python3
"""Unit tests for scripts/atlas/build-vegetation-ndvi.py quality masking."""

from __future__ import annotations

import importlib.util
import pathlib
import unittest

import numpy as np

SCRIPT_PATH = pathlib.Path(__file__).with_name("build-vegetation-ndvi.py")
SPEC = importlib.util.spec_from_file_location("build_vegetation_ndvi", SCRIPT_PATH)
assert SPEC and SPEC.loader
MOD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MOD)


class TestModisQualityMask(unittest.TestCase):
    def test_rejects_in_range_ndvi_marked_cloudy_snow_or_fill(self) -> None:
        # All 9 pixels carry numerically valid NDVI values (0.50..0.85),
        # but every pixel is marked unusable: -1 (fill), 2 (snow/ice), 3 (cloudy).
        ndvi = np.full((3, 3), 6500, dtype=np.int16)
        reliability = np.array(
            [
                [-1, 2, 3],
                [3, 3, 2],
                [2, -1, 3],
            ],
            dtype=np.int8,
        )
        out = MOD.sample_tile_3x3(ndvi, np.array([1]), np.array([1]), reliability)
        self.assertTrue(np.isnan(out[0]), f"Expected NaN for fully unusable 3x3 window, got {out[0]}")

    def test_computes_median_only_from_good_and_marginal_pixels(self) -> None:
        # Seven pixels are cloudy/snow with high fake NDVI (0.90), while only
        # two pixels are reliable (code 0 = 0.20, code 1 = 0.40) -> median must be 0.30.
        ndvi = np.full((3, 3), 9000, dtype=np.int16)
        ndvi[0, 0] = 2000
        ndvi[2, 2] = 4000
        reliability = np.full((3, 3), 3, dtype=np.int8)  # cloudy
        reliability[0, 0] = 0  # good
        reliability[2, 2] = 1  # marginal
        reliability[1, 1] = 2  # snow/ice

        out = MOD.sample_tile_3x3(ndvi, np.array([1]), np.array([1]), reliability)
        self.assertAlmostEqual(float(out[0]), 0.30, places=4)

    def test_target_months_includes_december_2026(self) -> None:
        self.assertIn((2026, 12, "monthly"), MOD.target_months())


if __name__ == "__main__":
    unittest.main()
