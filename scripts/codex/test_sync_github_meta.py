"""Unit tests for scripts/codex/sync_github_meta.py."""

import json
import unittest
from pathlib import Path

import sync_github_meta as sync


class SyncGithubMetaTest(unittest.TestCase):
    def test_committed_dataset_is_valid(self) -> None:
        data = json.loads(sync.DATA_PATH.read_text(encoding="utf-8"))
        self.assertEqual(sync.validate_dataset(data), [])
        self.assertGreaterEqual(len(data["projects"]), 20)

    def test_apply_github_payload_updates_counts_and_archives(self) -> None:
        base = {
            "slug": "demo",
            "name": "Demo",
            "name_ar": "تجريبي",
            "tagline_ar": "وصف قصير",
            "description_ar": "وصف أطول",
            "category": "civic",
            "status": "active",
            "github_repo": "org/demo",
            "license": None,
            "primary_language": None,
            "looking_for_contributors": True,
        }
        updated = sync.apply_github_payload(
            base,
            {
                "stargazers_count": 42,
                "forks_count": 7,
                "open_issues_count": 3,
                "html_url": "https://github.com/org/demo",
                "pushed_at": "2026-12-24T12:00:00Z",
                "license": {"spdx_id": "MIT"},
                "language": "TypeScript",
                "archived": True,
            },
            "2026-12-25T08:00:00Z",
        )
        self.assertEqual(updated["stars_count"], 42)
        self.assertEqual(updated["forks_count"], 7)
        self.assertEqual(updated["open_issues_count"], 3)
        self.assertEqual(updated["license"], "MIT")
        self.assertEqual(updated["primary_language"], "TypeScript")
        self.assertEqual(updated["github_url"], "https://github.com/org/demo")
        self.assertEqual(updated["status"], "archived")
        self.assertFalse(updated["looking_for_contributors"])
        self.assertEqual(updated["github_synced_at"], "2026-12-25T08:00:00Z")

    def test_apply_github_payload_preserves_a_custom_repository_url(self) -> None:
        custom_url = "https://github.com/org/demo/tree/main/docs"
        project = {"github_repo": "org/demo", "github_url": custom_url}
        updated = sync.apply_github_payload(
            project, {"html_url": "https://github.com/org/demo"}, "2026-12-25T08:00:00Z"
        )
        self.assertEqual(updated["github_url"], custom_url)

    def test_disables_contributor_recruitment_after_a_year_without_a_push(self) -> None:
        project = {"status": "active", "looking_for_contributors": True}
        synced = "2026-12-25T08:00:00Z"
        self.assertFalse(sync.apply_github_payload(project, {"pushed_at": "2025-12-25T07:59:59Z"}, synced)["looking_for_contributors"])
        self.assertTrue(sync.apply_github_payload(project, {"pushed_at": "2025-12-25T08:00:00Z"}, synced)["looking_for_contributors"])

    def test_validate_dataset_rejects_traversal_repo_and_accepts_all_categories(self) -> None:
        bad = {
            "projects": [
                {
                    "slug": "bad",
                    "name": "Bad",
                    "name_ar": "سيء",
                    "tagline_ar": "وصف",
                    "description_ar": "وصف أطول",
                    "category": "mobile-apps",
                    "status": "active",
                    "github_repo": "../users",
                }
            ]
        }
        errors = sync.validate_dataset(bad)
        self.assertTrue(any("invalid github_repo" in e for e in errors))
        self.assertFalse(any("invalid category" in e for e in errors))


if __name__ == "__main__":
    unittest.main()
