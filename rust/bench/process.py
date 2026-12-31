"""Turn one k6 run into one result record.

usage: process.py --raw raw.csv --summary k6-summary.json --samples samples.csv --target php --scenario ramp \
         --out scenario.json --points points.csv.gz [--start UNIX_SECONDS --end UNIX_SECONDS]

The windows follow the Laravel Rust benchmark's post-processing: bucket request samples by timestamp (the time a
request ended) into non-overlapping 10-second windows from the recorded k6 start time (--start, taken just before k6
starts), keep the windows that ended before k6 exited (--end), and among windows with zero failed requests pick the
one with the most successful requests (earliest on a tie). Without --start the windows begin at the first sample.
Percentiles interpolate at zero-based position (n - 1) * p / 100 and include failed requests. The raw k6 CSV is large;
the reduced per-request file (points.csv.gz) keeps what a later analysis needs.
"""
import argparse
import csv
import gzip
import json
import math
from collections import defaultdict

WINDOW = 10
PCTS = (50, 90, 95, 99)


def pct(values, p):
  if not values:
    return None
  pos = (len(values) - 1) * p / 100
  lo = math.floor(pos)
  hi = min(lo + 1, len(values) - 1)
  return round(values[lo] + (values[hi] - values[lo]) * (pos - lo), 2)


def latency(durations):
  d = sorted(durations)
  out = {f'p{p}': pct(d, p) for p in PCTS}
  out['max'] = round(d[-1], 2) if d else None
  out['avg'] = round(sum(d) / len(d), 2) if d else None
  return out


def seconds(ts):
  """bench.sh asks k6 for unix microseconds; accept seconds, milli, nano and RFC 3339 too."""
  try:
    v = float(ts)
  except ValueError:
    from datetime import datetime
    return datetime.fromisoformat(ts.replace('Z', '+00:00')).timestamp()
  if v > 1e17:
    return v / 1e9
  if v > 1e14:
    return v / 1e6
  if v > 1e11:
    return v / 1e3
  return v


def tags(extra):
  return dict(kv.split('=', 1) for kv in extra.split('&') if '=' in kv) if extra else {}


def read_raw(path, points_path):
  """Request samples as (t, endpoint, phase, status, ms, ok, error_code), dropped iterations as (t, count) and the
  times of failed checks."""
  reqs, dropped, bad_checks = [], [], []
  with open(path, newline='') as f, gzip.open(points_path, 'wt', newline='') as pf:
    rows = csv.reader(f)
    header = next(rows, [])
    col = {name: i for i, name in enumerate(header)}
    need = ['metric_name', 'timestamp', 'metric_value', 'extra_tags', 'status', 'expected_response', 'error_code']
    if any(n not in col for n in need):
      raise SystemExit(f'{path}: unexpected k6 CSV header {header}; this script needs {need}')
    m, ts, val, ext = col['metric_name'], col['timestamp'], col['metric_value'], col['extra_tags']
    st, ok, ec = col['status'], col['expected_response'], col['error_code']
    w = csv.writer(pf)
    w.writerow(['t', 'endpoint', 'phase', 'status', 'ms', 'ok', 'error_code'])
    for r in rows:
      name = r[m]
      if name == 'http_req_duration':
        t = tags(r[ext])
        if t.get('phase') == 'setup':
          continue
        rec = (seconds(r[ts]), t.get('endpoint', '?'), t.get('phase', 'load'), r[st], float(r[val]), r[ok] == 'true', r[ec])
        reqs.append(rec)
        w.writerow(rec)
      elif name == 'dropped_iterations':
        dropped.append((seconds(r[ts]), float(r[val])))
      elif name == 'checks' and float(r[val]) == 0 and tags(r[ext]).get('phase') != 'setup':
        bad_checks.append(seconds(r[ts]))
  return reqs, dropped, bad_checks


def best_window(reqs, dropped, bad_checks, start=None, end=None):
  if not reqs:
    return None
  t0 = start if start is not None else math.floor(min(r[0] for r in reqs))
  t_end = end if end is not None else max(r[0] for r in reqs)

  def window(t):
    return int((t - t0) // WINDOW)

  buckets = defaultdict(list)
  for r in reqs:
    buckets[window(r[0])].append(r)
  best = None
  for k in sorted(buckets):
    # A window that the run did not cover to its end has fewer requests than its rate; it does not count.
    if t0 + (k + 1) * WINDOW > t_end:
      break
    rs = buckets[k]
    if any(not r[5] for r in rs):
      continue
    if best is None or len(rs) > len(best[1]):
      best = (k, rs)
  if best is None:
    return {'found': False}
  k, rs = best
  return {'found': True, 'start_s': k * WINDOW, 'rps': round(len(rs) / WINDOW, 1), 'requests': len(rs),
          'latency_ms': latency([r[4] for r in rs]),
          'dropped_iterations': int(sum(v for t, v in dropped if window(t) == k)),
          'checks_failed': sum(1 for t in bad_checks if window(t) == k)}


def failure_kinds(reqs):
  out = defaultdict(int)
  for r in reqs:
    if r[5]:
      continue
    if r[6] == '1050':
      out['timeout'] += 1
    elif r[3] == '429':
      out['http_429'] += 1
    elif r[3].startswith('5'):
      out['http_5xx'] += 1
    elif r[3] in ('', '0'):
      out['network'] += 1
    else:
      out[f'http_{r[3]}'] += 1
  return dict(out)


def spike_stats(reqs):
  """Error rate per phase, and the recovery time.

  k6 tags the phase when a request starts, so the burst ends when the first `post` request starts (its end time minus
  its duration). Measuring from the last burst response instead would hide the backlog: an overloaded target answers
  burst requests seconds after the burst stopped. Recovery is the first second after the burst end from which 5
  seconds in a row each have finished `post` requests, none of them failed, and a p95 within twice the pre-spike p95
  (floor 20 ms, so a 2 ms baseline does not demand a 4 ms recovery). None when that never happens."""
  by_phase = defaultdict(list)
  for r in reqs:
    by_phase[r[2]].append(r)
  out = {}
  for ph in ('pre', 'burst', 'post'):
    rs = by_phase.get(ph, [])
    fails = sum(1 for r in rs if not r[5])
    out[ph] = {'requests': len(rs), 'failures': fails, 'error_pct': round(100 * fails / len(rs), 2) if rs else None,
               'latency_ms': latency([r[4] for r in rs])}
  limit = round(max(2 * (out['pre']['latency_ms']['p95'] or 0), 20.0), 2)
  post = by_phase.get('post', [])
  burst_end = min((r[0] - r[4] / 1000 for r in post), default=None)
  out['recovery_limit_p95_ms'] = limit
  out['recovery_s'] = None
  if burst_end is not None:
    per_sec = defaultdict(list)
    for r in post:
      per_sec[int(max(r[0] - burst_end, 0))].append(r)
    healthy = {s: all(r[5] for r in rs) and pct(sorted(r[4] for r in rs), 95) <= limit for s, rs in per_sec.items()}
    for s in sorted(healthy):
      if all(healthy.get(s + i, False) for i in range(5)):
        out['recovery_s'] = s
        break
  return out


def resources(path):
  try:
    with open(path, newline='') as f:
      rows = list(csv.DictReader(f))
  except OSError:
    return None

  def col(name):
    return [float(r[name]) for r in rows if r.get(name) not in (None, '')]

  def stat(vals, scale=1.0, digits=1):
    return {'peak': round(max(vals) / scale, digits), 'avg': round(sum(vals) / len(vals) / scale, digits)} if vals else None

  mib = 1024 * 1024
  gen = col('gen_cpu_pct')
  return {'samples': len(rows), 'cpu_pct': stat(col('app_cpu_pct')), 'rss_mib': stat(col('app_rss_bytes'), mib),
          'working_set_mib': stat(col('app_mem_bytes'), mib), 'processes_peak': int(max(col('app_procs'), default=0)),
          'generator_cpu_pct': stat(gen), 'generator_saturated': bool(gen) and max(gen) >= 90}


def main():
  ap = argparse.ArgumentParser()
  for a in ('raw', 'summary', 'samples', 'target', 'scenario', 'out', 'points'):
    ap.add_argument(f'--{a}', required=True)
  ap.add_argument('--start', type=float)
  ap.add_argument('--end', type=float)
  a = ap.parse_args()
  with open(a.summary) as f:
    summary = json.load(f)
  metrics = summary.get('metrics', {})
  reqs, dropped, bad_checks = read_raw(a.raw, a.points)
  duration = summary.get('state', {}).get('testRunDurationMs', 0) / 1000 or None
  ok = sum(1 for r in reqs if r[5])
  per_ep = defaultdict(list)
  for r in reqs:
    per_ep[r[1]].append(r)
  rec = {
    'target': a.target, 'scenario': a.scenario, 'duration_s': round(duration, 1) if duration else None,
    'requests': len(reqs), 'successes': ok, 'failures': len(reqs) - ok, 'failure_kinds': failure_kinds(reqs),
    'checks_failed': len(bad_checks),
    'success_rps': round(ok / duration, 1) if duration else None,
    'latency_ms': latency([r[4] for r in reqs]),
    'best_window': best_window(reqs, dropped, bad_checks, a.start, a.end),
    'dropped_iterations': int(metrics.get('dropped_iterations', {}).get('values', {}).get('count', 0)),
    'vus_max': metrics.get('vus_max', {}).get('values', {}).get('max'),
    'data_received_bytes': metrics.get('data_received', {}).get('values', {}).get('count'),
    'endpoints': {ep: {'requests': len(rs), 'failures': sum(1 for r in rs if not r[5])} | latency([r[4] for r in rs])
                  for ep, rs in sorted(per_ep.items())},
    'resources': resources(a.samples),
  }
  if a.scenario == 'spike':
    rec['spike'] = spike_stats(reqs)
  with open(a.out, 'w') as f:
    json.dump(rec, f, indent=1)
  bw = rec['best_window'] or {}
  print(f'{a.target}/{a.scenario}: {rec["requests"]} requests, {rec["failures"]} failed, p95 {rec["latency_ms"]["p95"]} ms, '
        f'best window {bw.get("rps")} rps, dropped {rec["dropped_iterations"]}')
  if not reqs:
    raise SystemExit(f'{a.target}/{a.scenario}: k6 recorded no request')
  # 50 requests per second is far below any limit, so a failure there is a broken endpoint, not overload.
  if a.scenario in ('warmup', 'steady') and rec['failures']:
    print(f'::warning::{a.target} {a.scenario}: {rec["failures"]} of {rec["requests"]} requests failed at a light load: '
          f'{rec["failure_kinds"]}')


if __name__ == '__main__':
  main()
