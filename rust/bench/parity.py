"""Compare the two targets response by response on the resolved workload.

usage: parity.py resolved.json PHP_BASE RUST_BASE parity.json parity.md

For every URL: status, content type, a few wire headers, and the JSON body by deep equality, key order included (the port
promises the same key order). For the html endpoint the embedded Inertia page object is compared. Each target's own base URL
is replaced by {BASE} before comparing, so absolute links do not count as differences.
"""
import json
import sys

from benchlib import body_json, fetch, headers_for, inertia_version

# Keys whose values legitimately differ between two fetches. Matched by key name at any depth. Keep this list short:
# every entry hides a class of real bugs.
VOLATILE = {
  'generated_at': 'leaderboard payloads stamp the time they were computed and cache it for 60 s',
  'csrf_token': 'a per-session token',
  '_token': 'a per-session token',
  'nonce': 'the CSP nonce is random per request',
}
# Keys ignored at the top level of an Inertia page object only, never deeper: site settings carry a `version` of their own.
PAGE_VOLATILE = {
  'version': 'the asset version: both read the same Vite manifest, but PHP hashes it with xxh128 and Laravel Rust '
             'with FNV-1a, and a client only ever compares it with the same server',
}
HEADERS = ['content-type', 'cache-control', 'x-ratelimit-limit', 'vary', 'x-inertia']
# Lists of directives: the order is free, and Symfony sorts Cache-Control while Rust keeps the order it was written in.
SET_HEADERS = {'cache-control', 'vary'}
MAX_DIFFS = 20


def normalize(v, base):
  if isinstance(v, str):
    return v.replace(base, '{BASE}')
  if isinstance(v, list):
    return [normalize(x, base) for x in v]
  if isinstance(v, dict):
    return {k: ('<volatile>' if k in VOLATILE else normalize(x, base)) for k, x in v.items()}
  return v


def header(headers, name):
  value = (headers.get(name) or '').replace(' ', '').lower()
  return ','.join(sorted(value.split(','))) if name in SET_HEADERS else value


def diff(a, b, path, out):
  if len(out) >= MAX_DIFFS:
    return
  if isinstance(a, dict) and isinstance(b, dict):
    for k in a.keys() - b.keys():
      out.append(f'{path}.{k}: only in php')
    for k in b.keys() - a.keys():
      out.append(f'{path}.{k}: only in rust')
    shared = [k for k in a if k in b]
    if shared != [k for k in b if k in a]:
      out.append(f'{path}: key order differs')
    for k in shared:
      diff(a[k], b[k], f'{path}.{k}', out)
  elif isinstance(a, list) and isinstance(b, list):
    if len(a) != len(b):
      out.append(f'{path}: length {len(a)} vs {len(b)}')
    for i, (x, y) in enumerate(zip(a, b)):
      diff(x, y, f'{path}[{i}]', out)
  elif type(a) is not type(b) or a != b:
    out.append(f'{path}: {json.dumps(a, ensure_ascii=False)[:80]} vs {json.dumps(b, ensure_ascii=False)[:80]}')


def compare(ep, url, php, rust):
  res = {}
  for name, (base, version) in (('php', php), ('rust', rust)):
    status, headers, body = fetch(base + url, headers_for(ep['kind'], version))
    try:
      doc = normalize(body_json(ep['kind'], body), base) if status == 200 else None
    except ValueError:
      doc = '<not json>'
    if ep['kind'] != 'api' and isinstance(doc, dict):
      doc = {k: ('<volatile>' if k in PAGE_VOLATILE else v) for k, v in doc.items()}
    res[name] = (status, headers, doc)
  (ps, ph, pd), (rs, rh, rd) = res['php'], res['rust']
  diffs = []
  if ps != rs:
    diffs.append(f'status: {ps or ph.get("x-bench-error")} vs {rs or rh.get("x-bench-error")}')
  for h in HEADERS:
    a, b = header(ph, h), header(rh, h)
    if a != b:
      diffs.append(f'header {h}: {a or "-"} vs {b or "-"}')
  diff(pd, rd, '$', diffs)
  return {'endpoint': ep['name'], 'url': url, 'status': [ps, rs], 'diffs': diffs}


def main():
  if len(sys.argv) != 6:
    raise SystemExit(__doc__)
  with open(sys.argv[1], encoding='utf-8') as f:
    resolved = json.load(f)
  php = (sys.argv[2].rstrip('/'), inertia_version(sys.argv[2].rstrip('/')))
  rust = (sys.argv[3].rstrip('/'), inertia_version(sys.argv[3].rstrip('/')))
  results = [compare(ep, url, php, rust) for ep in resolved['endpoints'] for url in ep['urls']]
  bad = [r for r in results if r['diffs']]
  report = {'compared': len(results), 'mismatches': len(bad), 'volatile_keys': VOLATILE,
            'page_volatile_keys': PAGE_VOLATILE, 'asset_versions': {'php': php[1], 'rust': rust[1]}, 'headers': HEADERS,
            'by_endpoint': {ep['name']: sum(1 for r in bad if r['endpoint'] == ep['name']) for ep in resolved['endpoints']},
            'results': results}
  with open(sys.argv[4], 'w', encoding='utf-8') as f:
    json.dump(report, f, indent=1, ensure_ascii=False)

  lines = ['## Parity', '', f'{len(results)} responses compared, **{len(bad)} mismatched**. '
           'Keys ignored at any depth: ' + ', '.join(f'`{k}`' for k in VOLATILE) + '. Ignored at the top of an Inertia '
           'page only: ' + ', '.join(f'`{k}`' for k in PAGE_VOLATILE) + f' (php `{php[1]}`, rust `{rust[1]}`). '
           'Reasons are in parity.json.', '']
  if bad:
    lines += ['| endpoint | mismatched URLs | first differences |', '|---|---|---|']
    for ep in resolved['endpoints']:
      mine = [r for r in bad if r['endpoint'] == ep['name']]
      if mine:
        first = '<br>'.join(d.replace('|', '\\|') for d in mine[0]['diffs'][:5])
        lines.append(f'| {ep["name"]} | {len(mine)} of {len(ep["urls"])} | `{mine[0]["url"]}`<br>{first} |')
  with open(sys.argv[5], 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')
  print('\n'.join(lines))


if __name__ == '__main__':
  main()
