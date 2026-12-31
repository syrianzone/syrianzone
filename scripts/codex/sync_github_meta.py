#!/usr/bin/env python3
"""Refresh and verify GitHub repository metadata in resources/data/codex-projects.json.

Usage:
    python3 scripts/codex/sync_github_meta.py --check
    python3 scripts/codex/sync_github_meta.py --write

Reads each entry with a `github_repo` (`owner/repo`), fetches live metadata from
the GitHub REST API (honouring GITHUB_TOKEN when present), and validates that
required fields and license/status constraints stay consistent.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DATA_PATH = ROOT / "resources" / "data" / "codex-projects.json"

GITHUB_REPO_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?/(?!\.{1,2}$)[A-Za-z0-9_.-]+$")

ALLOWED_CATEGORIES = {
    "civic",
    "web-apps",
    "mobile-apps",
    "desktop-apps",
    "dev-tools",
    "libraries",
    "ai-data",
    "bots-extensions",
    "security-infra",
    "islamic",
    "education",
    "design-fonts",
    "games",
    "other",
}

ALLOWED_STATUSES = {
    "active",
    "maintaining",
    "seeking_maintainers",
    "archived",
}


def fetch_github_repo(full_name: str, token: str | None = None) -> dict[str, Any]:
    if not GITHUB_REPO_RE.match(full_name):
        raise ValueError(f"Invalid GitHub repo identifier: {full_name!r}")
    url = f"https://api.github.com/repos/{full_name}"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "syrianzone-codex-sync/1.0",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


def apply_github_payload(project: dict[str, Any], payload: dict[str, Any], synced_at: str) -> dict[str, Any]:
    updated = dict(project)
    updated["stars_count"] = int(payload.get("stargazers_count") or 0)
    updated["forks_count"] = int(payload.get("forks_count") or 0)
    updated["open_issues_count"] = int(payload.get("open_issues_count") or 0)

    current_url = str(project.get("github_url") or "").strip().rstrip("/")
    canonical_url = "https://github.com/" + str(project.get("github_repo") or "").strip()
    if payload.get("html_url") and (not current_url or current_url.lower() == canonical_url.lower()):
        updated["github_url"] = str(payload["html_url"])

    if payload.get("pushed_at"):
        updated["repo_pushed_at"] = str(payload["pushed_at"])

    license_obj = payload.get("license")
    if isinstance(license_obj, dict):
        spdx = license_obj.get("spdx_id")
        if spdx and spdx != "NOASSERTION":
            updated["license"] = str(spdx)

    if payload.get("language") and not updated.get("primary_language"):
        updated["primary_language"] = str(payload["language"])

    if payload.get("archived") is True:
        updated["status"] = "archived"

    if updated.get("status") == "archived":
        updated["looking_for_contributors"] = False
    elif updated.get("looking_for_contributors") and updated.get("repo_pushed_at"):
        synced = dt.datetime.fromisoformat(synced_at.replace("Z", "+00:00"))
        pushed = dt.datetime.fromisoformat(str(updated["repo_pushed_at"]).replace("Z", "+00:00"))
        # Match the PHP job's year-ago date, including overflow from February 29.
        cutoff = synced.replace(year=synced.year - 1, day=1) + dt.timedelta(days=synced.day - 1)
        if pushed < cutoff:
            updated["looking_for_contributors"] = False

    updated["github_synced_at"] = synced_at
    return updated


def validate_dataset(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    projects = data.get("projects")
    if not isinstance(projects, list) or not projects:
        return ["`projects` must be a non-empty list"]

    seen_slugs: set[str] = set()
    seen_repos: set[str] = set()

    for idx, project in enumerate(projects):
        prefix = f"projects[{idx}]"
        slug = project.get("slug")
        if not isinstance(slug, str) or not slug:
            errors.append(f"{prefix}: missing slug")
        elif slug in seen_slugs:
            errors.append(f"{prefix}: duplicate slug '{slug}'")
        else:
            seen_slugs.add(slug)

        for required in ("name", "name_ar", "tagline_ar", "description_ar"):
            if not isinstance(project.get(required), str) or not project[required].strip():
                errors.append(f"{prefix} ({slug}): missing {required}")

        category = project.get("category")
        if category not in ALLOWED_CATEGORIES:
            errors.append(f"{prefix} ({slug}): invalid category '{category}'")

        status = project.get("status")
        if status not in ALLOWED_STATUSES:
            errors.append(f"{prefix} ({slug}): invalid status '{status}'")

        github_repo = project.get("github_repo")
        if github_repo is not None:
            if not isinstance(github_repo, str) or not GITHUB_REPO_RE.match(github_repo):
                errors.append(f"{prefix} ({slug}): invalid github_repo '{github_repo}'")
            else:
                key = github_repo.lower()
                if key in seen_repos:
                    errors.append(f"{prefix} ({slug}): duplicate github_repo '{github_repo}'")
                seen_repos.add(key)

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Validate codex-projects.json offline without network calls")
    parser.add_argument("--write", action="store_true", help="Fetch live metadata from GitHub and rewrite codex-projects.json")
    args = parser.parse_args(argv)

    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    errors = validate_dataset(data)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    if args.check or not args.write:
        print(f"OK: validated {len(data['projects'])} Codex projects.")
        return 0

    token = os.environ.get("GITHUB_TOKEN") or None
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    refreshed: list[dict[str, Any]] = []

    for project in data["projects"]:
        repo = project.get("github_repo")
        if not repo:
            refreshed.append(project)
            continue
        try:
            payload = fetch_github_repo(repo, token=token)
            refreshed.append(apply_github_payload(project, payload, now_iso))
            print(f"Synced {repo} ({payload.get('stargazers_count', 0)} stars)")
        except urllib.error.URLError as exc:
            print(f"WARN: could not sync {repo}: {exc}", file=sys.stderr)
            refreshed.append(project)

    data["meta"]["synced_at"] = now_iso
    data["projects"] = refreshed

    errors = validate_dataset(data)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    DATA_PATH.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(refreshed)} projects to {DATA_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
