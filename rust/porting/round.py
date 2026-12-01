#!/usr/bin/env python3
"""One round of the compile phase. GitHub Actions is the compiler.

usage: round.py <max-wave | all> "<commit message>"

Steps: declare the modules up to the wave (modgen.py), format, commit everything under rust/, push,
wait for the `rust` workflow run of that commit, download its diagnostics, and split them into work
files. Prints one JSON object on stdout:

  {"sha", "run", "check": pass|fail, "test": pass|fail|skipped, "lint": pass|fail,
   "errors": N, "units": [{"unit", "errors", "file"}],
   "tests_failed": M, "test_files": [{"test_file", "failed", "file"}], "lint_log": path|null}

The work files are under /tmp/sz-port/round. The queue comes from the compiler and the test runner,
never from memory. Run it again after every fix.

Environment: PORT_CARGO_HOME is the cargo home that holds the fetched crates (for cargo fmt in docker).
"""
import collections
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


def wait_for_run(sha):
  """Wait for a finished run that compiled `sha`, and return its id.

  A newer push replaces a queued run of the same branch, so the run of `sha` itself can end as cancelled.
  The branch is linear: the oldest run that was not cancelled and whose head contains `sha` compiled our files.
  """
  for _ in range(180):
    runs = gh_json("run", "list", "--branch", BRANCH, "--workflow", WORKFLOW, "--limit", "15", "--json", "databaseId,headSha,status,conclusion")
    for item in reversed(runs or []):
      contains = run("git", "merge-base", "--is-ancestor", sha, item["headSha"], check=False).returncode == 0
      if not contains or item["conclusion"] == "cancelled":
        continue
      if item["status"] != "completed":
        run("gh", "run", "watch", str(item["databaseId"]), "--repo", REPO, "--interval", "20", check=False)
        break  # read the list again: the run may have been cancelled while we watched
      return item["databaseId"]
    else:
      time.sleep(10)
  sys.exit(f"no {WORKFLOW} run finished for {sha}")


def step_failed(jobs, job_name, step_name):
  for job in jobs:
    if job["name"] == job_name:
      return any(step["name"] == step_name and step["conclusion"] == "failure" for step in job["steps"])
  return False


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


def main():
  wave, message = sys.argv[1], sys.argv[2]
  shutil.rmtree(OUT, ignore_errors=True)
  OUT.mkdir(parents=True)

  print(run("python3", str(PORTING / "modgen.py"), wave).stdout.strip(), file=sys.stderr)
  format_rust()
  # Not rust/bench: a change there starts the hour-long benchmark workflow.
  run("git", "add", "rust/src", "rust/tests", "rust/database", "rust/resources", "rust/porting", "rust/Cargo.toml", "rust/Cargo.lock", "rust/build.rs")
  if run("git", "diff", "--cached", "--quiet", check=False).returncode == 0:
    sys.exit("nothing changed under rust/, so there is nothing to compile")
  run("git", "commit", "-q", "-m", message)
  run("git", "push", "-q", "origin", BRANCH)
  sha = run("git", "rev-parse", "HEAD").stdout.strip()

  run_id = wait_for_run(sha)
  jobs = gh_json("run", "view", str(run_id), "--json", "jobs")["jobs"]
  report = {"sha": sha, "run": run_id, "errors": 0, "units": [], "tests_failed": 0, "test_files": [], "lint_log": None}
  check_failed = step_failed(jobs, "check and test", "check")
  test_failed = step_failed(jobs, "check and test", "test")
  report["check"] = "fail" if check_failed else "pass"
  report["test"] = "skipped" if check_failed else "fail" if test_failed else "pass"
  report["lint"] = "pass" if job_state(jobs, "format and lint") == "success" else "fail"
  if job_state(jobs, "check and test") != "success" and not check_failed and not test_failed:
    report["check"] = "error: the job failed outside the check and test steps, read the run log"

  if check_failed:
    run("gh", "run", "download", str(run_id), "--repo", REPO, "-n", "rust-check", "-D", str(OUT / "check"))
    summary = run("python3", str(PORTING / "errors.py"), str(OUT / "check" / "check.json"), str(OUT / "errors")).stdout
    for line in summary.splitlines():
      count, unit, *_ = line.split("\t")
      if unit == "total":
        report["errors"] = int(count)
      else:
        report["units"].append({"unit": unit, "errors": int(count), "file": str(OUT / "errors" / f"{unit}.txt")})
  elif test_failed:
    run("gh", "run", "download", str(run_id), "--repo", REPO, "-n", "rust-test", "-D", str(OUT / "test"))
    (OUT / "tests").mkdir()
    for test_file, blocks in sorted(split_test_log(OUT / "test" / "test.log").items(), key=lambda item: -len(item[1])):
      path = OUT / "tests" / (test_file.replace("/", "__") + ".txt")
      path.write_text("\n\n".join(blocks), encoding="utf-8")
      report["test_files"].append({"test_file": test_file, "failed": len(blocks), "file": str(path)})
      report["tests_failed"] += len(blocks)
  if report["lint"] == "fail":
    log = run("gh", "run", "view", str(run_id), "--repo", REPO, "--log-failed", check=False).stdout
    lint_lines = [line.split("\t", 2)[-1] for line in log.splitlines() if line.startswith("format and lint")]
    (OUT / "lint.log").write_text("\n".join(lint_lines), encoding="utf-8")
    report["lint_log"] = str(OUT / "lint.log")

  print(json.dumps(report, indent=1))


if __name__ == "__main__":
  main()
