import tempfile
import unittest
import zlib
from pathlib import Path

import h5py
import numpy as np

import nightlights_detail as detail


class SourceResolutionTest(unittest.TestCase):
    def test_native_mask_keeps_hole_and_island(self):
        def ring(x0, y0, x1, y1):
            return [[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1], [x0, -y0]]

        geometry = {"type": "MultiPolygon", "coordinates": [
            [ring(0, 0, .025, .025), ring(.008, .008, .017, .017)],
            [ring(.029, .008, .033, .013)],
        ]}
        inside = detail.border_mask((0, 0, 8, 8), geometry)
        self.assertTrue(inside[1, 1])
        self.assertFalse(inside[3, 3])
        self.assertFalse(inside[3, 6])
        self.assertTrue(inside[2, 7])

    def test_encoding_keeps_zero_and_rejects_bad_samples_before_packing(self):
        values = np.asarray([[0, -999, 3000], [1, np.nan, 40]])
        quality = np.asarray([[2, 0, 0], [255, 0, 0]])
        inside = np.asarray([[True, True, True], [True, True, False]])
        codes = detail.encode_samples(values, quality, inside, .002, 3000)
        np.testing.assert_array_equal(codes, [[0, 255, 254], [255, 255, 255]])
        with tempfile.TemporaryDirectory() as temporary:
            stage = Path(temporary)
            entry = detail.pack_month("2026-01", codes, inside, ["synthetic"], stage)
            raw = zlib.decompress((stage / Path(entry["asset"]).name).read_bytes())
            self.assertEqual(raw, bytes([0, 255, 254, 255, 255, 255, 31]))

    def test_hdf_pair_meets_at_40_east_without_duplication(self):
        window = (9598, -8642, 9602, -8640)
        size = detail.TILE_SIZE
        for tile, west, target, values in (
            ("h21v05", 30, slice(0, 2), 21),
            ("h22v05", 40, slice(2, 4), 22),
        ):
            with self.subTest(tile=tile), h5py.File("synthetic", "w", driver="core", backing_store=False) as file:
                file.attrs.update({key: np.bytes_(value) for key, value in {
                    "ShortName": "VNP46A3", "VersionID": "002", "LocalGranuleID": "synthetic",
                    "RangeBeginningDate": "2026-01-01", "DataResolution": "15 arc second",
                }.items()})
                file.attrs.update(WestBoundingCoord=west, NorthBoundingCoord=40, EastBoundingCoord=west+10, SouthBoundingCoord=30)
                file["HDFEOS INFORMATION/StructMetadata.0"] = np.bytes_(
                    f"UpperLeftPointMtrs=({west * 1000000},40000000)\n"
                    f"LowerRightMtrs=({(west + 10) * 1000000},30000000)\n"
                    "Projection=HE5_GCTP_GEO\nGridOrigin=HE5_HDFE_GD_UL\n"
                )
                group = file.create_group(detail.GROUP)
                group["lon"] = west + np.arange(size) * detail.STEP
                group["lat"] = 40 - np.arange(size) * detail.STEP
                value = group.create_dataset("value", (size, size), dtype="f", chunks=(30, size), fillvalue=values, compression="gzip")
                quality = group.create_dataset("quality", (size, size), dtype="B", chunks=(20, 100), fillvalue=0)
                for dataset, fill in ((value, -999), (quality, 255)):
                    dataset.attrs.update(scale_factor=1, offset=0, _FillValue=fill)
                value.attrs["units"] = np.bytes_("nWatts/(cm^2 sr)")
                rows, cols, radiance, flags = detail.read_tile(file, "synthetic", "2026-01", tile, window, "value", "quality")
                self.assertEqual((rows, cols), (slice(0, 2), target))
                np.testing.assert_array_equal(radiance, np.full((2, 2), values))
                np.testing.assert_array_equal(flags, np.zeros((2, 2)))
                group["lon"][0] += detail.STEP / 2
                with self.assertRaisesRegex(ValueError, "unexpected lon"):
                    detail.read_tile(file, "synthetic", "2026-01", tile, window, "value", "quality")


if __name__ == "__main__":
    unittest.main()
