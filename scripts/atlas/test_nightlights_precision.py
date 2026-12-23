"""Small HDF5 source pair and threshold accounting checks (no NASA access)."""
import tempfile
import unittest
from pathlib import Path

import h5py
import numpy as np

import nightlights_precision as precision


class MonthlyEvidenceTest(unittest.TestCase):
    def tile(self, path, values, quality):
        with h5py.File(path, "w") as file:
            group = file.create_group(precision.GROUP)
            group["lat"] = [0.5]
            group["lon"] = np.arange(5) + 0.1
            for suffix, dtype, units, fill, samples in (
                ("", "f4", "nWatts/(cm^2 sr)", -999.9, values),
                ("_Quality", "u1", "flag, no units", 255, quality),
                ("_Num", "u2", "number of observations", 65535, [0, 3]),
                ("_Std", "f4", "nWatts/(cm^2 sr)", -999.9, [0, 2]),
            ):
                field = group.create_dataset(precision.FIELD + suffix, (1, 5), dtype=dtype,
                                             chunks=(1, 2), fillvalue=fill)
                field[0, :len(samples)] = samples
                field.attrs.update(
                    units=np.bytes_(units), _FillValue=np.array([fill], dtype=dtype),
                    scale_factor=[1], offset=[0],
                )
                if suffix == "_Quality":
                    field.attrs["Description"] = np.bytes_("0 = Good quality; 1 = Poor quality; 2 = Gap filled; 255 = Fill value")

    def test_quality_zero_unknown_and_unallocated_companion_chunks(self):
        frame = {"rows": 1, "cols": 5, "min_lat": 0, "max_lat": 1, "min_lon": 0, "max_lon": 5,
                 "cell_lat": 1, "cell_lon": 1}
        inside = np.ones(5, dtype=bool)
        with tempfile.TemporaryDirectory() as directory:
            inputs = [Path(directory) / f"{index}.h5" for index in range(2)]
            self.tile(inputs[0], [0, 0.5, 1, 1, -1], [0, 0, 2, 7, 0])
            self.tile(inputs[1], [0, 0.5, 3, 255, -1], [1, 1, 2, 255, 255])
            tiles = []
            for path in inputs:
                with h5py.File(path, "r") as file:
                    tiles.append(precision.field_window(file[precision.GROUP], frame, full=True))

        codes, lit, national, regional, quality, review, _ = precision.measure(
            tiles, frame, inside, {"empty": np.array([3, 4])}, 0.5, 0.002, 3000, 254,
        )
        self.assertEqual(list(codes[[0, 1, 3, 4]]), [0, 99, 255, 255])
        self.assertEqual(list(lit), [False, True, True, False, False])
        self.assertEqual(national, [3, 2, 2.5 / 3, 2])
        self.assertEqual(regional["empty"], [0, 0, None, None])
        self.assertEqual(quality["counts"], [[1, 1, 0, 0, 0], [1, 1, 0, 0, 0], [0, 0, 2, 0, 0],
                                             [0, 0, 0, 1, 1], [0, 0, 0, 2, 0]])
        self.assertEqual(review["syria"]["class_counts"], [2, 2, 2, 3, 1])
        self.assertEqual(review["syria"]["no_good"], 1)
        self.assertEqual(review["syria"]["matched_change"], 0)
        self.assertEqual((quality["num_histogram"], quality["num_eligible"], quality["num_median"]), ([[0, 2], [3, 2]], 4, 1.5))
        self.assertEqual((quality["std_eligible"], quality["std_median"]), (4, 1.0))

    def test_padding_and_byte_order(self):
        lit = np.zeros(10, dtype=bool)
        lit[[0, 7, 8]] = True
        self.assertEqual(precision.pack_threshold(lit), bytes([129, 1]))


if __name__ == "__main__":
    unittest.main()
