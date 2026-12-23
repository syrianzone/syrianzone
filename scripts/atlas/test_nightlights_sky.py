import unittest

import numpy as np

import nightlights_sky as sky

FRAME = {"min_lon": 36.0, "max_lon": 38.0, "min_lat": 34.0, "max_lat": 36.0,
         "cols": 50, "rows": 50, "cell_lon": 0.04, "cell_lat": 0.04}
WINDOW = (36 * 240, -36 * 240, 38 * 240, -34 * 240)


def scene(lat, lng, value=100.0):
    radiance = np.zeros((480, 480))
    radiance[int((36 - lat) * 240), int((lng - 36) * 240)] = value
    return radiance


class SkyGlowTest(unittest.TestCase):
    def test_weight_follows_the_published_exponents(self):
        # Duriscoe et al. 2018, section 3.1: -0.45 at 1 km and -2.20 at 300 km.
        for distance, exponent in ((1.0001, 0.45), (300, 2.20)):
            self.assertAlmostEqual(-np.log(float(sky.weight(distance))) / np.log(distance), exponent, places=2)
        self.assertEqual(float(sky.weight(300.1)), 0)
        self.assertEqual(float(sky.weight(0)), float(sky.weight(0.4)))

    def test_glow_matches_a_direct_sum_for_one_light(self):
        inside = np.ones((50, 50), dtype=bool)
        ratio = sky.sky_glow(scene(35.0, 37.0), WINDOW, FRAME, inside)
        lat, lng = 36 - 40.5 * 0.04, 36 + 10.5 * 0.04
        source_lat, source_lng = 36 - 240.5 / 240, 36 + 240.5 / 240
        distance = 111.195 * np.hypot(lat - source_lat, (lng - source_lng) * np.cos(np.radians(lat)))
        expected = 100 * float(sky.weight(distance)) / sky.CALIBRATION
        self.assertAlmostEqual(ratio[40, 10] / expected, 1, delta=0.03)
        self.assertEqual(np.unravel_index(ratio.argmax(), ratio.shape), (25, 25))

    def test_a_light_across_the_border_brightens_the_near_side(self):
        inside = np.zeros((50, 50), dtype=bool)
        inside[:, 25:] = True
        ratio = sky.sky_glow(scene(35.0, 36.5), WINDOW, FRAME, inside)
        self.assertTrue(np.isnan(ratio[25, 0]))
        self.assertGreater(ratio[25, 25], 3 * ratio[25, 49])

    def test_strongest_source_is_the_brightest_contributor_named_or_not(self):
        inside = np.ones((50, 50), dtype=bool)
        cities = [{"lat": 35.5, "lng": 36.5}, {"lat": 34.5, "lng": 37.5}]
        light = scene(35.5, 36.5) + scene(34.5, 37.5) + scene(35.5, 37.7, 300)
        ratio = sky.sky_glow(light, WINDOW, FRAME, inside)
        source, share, others = sky.strongest_source(light, WINDOW, FRAME, inside, ratio, cities)
        self.assertEqual([source[12, 12], source[37, 37]], [0, 1])
        self.assertEqual(len(others), 1)
        self.assertEqual(source[14, 40], 2)
        self.assertAlmostEqual(others[0][0], 35.5, delta=0.03)
        self.assertAlmostEqual(others[0][1], 37.7, delta=0.03)
        self.assertGreater(share[14, 40], 60)

    def test_light_is_cut_at_the_noise_floor_and_weighted_by_area(self):
        light = sky.source_light(np.array([[0.49, 10.0]] * 480), (0, -36 * 240, 2, -34 * 240))
        self.assertEqual(light[0, 0], 0)
        self.assertAlmostEqual(light[0, 1], 10 * np.cos(np.radians(36)) * (111.195 / 240 / 0.45) ** 2, places=2)
        self.assertGreater(light[-1, 1], light[0, 1])

    def test_typical_month_ignores_gaps_and_one_bright_month(self):
        months = np.array([[[1.0, np.nan]], [[2.0, np.nan]], [[900.0, np.nan]], [[np.nan, np.nan]]])
        typical, missing = sky.typical_radiance(months)
        self.assertEqual(typical.tolist(), [[2.0, 0.0]])
        self.assertEqual(missing, 0.5)


if __name__ == "__main__":
    unittest.main()
