#!/usr/bin/env python3
"""One round of the compile phase. GitHub Actions is the compiler.

usage:
  round.py <max-wave | all> "<commit message>"   commit, push, wait, report
  round.py --wait <sha>                          only wait for the run of a commit that is pushed, and report

Steps: declare the modules up to the wave (modgen.py), format, commit the port files under rust/, push,
wait for the `rust` workflow run of that commit, download its diagnostics, and split them into work
files. Prints one JSON object on stdout:

  {"sha", "run", "check": pass|fail, "test": pass|fail|skipped, "test_mysql": pass|fail|skipped, "lint": pass|fail,
   "errors": N, "units": [{"unit", "errors", "file"}],
   "tests_failed": M, "test_files": [{"test_file", "database", "failed", "file"}],
   "lint_errors": K, "lint_units": [{"unit", "errors", "file"}]}

A wait ends after 520 seconds, because the caller's shell allows a command 10 minutes. The output is then
{"pending": true, "sha": ...}: call `round.py --wait <sha>` to go on.

The work files are under /tmp/sz-port/round. The queue comes from the compiler and the test runner,
never from memory. Run it again after every fix.

Environment: PORT_CARGO_HOME is the cargo home that holds the fetched crates (for cargo fmt in docker).
"""
import collections
import csv
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time

REPO, BRANCH, WORKFLOW = "syrianzone/syrianzone", "rewrite/laravel-rust", "rust"
ROOT = pathlib.Path(__file__).resolve().parents[2]
PORTING = ROOT / "rust" / "porting"
OUT = pathlib.Path("/tmp/sz-port/round")
WAVES = OUT.parent / "waves"  # the wave that each pushed sha declared, for `--wait` and green.txt
CARGO_HOME = os.environ.get("PORT_CARGO_HOME", "/home/worker/build/laravel-rust-fetch/cargo-home")


def run(*command, check=True, cwd=ROOT):
  result = subprocess.run(command, cwd=cwd, text=True, capture_output=True)
  if check and result.returncode != 0:
    sys.exit(f"{' '.join(command)} failed:\n{result.stdout}\n{result.stderr}")
  return result


def gh_json(*args):
  return json.loads(run("gh", *args, "--repo", REPO).stdout or "null")


def format_rust():
  # cargo fmt reads the mod tree, so it formats exactly the files the compiler will see.
  uid = f"{os.getuid()}:{os.getgid()}"
  result = run("docker", "run", "--rm", "--network=none", "-u", uid, "-e", "HOME=/tmp", "-e", "CARGO_HOME=/cargo",
               "-v", f"{CARGO_HOME}:/cargo", "-v", f"{ROOT / 'rust'}:/w", "-w", "/w", "sz-rust-tools", "cargo", "fmt", check=False)
  if result.returncode != 0:
    print(f"cargo fmt could not format every file (CI will name the syntax errors):\n{result.stderr[-2000:]}", file=sys.stderr)


def wait_for_run(sha, deadline):
  """Return the id of a finished run that compiled `sha`, or None when the deadline passes first.

  A newer push replaces a queued run of the same branch, so the run of `sha` itself can end as cancelled.
  The branch is linear: the oldest run that was not cancelled and whose head contains `sha` compiled our files.
  """
  while time.monotonic() < deadline:
    runs = gh_json("run", "list", "--branch", BRANCH, "--workflow", WORKFLOW, "--limit", "15", "--json", "databaseId,headSha,status,conclusion")
    for item in reversed(runs or []):
      contains = run("git", "merge-base", "--is-ancestor", sha, item["headSha"], check=False).returncode == 0
      if not contains or item["conclusion"] == "cancelled":
        continue
      if item["status"] == "completed":
        return item["databaseId"]
      break  # the run that will answer is still going
    time.sleep(20)
  return None


def step_failed(jobs, job_name, step_name):
  for job in jobs:
    if job["name"] == job_name:
      return any(step["name"] == step_name and step["conclusion"] == "failure" for step in job["steps"])
  return False


def read_jobs(run_id):
  """GitHub can mark a run completed before its failed job names the failed step: read again until it does."""
  for _ in range(12):
    jobs = gh_json("run", "view", str(run_id), "--json", "jobs")["jobs"]
    if all(job["conclusion"] in ("success", "skipped") or any(step["conclusion"] == "failure" for step in job["steps"]) for job in jobs):
      return jobs
    time.sleep(10)
  return jobs


def job_state(jobs, job_name):
  return next((job["conclusion"] for job in jobs if job["name"] == job_name), None)


def split_test_log(log_path):
  """Group the failed tests by test file. Cargo prints `Running tests/<group>/main.rs` before each binary."""
  binary, name, blocks = "", None, collections.defaultdict(list)
  for line in log_path.read_text(encoding="utf-8", errors="replace").splitlines():
    running = re.match(r"\s+Running (\S+)", line)
    header = re.match(r"---- (\S+) stdout ----", line)
    if running:
      binary, name = running.group(1), None
    elif header:
      name = header.group(1)
      blocks[(binary, name)].append(line)
    elif line.startswith("failures:") or line.startswith("test result:"):
      name = None
    elif name:
      blocks[(binary, name)].append(line)
  by_file = collections.defaultdict(list)
  for (binary, name), lines in blocks.items():
    # tests/feature/main.rs + polls::votes::guest_cannot_vote -> tests/feature/polls/votes.rs
    modules = name.split("::")[:-1]
    test_file = str(pathlib.Path(binary).parent.joinpath(*modules)) + ".rs" if modules else binary
    by_file[test_file].append("\n".join(lines))
  return by_file


def split_diagnostics(json_path, out_dir):
  """Run errors.py on cargo JSON output. Return (total, [{"unit", "errors", "file"}])."""
  total, units = 0, []
  for line in run("python3", str(PORTING / "errors.py"), str(json_path), str(out_dir)).stdout.splitlines():
    count, unit, *_ = line.split("\t")
    if unit == "total":
      total = int(count)
    else:
      units.append({"unit": unit, "errors": int(count), "file": str(out_dir / f"{unit}.txt")})
  return total, units


def push_round(wave, message):
  print(run("python3", str(PORTING / "modgen.py"), wave).stdout.strip(), file=sys.stderr)
  format_rust()
  # Not rust/bench: a change there starts the hour-long benchmark workflow.
  run("git", "add", "rust/src", "rust/tests", "rust/database", "rust/resources", "rust/porting", "rust/Cargo.toml", "rust/Cargo.lock", "rust/build.rs")
  if run("git", "diff", "--cached", "--quiet", check=False).returncode == 0:
    sys.exit("nothing changed under rust/, so there is nothing to compile")
  run("git", "commit", "-q", "-m", message)
  run("git", "push", "-q", "origin", BRANCH)
  sha = run("git", "rev-parse", "HEAD").stdout.strip()
  WAVES.mkdir(parents=True, exist_ok=True)
  (WAVES / sha).write_text(wave, encoding="utf-8")
  return sha


def record_green(sha):
  """A green round compiled every existing target of its waves: list them in green.txt so modgen.py keeps them declared."""
  if not (WAVES / sha).exists():
    return
  wave = (WAVES / sha).read_text(encoding="utf-8").strip()
  with open(PORTING / "manifest.tsv", encoding="utf-8", newline="") as handle:
    rows = list(csv.DictReader(handle, delimiter="\t"))
  green = PORTING / "green.txt"
  targets = set(green.read_text(encoding="utf-8").split()) if green.exists() else set()
  targets |= {row["target"] for row in rows if (wave == "all" or int(row["wave"]) <= int(wave)) and (ROOT / row["target"]).exists()}
  green.write_text("".join(f"{target}\n" for target in sorted(targets)), encoding="utf-8")


def main():
  sha = sys.argv[2] if sys.argv[1] == "--wait" else push_round(sys.argv[1], sys.argv[2])
  run_id = wait_for_run(sha, time.monotonic() + 520)
  if run_id is None:
    print(json.dumps({"pending": True, "sha": sha}))
    return
  shutil.rmtree(OUT, ignore_errors=True)
  OUT.mkdir(parents=True)
  jobs = read_jobs(run_id)
  report = {"sha": sha, "run": run_id, "errors": 0, "units": [], "tests_failed": 0, "test_files": [], "lint_errors": 0, "lint_units": []}
  check_failed = step_failed(jobs, "check and test", "check")
  test_failed = step_failed(jobs, "check and test", "test")
  mysql_failed = step_failed(jobs, "check and test", "test on mysql")
  report["check"] = "fail" if check_failed else "pass"
  report["test"] = "skipped" if check_failed else "fail" if test_failed else "pass"
  report["test_mysql"] = "skipped" if check_failed else "fail" if mysql_failed else "pass"
  report["lint"] = "pass" if job_state(jobs, "format and lint") == "success" else "fail"
  if job_state(jobs, "check and test") != "success" and not (check_failed or test_failed or mysql_failed):
    report["check"] = "error: the job failed outside the check and test steps, read the run log"

  if check_failed:
    run("gh", "run", "download", str(run_id), "--repo", REPO, "-n", "rust-check", "-D", str(OUT / "check"))
    report["errors"], report["units"] = split_diagnostics(OUT / "check" / "check.json", OUT / "errors")
  elif test_failed or mysql_failed:
    run("gh", "run", "download", str(run_id), "--repo", REPO, "-n", "rust-test", "-D", str(OUT / "test"))
    (OUT / "tests").mkdir()
    for database, log_name in (("sqlite", "test.log"), ("mysql", "test-mysql.log")):
      log_path = OUT / "test" / log_name
      if not log_path.exists():
        continue
      for test_file, blocks in sorted(split_test_log(log_path).items(), key=lambda item: -len(item[1])):
        path = OUT / "tests" / f"{database}__{test_file.replace('/', '__')}.txt"
        path.write_text("\n\n".join(blocks), encoding="utf-8")
        report["test_files"].append({"test_file": test_file, "database": database, "failed": len(blocks), "file": str(path)})
        report["tests_failed"] += len(blocks)
  if report["lint"] == "fail":
    # No artifact means the job failed before clippy ran: cargo fmt --check, or a compile error that `check` reports too.
    found = run("gh", "run", "download", str(run_id), "--repo", REPO, "-n", "rust-clippy", "-D", str(OUT / "clippy"), check=False)
    if found.returncode == 0:
      report["lint_errors"], report["lint_units"] = split_diagnostics(OUT / "clippy" / "clippy.json", OUT / "lint")

  if (report["check"], report["test"], report["test_mysql"], report["lint"]) == ("pass", "pass", "pass", "pass"):
    record_green(sha)
  (OUT / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
  print(json.dumps(report, indent=1))


if __name__ == "__main__":
  main()
