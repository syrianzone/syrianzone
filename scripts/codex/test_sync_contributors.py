import datetime as dt
import unittest

from sync_contributors import (
    aggregate_repo_stats,
    build_names_query,
    is_human_login,
    validate_document,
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

    def test_is_human_login_filters_bots_and_orgs(self) -> None:
        self.assertTrue(is_human_login("VORTEX955", "User"))
        self.assertFalse(is_human_login("dependabot[bot]", "Bot"))
        self.assertFalse(is_human_login("claude", "User"))
        self.assertFalse(is_human_login("syrianzone", "Organization"))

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
