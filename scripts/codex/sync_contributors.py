#!/usr/bin/env python3
"""Aggregate real public contributions across Syrian open-source projects in Codex.

Instead of pulling global/private GitHub profile calendars, this script counts
only public commits made directly to non-fork repositories listed in
`resources/data/codex-projects.json` via GitHub's official REST API:
  - `GET /repos/{owner}/{repo}/stats/contributors` (weekly/monthly/yearly/total commits)
  - fallback to `GET /repos/{owner}/{repo}/contributors?per_page=100` if GitHub
    stats are still computing after retries

Uses ONLY the Python standard library (zero external packages).

Usage:
    python3 scripts/codex/sync_contributors.py --check
    python3 scripts/codex/sync_contributors.py --write   # uses GITHUB_TOKEN if set
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
PROJECTS_PATH = ROOT / "resources" / "data" / "codex-projects.json"
OUTPUT_PATH = ROOT / "resources" / "data" / "codex-contributors.json"

REST_API_URL = "https://api.github.com"
GRAPHQL_URL = "https://api.github.com/graphql"
NAME_BATCH_SIZE = 25
LOGIN_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")
GITHUB_REPO_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?/(?!\.{1,2}$)[A-Za-z0-9_.-]+$")
IGNORED_BOT_LOGINS = {
    "dependabot",
    "dependabot-preview",
    "github-actions",
    "renovate",
    "codecov",
    "pre-commit-ci",
    "snyk-bot",
    "mergify",
    "greenkeeper",
    "imgbot",
    "allcontributors",
    "copilot",
    "copilot-swe-agent",
    "claude",
    "cursoragent",
    "google-labs-jules",
}


def is_human_login(login: str, user_type: str | None = None) -> bool:
    if user_type and user_type != "User":
        return False
    clean = login.strip()
    if not clean or clean.endswith("[bot]") or clean.lower().endswith("-bot"):
        return False
    if clean.lower() in IGNORED_BOT_LOGINS:
        return False
    return bool(LOGIN_RE.match(clean))


def _github_get(path: str, token: str | None) -> tuple[int, Any]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "syrianzone-codex-contributors-sync/2.0",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(f"{REST_API_URL}{path}", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            status = int(resp.status)
            raw = resp.read().decode("utf-8").strip()
            return status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as err:
        return int(err.code), None
    except (urllib.error.URLError, TimeoutError, ValueError):
        return 0, None


def fetch_repo_is_fork(repo: str, token: str | None) -> bool | None:
    status, payload = _github_get(f"/repos/{repo}", token)
    if status == 200 and isinstance(payload, dict) and isinstance(payload.get("fork"), bool):
        return payload["fork"]
    return None


def build_names_query(usernames: list[str]) -> str:
    parts = []
    for idx, username in enumerate(usernames):
        escaped = username.replace("\\", "\\\\").replace('"', '\\"')
        parts.append(f'u{idx}: user(login: "{escaped}") {{ login name }}')
    return "query { " + " ".join(parts) + " }"


def fetch_github_display_names(usernames: list[str], token: str | None) -> dict[str, str]:
    """Fetch public GitHub display names in lightweight GraphQL batches (~25/req)."""
    if not token or not usernames:
        return {}

    names: dict[str, str] = {}
    for start in range(0, len(usernames), NAME_BATCH_SIZE):
        batch = usernames[start : start + NAME_BATCH_SIZE]
        body = json.dumps({"query": build_names_query(batch)}).encode("utf-8")
        req = urllib.request.Request(
            GRAPHQL_URL,
            data=body,
            method="POST",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "Accept": "application/vnd.github+json",
                "User-Agent": "syrianzone-codex-contributors-sync/2.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, ValueError):
            continue

        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict):
            continue
        for idx in range(len(batch)):
            node = data.get(f"u{idx}")
            if not isinstance(node, dict):
                continue
            login = str(node.get("login") or "").strip().lower()
            name = str(node.get("name") or "").strip()
            if login and name:
                names[login] = name
    return names


def aggregate_repo_stats(
    stats_payload: Any,
    now_ts: int,
) -> list[dict[str, Any]]:
    """Convert GitHub `/stats/contributors` payload into per-user commit windows."""
    if not isinstance(stats_payload, list):
        return []

    week_cutoff = now_ts - 7 * 86400
    month_cutoff = now_ts - 30 * 86400
    year_cutoff = now_ts - 365 * 86400

    rows: list[dict[str, Any]] = []
    for entry in stats_payload:
        if not isinstance(entry, dict):
            continue
        author = entry.get("author")
        if not isinstance(author, dict):
            continue
        login = str(author.get("login") or "").strip()
        user_type = str(author.get("type") or "")
        if not is_human_login(login, user_type):
            continue

        total = max(0, int(entry.get("total") or 0))
        weekly = 0
        monthly = 0
        yearly = 0
        for bucket in entry.get("weeks") or []:
            if not isinstance(bucket, dict):
                continue
            week_start = int(bucket.get("w") or 0)
            commits = max(0, int(bucket.get("c") or 0))
            if commits == 0 or week_start > now_ts:
                continue
            # GitHub's `w` is the Sunday 00:00 UTC start of that 7-day bucket.
            week_end = week_start + 7 * 86400
            if week_end > week_cutoff:
                weekly += commits
            if week_end > month_cutoff:
                monthly += commits
            if week_end > year_cutoff:
                yearly += commits

        if total == 0:
            total = yearly
        if total <= 0:
            continue

        rows.append(
            {
                "username": login,
                "avatar_url": str(author.get("avatar_url") or f"https://github.com/{login}.png"),
                "weekly_contributions": weekly,
                "monthly_contributions": monthly,
                "yearly_contributions": yearly,
                "total_contributions": total,
            }
        )

    return rows


def fetch_repo_contributions(repo: str, token: str | None, now_ts: int) -> list[dict[str, Any]] | None:
    """Return weekly statistics, including a successful empty result, or None on failure."""
    for attempt in range(3):
        status, payload = _github_get(f"/repos/{repo}/stats/contributors", token)
        if status == 204:
            return []
        if status == 200 and isinstance(payload, list):
            return aggregate_repo_stats(payload, now_ts)
        if status != 202:
            break
        if attempt < 2:
            time.sleep(2.0 * (attempt + 1))
    return None


def validate_document(doc: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(doc, dict):
        return ["codex-contributors.json must be a JSON object"]

    meta = doc.get("meta")
    if not isinstance(meta, dict):
        errors.append("missing meta object")
    else:
        synced_at = meta.get("synced_at")
        if not isinstance(synced_at, str) or not synced_at.strip():
            errors.append("meta.synced_at is required")
        else:
            try:
                dt.datetime.fromisoformat(synced_at.replace("Z", "+00:00"))
            except ValueError:
                errors.append("meta.synced_at must be ISO-8601")

    contributors = doc.get("contributors")
    if not isinstance(contributors, list) or len(contributors) == 0:
        errors.append("contributors must be a non-empty JSON list")
        return errors

    seen: set[str] = set()
    for idx, item in enumerate(contributors):
        if not isinstance(item, dict):
            errors.append(f"contributor #{idx}: must be an object")
            continue
        username = item.get("username")
        if not isinstance(username, str) or not username.strip():
            errors.append(f"contributor #{idx}: missing username")
            continue
        key = username.lower()
        if key in seen:
            errors.append(f"contributor #{idx}: duplicate username '{username}'")
        seen.add(key)

        for field in (
            "weekly_contributions",
            "monthly_contributions",
            "yearly_contributions",
            "total_contributions",
        ):
            val = item.get(field)
            if not isinstance(val, int) or val < 0:
                errors.append(f"contributor '{username}': invalid {field}")

        projects = item.get("projects")
        if not isinstance(projects, list) or len(projects) == 0:
            errors.append(f"contributor '{username}': must reference at least one Codex project")
            continue
        for project in projects:
            if not isinstance(project, dict) or not project.get("slug"):
                errors.append(f"contributor '{username}': invalid project reference")
                continue
            for field in ("weekly_contributions", "monthly_contributions", "yearly_contributions"):
                val = project.get(field)
                if type(val) is not int or val < 0:
                    errors.append(f"contributor '{username}', project '{project['slug']}': invalid {field}")

    return errors


def write_snapshot(token: str | None) -> int:
    projects_doc = json.loads(PROJECTS_PATH.read_text(encoding="utf-8"))
    projects = projects_doc.get("projects") or []

    now_utc = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    now_ts = int(now_utc.timestamp())

    aggregated: dict[str, dict[str, Any]] = {}
    scanned_repos = 0

    for project in projects:
        if not isinstance(project, dict):
            continue
        if project.get("is_own_repo") is False:
            continue
        repo = str(project.get("github_repo") or "").strip()
        slug = str(project.get("slug") or "").strip()
        name_ar = str(project.get("name_ar") or "").strip()
        if not repo or not GITHUB_REPO_RE.match(repo) or not slug:
            continue

        if project.get("is_hidden") is True:
            continue
        is_fork = fetch_repo_is_fork(repo, token)
        if is_fork is None:
            print(f"[codex-contributors] Could not read metadata for {repo}; seed was retained.", file=sys.stderr)
            return 1
        if is_fork:
            print(f"[codex-contributors] Skipping forked repo {repo}", file=sys.stderr)
            continue

        maintainer_map: dict[str, tuple[str, str | None]] = {}
        for m in project.get("maintainers") or []:
            if isinstance(m, dict) and m.get("github"):
                maintainer_map[str(m["github"]).strip().lower()] = (
                    str(m.get("name") or m["github"]).strip(),
                    (str(m["role_ar"]).strip() if m.get("role_ar") else None),
                )

        rows = fetch_repo_contributions(repo, token, now_ts)
        if rows is None:
            print(f"[codex-contributors] Could not read contribution statistics for {repo}; seed was retained.", file=sys.stderr)
            return 1

        scanned_repos += 1
        for row in rows:
            key = row["username"].lower()
            maintainer_info = maintainer_map.get(key)
            if key not in aggregated:
                aggregated[key] = {
                    "username": row["username"],
                    "display_name": maintainer_info[0] if maintainer_info else None,
                    "avatar_url": row["avatar_url"],
                    "weekly_contributions": 0,
                    "monthly_contributions": 0,
                    "yearly_contributions": 0,
                    "total_contributions": 0,
                    "projects": [],
                }
            target = aggregated[key]
            if not target["display_name"] and maintainer_info:
                target["display_name"] = maintainer_info[0]
            target["weekly_contributions"] += row["weekly_contributions"]
            target["monthly_contributions"] += row["monthly_contributions"]
            target["yearly_contributions"] += row["yearly_contributions"]
            target["total_contributions"] += row["total_contributions"]
            target["projects"].append(
                {
                    "slug": slug,
                    "name_ar": name_ar,
                    "github_repo": repo,
                    "commits": row["total_contributions"],
                    "weekly_contributions": row["weekly_contributions"],
                    "monthly_contributions": row["monthly_contributions"],
                    "yearly_contributions": row["yearly_contributions"],
                    "role_ar": maintainer_info[1] if maintainer_info else None,
                }
            )

        time.sleep(0.15)

    contributors = list(aggregated.values())
    missing_name_logins = [
        item["username"] for item in contributors if not item.get("display_name")
    ]
    fetched_names = fetch_github_display_names(missing_name_logins, token)
    for item in contributors:
        if not item.get("display_name"):
            resolved = fetched_names.get(item["username"].lower())
            if resolved:
                item["display_name"] = resolved
        item["projects"].sort(key=lambda p: (-p["commits"], p["slug"]))

    contributors.sort(
        key=lambda c: (-c["total_contributions"], -c["yearly_contributions"], c["username"].lower())
    )

    existing_github_synced_at = None
    if OUTPUT_PATH.is_file():
        try:
            prev_doc = json.loads(OUTPUT_PATH.read_text(encoding="utf-8"))
            if isinstance(prev_doc, dict) and isinstance(prev_doc.get("meta"), dict):
                val = prev_doc["meta"].get("github_synced_at")
                if isinstance(val, str) and val:
                    existing_github_synced_at = val
        except Exception:
            existing_github_synced_at = None

    meta: dict[str, Any] = {
        "synced_at": now_utc.isoformat().replace("+00:00", "Z"),
        "projects_scanned": scanned_repos,
        "contributors_count": len(contributors),
        "source": "codex-projects-github-rest",
    }
    if existing_github_synced_at:
        meta["github_synced_at"] = existing_github_synced_at

    doc = {
        "meta": meta,
        "contributors": contributors,
    }

    errors = validate_document(doc)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    OUTPUT_PATH.write_text(
        json.dumps(doc, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(
        f"[codex-contributors] Synced {len(contributors)} real contributors across "
        f"{scanned_repos} Codex repos at {doc['meta']['synced_at']}."
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate or refresh real public contributors across Codex repositories."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Offline schema check on codex-contributors.json")
    mode.add_argument("--write", action="store_true", help="Fetch live repo commits from GitHub REST API")
    args = parser.parse_args(argv)

    if args.check:
        doc = json.loads(OUTPUT_PATH.read_text(encoding="utf-8"))
        errors = validate_document(doc)
        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(
            f"OK: {len(doc['contributors'])} contributors across "
            f"{doc['meta'].get('projects_scanned', 0)} projects (synced_at={doc['meta']['synced_at']})."
        )
        return 0

    token = os.environ.get("GITHUB_TOKEN", "").strip() or None
    return write_snapshot(token)


if __name__ == "__main__":
    raise SystemExit(main())
