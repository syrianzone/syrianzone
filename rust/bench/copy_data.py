"""Diff the two schemas and copy the seeded data from sz_php to sz_rust.

usage: copy_data.py OUT_DIR   (env: MYSQL_CONTAINER, MYSQL_ROOT_PASSWORD)

The Rust migrations must recreate the PHP schema (porting guide, rule 5), so the diff is also a check of the migration port.
Copying needs no driver: it runs INSERT ... SELECT inside the one MySQL server through `docker exec mysql`, with explicit
column lists of the columns both tables share. Writes schema-diff.json, schema-diff.md and copy.json.
"""
import json
import os
import subprocess
import sys

CONTAINER = os.environ.get('MYSQL_CONTAINER', 'sz-mysql')
ROOT_PW = os.environ['MYSQL_ROOT_PASSWORD']
SRC, DST = 'sz_php', 'sz_rust'
# Framework bookkeeping and per-request state: each app owns its own rows. Copying PHP-serialized cache values or
# sessions into the Rust database would be garbage there.
SKIP = {'migrations', 'cache', 'cache_locks', 'sessions', 'jobs', 'job_batches', 'failed_jobs'}


def sql(query):
  p = subprocess.run(['docker', 'exec', '-i', '-e', f'MYSQL_PWD={ROOT_PW}', CONTAINER, 'mysql', '-uroot', '-N', '-B',
                      '--default-character-set=utf8mb4'], input=query, capture_output=True, text=True)
  if p.returncode != 0:
    raise RuntimeError(p.stderr.strip())
  return [line.split('\t') for line in p.stdout.splitlines()]


def q(name):
  return '`' + name.replace('`', '``') + '`'


def generated(column):
  """A generated column cannot be written. NOTE: EXTRA says DEFAULT_GENERATED for a plain column with an expression
  default (DEFAULT CURRENT_TIMESTAMP, as in daily_scores.updated_at). That column holds data and must be copied."""
  extra = column['extra'].upper()
  return 'VIRTUAL GENERATED' in extra or 'STORED GENERATED' in extra


def schema(db):
  tables = {r[0] for r in sql(f"SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='{db}' AND TABLE_TYPE='BASE TABLE'")}
  cols = {}
  # Collation is compared too: it decides how Arabic text sorts and compares, so a different one changes responses.
  for t, c, typ, null, default, extra, collation in sql(
      "SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, IFNULL(COLUMN_DEFAULT, 'NULL'), EXTRA, IFNULL(COLLATION_NAME, '') "
      f"FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='{db}' ORDER BY TABLE_NAME, ORDINAL_POSITION"):
    cols.setdefault(t, {})[c] = {'type': typ, 'nullable': null, 'default': default, 'extra': extra, 'collation': collation}
  idx = {}
  for t, name, non_unique, columns in sql(
      "SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) "
      f"FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='{db}' GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE"):
    idx.setdefault(t, {})[name] = ('unique ' if non_unique == '0' else '') + f'({columns})'
  return tables, cols, idx


def diff(src, dst):
  (st, sc, si), (dt, dc, di) = src, dst
  out = {'only_in_php': sorted(st - dt), 'only_in_rust': sorted(dt - st), 'tables': {}}
  for t in sorted(st & dt):
    a, b = sc.get(t, {}), dc.get(t, {})
    d = {}
    if a.keys() - b.keys():
      d['columns_only_in_php'] = sorted(a.keys() - b.keys())
    if b.keys() - a.keys():
      d['columns_only_in_rust'] = sorted(b.keys() - a.keys())
    changed = {c: {'php': a[c], 'rust': b[c]} for c in a if c in b and a[c] != b[c]}
    if changed:
      d['columns_differ'] = changed
    if [c for c in a if c in b] != [c for c in b if c in a]:
      d['column_order_differs'] = True
    ia, ib = si.get(t, {}), di.get(t, {})
    if ia != ib:
      d['indexes'] = {'php': ia, 'rust': ib}
    if d:
      out['tables'][t] = d
  return out


def markdown(d, copies):
  lines = ['# Schema diff, sz_php versus sz_rust', '',
           f'Tables only in php: {len(d["only_in_php"])}. Tables only in rust: {len(d["only_in_rust"])}. '
           f'Shared tables that differ: {len(d["tables"])}.', '']
  if d['only_in_php']:
    lines += ['## Only in php', '', ', '.join(f'`{t}`' for t in d['only_in_php']), '']
  if d['only_in_rust']:
    lines += ['## Only in rust', '', ', '.join(f'`{t}`' for t in d['only_in_rust']), '']
  for t, x in d['tables'].items():
    lines += [f'## `{t}`', '']
    for k in ('columns_only_in_php', 'columns_only_in_rust'):
      if k in x:
        lines.append(f'- {k.replace("_", " ")}: ' + ', '.join(f'`{c}`' for c in x[k]))
    for c, v in x.get('columns_differ', {}).items():
      lines.append(f'- `{c}`: php `{v["php"]}`, rust `{v["rust"]}`')
    if x.get('column_order_differs'):
      lines.append('- column order differs')
    if 'indexes' in x:
      lines.append(f'- indexes: php `{x["indexes"]["php"]}`, rust `{x["indexes"]["rust"]}`')
    lines.append('')
  failed = [c for c in copies if c['status'] != 'ok']
  lines += ['# Data copy', '', f'{len(copies)} tables copied, {len(failed)} with problems.', '']
  for c in failed:
    lines.append(f'- `{c["table"]}`: {c["status"]} {c.get("error", "")} (php {c.get("php_rows")}, rust {c.get("rust_rows")})')
  return '\n'.join(lines) + '\n'


def main():
  if len(sys.argv) != 2:
    raise SystemExit(__doc__)
  out = sys.argv[1]
  src, dst = schema(SRC), schema(DST)
  if not src[0]:
    raise SystemExit(f'{SRC} has no tables: the PHP migrations did not run')
  if not dst[0]:
    raise SystemExit(f'{DST} has no tables: the Rust migrations did not run')
  d = diff(src, dst)
  copies = []
  for t in sorted((src[0] & dst[0]) - SKIP):
    shared = [c for c, v in src[1][t].items() if c in dst[1][t] and not generated(v) and not generated(dst[1][t][c])]
    cols = ', '.join(q(c) for c in shared)
    rec = {'table': t, 'columns': len(shared)}
    try:
      # NO_AUTO_VALUE_ON_ZERO keeps a row whose id is 0 at 0, as mysqldump does. Without it MySQL gives it a new id.
      sql("SET FOREIGN_KEY_CHECKS=0; SET SESSION sql_mode=CONCAT_WS(',', NULLIF(@@sql_mode, ''), 'NO_AUTO_VALUE_ON_ZERO'); "
          f'TRUNCATE {DST}.{q(t)}; INSERT INTO {DST}.{q(t)} ({cols}) SELECT {cols} FROM {SRC}.{q(t)};')
      (a,), (b,) = sql(f'SELECT COUNT(*) FROM {SRC}.{q(t)}; SELECT COUNT(*) FROM {DST}.{q(t)};')
      rec |= {'php_rows': int(a), 'rust_rows': int(b), 'status': 'ok' if a == b else 'row count differs'}
    except RuntimeError as e:
      rec |= {'status': 'failed', 'error': (str(e).splitlines() or ['mysql failed without a message'])[-1][:300]}
    copies.append(rec)
    print(f'{t}: {rec["status"]} {rec.get("php_rows", "")}')
  json.dump(d, open(os.path.join(out, 'schema-diff.json'), 'w'), indent=1)
  json.dump(copies, open(os.path.join(out, 'copy.json'), 'w'), indent=1)
  open(os.path.join(out, 'schema-diff.md'), 'w').write(markdown(d, copies))
  print(f'schema: {len(d["only_in_php"])} tables only in php, {len(d["only_in_rust"])} only in rust, '
        f'{len(d["tables"])} shared tables differ; copy: {sum(c["status"] != "ok" for c in copies)} problems')


if __name__ == '__main__':
  main()
