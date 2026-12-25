"""Collect every result of a run into results.json and summary.md.

usage: report.py RESULTS_DIR
"""
import json
import os
import sys

TARGETS = ('php', 'rust')
SCENARIOS = ('steady', 'ramp', 'soak', 'spike')


def load(path, default=None):
  try:
    with open(path, encoding='utf-8') as f:
      return json.load(f)
  except (OSError, ValueError):
    return default


def keyvals(path):
  try:
    with open(path, encoding='utf-8', errors='replace') as f:
      return dict(line.rstrip('\n').split('=', 1) for line in f if '=' in line)
  except OSError:
    return {}


def text(path):
  try:
    with open(path, encoding='utf-8', errors='replace') as f:
      return f.read().strip()
  except OSError:
    return None


def get(rec, path):
  for p in path.split('.'):
    rec = rec.get(p) if isinstance(rec, dict) else None
  return rec


def fmt(v):
  if v is None:
    return '-'
  if isinstance(v, bool):
    return 'yes' if v else 'no'
  if isinstance(v, float):
    return f'{v:,.1f}' if abs(v) >= 10 else f'{v:.2f}'
  return f'{v:,}' if isinstance(v, int) else str(v)


def ratio(a, b):
  if isinstance(a, bool) or isinstance(b, bool) or not isinstance(a, (int, float)) or not isinstance(b, (int, float)) or not a:
    return '-'
  return f'{b / a:.2f}x'


ROWS = [
  ('requests', 'requests'), ('failed requests', 'failures'), ('successful req/s (whole run)', 'success_rps'),
  ('best 10 s window, req/s', 'best_window.rps'), ('best window p50 ms', 'best_window.latency_ms.p50'),
  ('best window p95 ms', 'best_window.latency_ms.p95'), ('best window p99 ms', 'best_window.latency_ms.p99'),
  ('p50 ms', 'latency_ms.p50'), ('p90 ms', 'latency_ms.p90'), ('p95 ms', 'latency_ms.p95'), ('p99 ms', 'latency_ms.p99'),
  ('max ms', 'latency_ms.max'), ('dropped iterations', 'dropped_iterations'), ('failed checks', 'checks_failed'),
  ('app CPU peak, % of one core', 'resources.cpu_pct.peak'), ('app CPU avg', 'resources.cpu_pct.avg'),
  ('app RSS peak MiB (sum over processes)', 'resources.rss_mib.peak'), ('app RSS avg MiB', 'resources.rss_mib.avg'),
  ('app working set peak MiB (cgroup)', 'resources.working_set_mib.peak'),
  ('generator CPU peak %', 'resources.generator_cpu_pct.peak'), ('generator saturated', 'resources.generator_saturated'),
]
SPIKE_ROWS = [
  ('pre-spike p95 ms', 'spike.pre.latency_ms.p95'), ('burst requests', 'spike.burst.requests'),
  ('burst failed requests %', 'spike.burst.error_pct'), ('burst p95 ms', 'spike.burst.latency_ms.p95'),
  ('post-spike failed requests %', 'spike.post.error_pct'), ('recovery seconds', 'spike.recovery_s'),
]


def table(records, rows, ran):
  head = '| metric | ' + ' | '.join(ran) + (' | rust/php |' if len(ran) == 2 else ' |')
  lines = [head, '|---' * (len(ran) + 1 + (len(ran) == 2)) + '|']
  for label, path in rows:
    vals = [get(records.get(t), path) for t in ran]
    extra = f' | {ratio(vals[0], vals[1])}' if len(ran) == 2 else ''
    lines.append(f'| {label} | ' + ' | '.join(fmt(v) for v in vals) + extra + ' |')
  return lines


def main():
  root = sys.argv[1]
  env = keyvals(os.path.join(root, 'env.txt'))
  workload = load(os.path.join(root, 'resolved.json'), {})
  targets, records = {}, []
  for t in TARGETS:
    facts = keyvals(os.path.join(root, t, 'facts.txt'))
    skipped = text(os.path.join(root, t, 'skipped.txt'))
    targets[t] = {'status': 'skipped' if skipped else ('ran' if facts else 'not run'), 'note': skipped, **facts}
    # The warm-up is not a result, but a warm-up that failed is worth a note: every later scenario ran cold.
    for s in ('warmup',) + SCENARIOS:
      rec = load(os.path.join(root, t, s, 'scenario.json'))
      if rec:
        if s in SCENARIOS:
          records.append(rec)
      else:
        note = text(os.path.join(root, t, s, 'note.txt'))
        if note:
          targets[t].setdefault('scenario_notes', {})[s] = note
  parity = load(os.path.join(root, 'parity.json'))
  schema = load(os.path.join(root, 'rust', 'schema-diff.json'))
  copies = load(os.path.join(root, 'rust', 'copy.json'))
  result = {
    'label': env.get('run_label'), 'environment': env, 'targets': targets,
    'workload': {'endpoints': [{k: e[k] for k in ('name', 'kind', 'weight')} | {'urls': len(e['urls'])}
                               for e in workload.get('endpoints', [])], 'excluded': workload.get('excluded', [])},
    'records': records,
    'parity': {k: parity.get(k) for k in ('compared', 'mismatches', 'by_endpoint', 'asset_versions')} if parity else None,
    'schema': {'only_in_php': schema['only_in_php'], 'only_in_rust': schema['only_in_rust'],
               'shared_tables_differing': sorted(schema['tables'])} if schema else None,
    'data_copy': {'tables': len(copies), 'problems': [c for c in copies if c['status'] != 'ok']} if copies is not None else None,
  }
  with open(os.path.join(root, 'results.json'), 'w', encoding='utf-8') as f:
    json.dump(result, f, indent=1)

  md = ['# Benchmark: PHP app versus Laravel Rust port', '',
        f'Run `{env.get("run_label", "?")}` at commit `{env.get("commit", "?")[:12]}`. Raw data, logs and results.json are in '
        'the `bench-results` artifact. Method and limits: `rust/bench/README.md`.', '']
  md += ['| environment | value |', '|---|---|']
  for k in ('cpu_model', 'cores', 'kernel', 'php_version', 'rust_version', 'mysql_version', 'k6_version', 'app_cpuset',
            'mysql_cpuset', 'generator_cpuset', 'app_memory', 'mysql_memory', 'php_fpm', 'rust_db_pool', 'drivers',
            'host_header'):
    if k in env:
      md.append(f'| {k} | {env[k]} |')
  md += ['', '| target | status | cold start s | image or binary | note |', '|---|---|---|---|---|']
  for t, info in targets.items():
    size = info.get('image_bytes') or info.get('binary_bytes')
    size = f'{int(size) / 1024 / 1024:,.0f} MiB ' + ('image' if info.get('image_bytes') else 'binary') if size else '-'
    md.append(f'| {t} | {info["status"]} | {info.get("cold_start_s", "-")} | {size} | {info.get("note") or ""} |')
  ran = [t for t in TARGETS if any(r['target'] == t for r in records)]
  for s in SCENARIOS:
    recs = {r['target']: r for r in records if r['scenario'] == s}
    if not recs:
      continue
    cols = [t for t in ran if t in recs]
    md += ['', f'## {s}', '']
    md += table(recs, ROWS + (SPIKE_ROWS if s == 'spike' else []), cols)
    if s == 'steady':
      md += ['', '### steady, per endpoint (p50 / p95 / p99 ms, failures)', '',
             '| endpoint | ' + ' | '.join(cols) + ' |', '|---' * (len(cols) + 1) + '|']
      for ep in sorted({e for r in recs.values() for e in r['endpoints']}):
        cells = []
        for t in cols:
          e = recs[t]['endpoints'].get(ep)
          cells.append(f'{fmt(e["p50"])} / {fmt(e["p95"])} / {fmt(e["p99"])}, {e["failures"]}' if e else '-')
        md.append(f'| {ep} | ' + ' | '.join(cells) + ' |')
  for t, info in targets.items():
    for s, note in (info.get('scenario_notes') or {}).items():
      md.append(f'\n> {t} {s}: {note}')
  if any(get(r, 'resources.generator_saturated') for r in records):
    md += ['', '> The k6 generator reached 90 percent of its core in at least one run. Throughput there is a generator '
           'ceiling, not a server limit; read dropped iterations next to it.']
  md += ['', '## Workload', '', '| endpoint | kind | weight | URLs |', '|---|---|---|---|']
  md += [f'| {e["name"]} | {e["kind"]} | {e["weight"]} | {e["urls"]} |' for e in result['workload']['endpoints']]
  md += [f'\nExcluded: `{e["name"]}`, {e["reason"]}' for e in result['workload']['excluded']]
  parity_md = text(os.path.join(root, 'parity.md'))
  md += ['', parity_md or '## Parity\n\nNot run: it needs both targets.']
  if schema:
    md += ['', '## Schema and data copy', '',
           f'Tables only in php: {len(schema["only_in_php"])}, only in rust: {len(schema["only_in_rust"])}, shared tables '
           f'that differ: {len(schema["tables"])}. Copy problems: {len(result["data_copy"]["problems"]) if copies else "-"}. '
           'Details: `rust/schema-diff.md` in the artifact.']
  with open(os.path.join(root, 'summary.md'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(md) + '\n')
  print('\n'.join(md))


if __name__ == '__main__':
  main()
