import importlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
import numpy as np

import nightlights_continuity as continuity
from nightlights_detail import atomic_write
from nightlights_overlap import samples_for, summarise

overview = importlib.import_module("build-nightlights")
SUOMI = continuity.PRODUCTS["vnp46a3"]
NOAA = continuity.PRODUCTS["vj146a3"]


class ContinuityTests(unittest.TestCase):
    def test_revision_sorting_omissions_and_product_specific_cache(self):
        older = "VJ146A3.A2026001.h21v05.002.2026041165035.h5"
        latest = "VJ146A3.A2026001.h21v05.002.2026042165035.h5"
        wrong = "VJ146A3.A2026001.h22v05.001.2026042165035.h5"
        with httpx.Client(transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json={"content": [
                {"name": name, "resourceType": "File"} for name in [older, latest, latest, wrong]
            ]})
        )) as client:
            sources, rejected = continuity.candidates(NOAA, "2026-01", None, client)
        self.assertEqual([Path(url).name for url in sources["h21v05"]], [latest, older])
        self.assertEqual(sources["h22v05"], [])
        self.assertEqual(rejected, [{"file_id": wrong, "reason": "unexpected_product_date_or_collection"}])
        identity = {"frame": "Syria", "method": "test"}
        key = continuity.input_key(NOAA, "2026-01", identity, [latest])
        self.assertNotEqual(key, continuity.input_key(SUOMI, "2026-01", identity, [latest]))
        self.assertNotEqual(key, continuity.input_key(NOAA, "2026-01", identity, [older]))
        with tempfile.TemporaryDirectory() as work:
            cache = Path(work) / "month.npz"
            np.savez_compressed(cache, key=key)
            other = continuity.input_key(SUOMI, "2026-01", identity, [latest])
            self.assertEqual(continuity.cache_month(cache, other, lambda: ({"reason": "rebuilt"}, None, None, None))[0],
                             {"reason": "rebuilt"})

    def test_a_revision_must_pass_the_file_checks_before_it_can_win(self):
        newest = "VJ146A3.A2026001.h21v05.002.2026042165035.h5"
        older = "VJ146A3.A2026001.h21v05.002.2026041165035.h5"
        east = "VJ146A3.A2026001.h22v05.002.2026041165102.h5"

        def measure(*args, paired):
            paired.update(means=np.array([1.]), counts=np.array([[1, 0, 0, 0, 0]]))
            return np.array([1]), None, [1, 1, 1., 1.], {}, {}, {}, [{}, {}]

        with tempfile.TemporaryDirectory() as work:
            for name in (newest, older, east):
                (Path(work) / name).write_bytes(name.encode())
            with patch.object(continuity, "read_source", side_effect=[OSError("bad range"), ((), {}), ((), {})]), \
                    patch.object(continuity.precision, "measure", side_effect=measure):
                row, *_ = continuity.audit_month((NOAA, "2026-01", [Path(work)], {}, np.ones(1), {}, {}, False))
        self.assertEqual(row["file_ids"], {"h21v05": older, "h22v05": east})
        self.assertEqual(row["rejected"], [{"file_id": newest, "reason": "source_check_failed", "detail": "bad range"}])

    def test_empty_listing_and_absent_token_leave_gap_evidence(self):
        with tempfile.TemporaryDirectory() as work, patch.object(overview, "token", side_effect=AssertionError):
            for ym, reason in [("2026-10", "missing_tiles"), ("2026-11", "incomplete_observation_period")]:
                row, *_ = continuity.audit_month((SUOMI, ym, [Path(work)], {}, None, {}, {}, False))
                self.assertEqual(row["reason"], reason)
            with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(404))) as client:
                self.assertEqual(continuity.candidates(NOAA, "2026-11", None, client)[0],
                                 {tile: [] for tile in continuity.TILES})

    def test_rejects_correct_length_response_for_a_different_range(self):
        def answer(request):
            if request.headers["range"] == "bytes=0-262143":
                return httpx.Response(206, headers={"Content-Range": "bytes 0-262143/300000"}, content=bytes(262144))
            return httpx.Response(206, headers={"Content-Range": "bytes 262145-262148/300000"}, content=b"abcd")

        with httpx.Client(transport=httpx.MockTransport(answer)) as client, patch.object(overview.time, "sleep"):
            remote = overview.RemoteH5File(client, "https://example.test/tiles.h5")
            remote.seek(262144)
            with self.assertRaisesRegex(RuntimeError, "Range 262144-262147 failed"):
                remote.read(4)

    def test_partial_and_failed_promotions_preserve_the_old_release(self):
        template = json.loads(overview.MANIFEST_PATH.read_text())
        stats = template["months"][-1]
        width = template["grid"]["bytes_per_month"]
        codes = np.zeros(width, dtype=np.uint8)
        pair = np.zeros(width)
        counts = np.zeros((width, 5), dtype=np.int64)
        accepted = ({"ym": stats["ym"], "stats": stats}, pair, counts, codes)
        with tempfile.TemporaryDirectory() as work, patch.object(overview, "token", side_effect=AssertionError):
            root = Path(work)
            stage, assets, target = root / "stage", root / "assets", root / "atlas-nights.json"
            assets.mkdir()
            old_grid = assets / Path(template["grid"]["packed_asset"]).name
            old_grid.write_bytes(overview.GRID_PATH.read_bytes())
            previous = {**template, "months": [stats], "count": 1}
            target.write_bytes(json.dumps(previous).encode())

            continuity.stage_release(stage, SUOMI, previous, template, [accepted],
                                     ["2026-10", "2026-10"], False, {"source_mode": "laads"})
            original = target.read_bytes()
            continuity.validate(stage)
            with self.assertRaisesRegex(ValueError, "complete calendar"):
                continuity.promote(stage, target, assets)
            self.assertEqual(target.read_bytes(), original)

            calendar = list(continuity.calendar_months(SUOMI.first, SUOMI.last))
            rows = [accepted if ym == stats["ym"] else ({"ym": ym, "reason": "missing_tiles"}, None, None, None)
                    for ym in calendar]
            new = continuity.stage_release(stage, SUOMI, previous, template, rows, [SUOMI.first, SUOMI.last],
                                           True, {"source_mode": "laads"})
            collision = assets / Path(new["grid"]["packed_asset"]).name
            collision.write_bytes(b"incorrect")
            with self.assertRaisesRegex(ValueError, "Published asset failed verification"):
                continuity.promote(stage, target, assets)
            self.assertEqual(target.read_bytes(), original)
            collision.unlink()
            continuity.promote(stage, target, assets)
            self.assertEqual(json.loads(target.read_bytes())["grid"], new["grid"])
            backup, = stage.glob("previous-manifest-*.json")
            atomic_write(target, backup.read_bytes())
            restored = json.loads(target.read_bytes())
            self.assertEqual(continuity.digest(old_grid.read_bytes()), restored["grid"]["sha256"])
            self.assertEqual(restored["grid"], previous["grid"])
            self.assertTrue(collision.exists())

    def test_pairs_only_common_cells_and_reports_absolute_differences(self):
        left = np.array([0., .45, .55, 10.])
        right = np.array([.01, .55, np.nan, 9.])
        quality = np.ones((4, 5), dtype=np.int64)
        bands = dict(samples_for(left, right, quality, quality, np.arange(4), .5))
        all_cells = summarise([bands["all"]])
        self.assertEqual(all_cells["common_coverage"], .75)
        self.assertAlmostEqual(all_cells["mean_difference"], -.89 / 3)
        self.assertAlmostEqual(all_cells["lit_share_difference_pp"], 100 / 3)
        self.assertAlmostEqual(all_cells["threshold_disagreement"], 1 / 3)
        self.assertEqual(summarise([bands["below_0.05"]])["median_difference"], .01)
        self.assertEqual(summarise([bands["at_threshold_to_5"]])["common_coverage"], 0)


if __name__ == "__main__":
    unittest.main()
