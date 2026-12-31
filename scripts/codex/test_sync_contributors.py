import datetime as dt
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from sync_contributors import (
    aggregate_repo_stats,
    build_names_query,
    fetch_repo_contributions,
    is_human_login,
    validate_document,
    write_snapshot,
)


class SyncContributorsTests(unittest.TestCase):
    def test_aggregate_repo_stats_computes_weekly_monthly_yearly_and_filters_bots(self) -> None:
        now = int(dt.datetime(2026, 12, 25, 12, 0, tzinfo=dt.timezone.utc).timestamp())
        this_week = now - 2 * 86400
        three_weeks_ago = now - 20 * 86400
        six_months_ago = now - 180 * 86400
        two_years_ago = now - 700 * 86400

        payload = [
            {
                "author": {"login": "VORTEX955", "type": "User", "avatar_url": "https://example.com/v.png"},
                "total": 40,
                "weeks": [
                    {"w": two_years_ago, "c": 10},
                    {"w": six_months_ago, "c": 15},
                    {"w": three_weeks_ago, "c": 10},
                    {"w": this_week, "c": 5},
                ],
            },
            {
                "author": {"login": "dependabot[bot]", "type": "Bot", "avatar_url": "https://example.com/b.png"},
                "total": 999,
                "weeks": [{"w": this_week, "c": 999}],
            },
        ]

        rows = aggregate_repo_stats(payload, now)
        self.assertEqual(len(rows), 1)
        dev = rows[0]
        self.assertEqual(dev["username"], "VORTEX955")
        self.assertEqual(dev["weekly_contributions"], 5)
        self.assertEqual(dev["monthly_contributions"], 15)
        self.assertEqual(dev["yearly_contributions"], 30)
        self.assertEqual(dev["total_contributions"], 40)

    def test_sunday_scan_includes_the_previous_week_and_excludes_older_buckets(self) -> None:
        sunday = int(dt.datetime(2026, 12, 27, tzinfo=dt.timezone.utc).timestamp())
        rows = aggregate_repo_stats(
            [{
                "author": {"login": "exampledev", "type": "User"},
                "total": 12,
                "weeks": [
                    {"w": sunday - 14 * 86400, "c": 7},
                    {"w": sunday - 7 * 86400, "c": 4},
                    {"w": sunday, "c": 1},
                ],
            }],
            sunday + 4 * 3600 + 45 * 60,
        )
        self.assertEqual(rows[0]["weekly_contributions"], 5)
        self.assertEqual(rows[0]["monthly_contributions"], 12)
        at_midnight = aggregate_repo_stats(
            [{"author": {"login": "exampledev"}, "total": 11, "weeks": [
                {"w": sunday - 14 * 86400, "c": 7},
                {"w": sunday - 7 * 86400, "c": 4},
            ]}],
            sunday,
        )
        self.assertEqual(at_midnight[0]["weekly_contributions"], 4)

    def test_is_human_login_filters_bots_and_orgs(self) -> None:
        self.assertTrue(is_human_login("VORTEX955", "User"))
        self.assertFalse(is_human_login("dependabot[bot]", "Bot"))
        self.assertFalse(is_human_login("claude", "User"))
        self.assertFalse(is_human_login("syrianzone", "Organization"))

    def test_keeps_the_seed_when_any_repository_fails_after_an_empty_success(self) -> None:
        with TemporaryDirectory() as folder:
            projects = Path(folder, "projects.json")
            seed = Path(folder, "contributors.json")
            projects.write_text(json.dumps({"projects": [
                {"github_repo": "example/empty", "slug": "empty"},
                {"github_repo": "example/unavailable", "slug": "unavailable"},
            ]}), encoding="utf-8")
            seed.write_text("previous snapshot", encoding="utf-8")
            with (
                patch("sync_contributors.PROJECTS_PATH", projects),
                patch("sync_contributors.OUTPUT_PATH", seed),
                patch("sync_contributors.fetch_repo_is_fork", return_value=False),
                patch("sync_contributors.fetch_repo_contributions", side_effect=[[], None]),
            ):
                self.assertEqual(write_snapshot(None), 1)
            self.assertEqual(seed.read_text(encoding="utf-8"), "previous snapshot")

    def test_returns_unavailable_when_github_is_still_computing_stats(self) -> None:
        with (
            patch("sync_contributors._github_get", return_value=(202, None)) as request,
            patch("sync_contributors.time.sleep"),
        ):
            self.assertIsNone(fetch_repo_contributions("example/pending", None, 0))
        self.assertEqual(request.call_count, 3)
        self.assertTrue(all(call.args[0].endswith("/stats/contributors") for call in request.call_args_list))

    def test_seed_records_recent_activity_for_each_project(self) -> None:
        with TemporaryDirectory() as folder:
            projects = Path(folder, "projects.json")
            seed = Path(folder, "contributors.json")
            projects.write_text(json.dumps({"projects": [
                {"github_repo": "example/first", "slug": "first"},
                {"github_repo": "example/second", "slug": "second"},
            ]}), encoding="utf-8")
            first = {
                "username": "exampledev",
                "avatar_url": "https://example.com/avatar.png",
                "weekly_contributions": 0,
                "monthly_contributions": 3,
                "yearly_contributions": 7,
                "total_contributions": 12,
            }
            second = {
                **first,
                "weekly_contributions": 5,
                "monthly_contributions": 8,
                "yearly_contributions": 9,
            }
            with (
                patch("sync_contributors.PROJECTS_PATH", projects),
                patch("sync_contributors.OUTPUT_PATH", seed),
                patch("sync_contributors.fetch_repo_is_fork", return_value=False),
                patch("sync_contributors.fetch_repo_contributions", side_effect=[[first], [second]]),
                patch("sync_contributors.time.sleep"),
            ):
                self.assertEqual(write_snapshot(None), 0)
            contributor = json.loads(seed.read_text(encoding="utf-8"))["contributors"][0]
            self.assertEqual(contributor["monthly_contributions"], 11)
            self.assertEqual(
                [(p["slug"], p["weekly_contributions"], p["monthly_contributions"], p["yearly_contributions"])
                 for p in contributor["projects"]],
                [("first", 0, 3, 7), ("second", 5, 8, 9)],
            )

    def test_build_names_query_batches_logins(self) -> None:
        q = build_names_query(["VORTEX955", "omaralbeik"])
        self.assertIn('u0: user(login: "VORTEX955") { login name }', q)
        self.assertIn('u1: user(login: "omaralbeik") { login name }', q)

    def test_validate_document_checks_duplicates_and_projects(self) -> None:
        bad = {
            "meta": {"synced_at": ""},
            "contributors": [
                {
                    "username": "dev1",
                    "weekly_contributions": 1,
                    "monthly_contributions": 2,
                    "yearly_contributions": 3,
                    "total_contributions": 4,
                    "projects": [],
                }
            ],
        }
        errors = validate_document(bad)
        self.assertTrue(any("synced_at" in e for e in errors))
        self.assertTrue(any("at least one Codex project" in e for e in errors))


if __name__ == "__main__":
    unittest.main()
