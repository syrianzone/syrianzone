"""Resolve endpoints.json against a running target into concrete URLs.

usage: prepare.py endpoints.json BASE_URL resolved.json

Parameters come from list endpoints of the seeded data, never from hard-coded ids. Every candidate URL is fetched once and
kept only when it answers 200 with a non-empty `expect` path, so the load test never measures 404s by accident. A same-origin
redirect (a place id without its slug) is followed once and the final path is kept. Both targets later get the same URLs.
"""
import json
import sys
import urllib.parse

from benchlib import answer, body_json, fetch, get_path, headers_for, inertia_version, redirect_path

MAX_URLS = 20
MIN_ENDPOINTS = 8


def pick(obj, path):
  """`data[].id` style picker: `[]` walks every element of a list."""
  values = [obj]
  for part in path.split('.'):
    nxt = []
    for v in values:
      many = part.endswith('[]')
      key = part[:-2] if many else part
      v = v.get(key) if isinstance(v, dict) else None
      if v is None:
        continue
      nxt.extend(v if many and isinstance(v, list) else [v])
    values = nxt
  return values


def transform(value, how):
  if how == 'first_word':
    # The first word of three or more letters: a term the seeded rows are known to contain.
    words = [w for w in str(value).split() if len(w) >= 3]
    return words[0] if words else None
  return value


def param_values(base, spec):
  status, headers, body = fetch(base + spec['from'], headers_for('api'))
  if status != 200:
    return [], f'{spec["from"]} {answer(status, headers)}'
  try:
    doc = json.loads(body)
  except ValueError:
    return [], f'{spec["from"]} did not answer JSON'
  values = []
  for v in pick(doc, spec['pick']):
    v = transform(v, spec.get('transform'))
    if v not in (None, '') and v not in values:
      values.append(v)
  return values, None if values else f'{spec["from"]} gave no values for {spec["pick"]}'


def fill(path, name, value):
  if path == '{' + name + '}':
    # A whole path from the API (a place `url`), possibly absolute and possibly with an Arabic slug.
    return urllib.parse.quote(urllib.parse.urlsplit(str(value)).path, safe='/%-._~')
  quote = urllib.parse.quote_plus if '?' in path.split('{' + name + '}')[0] else urllib.parse.quote
  return path.replace('{' + name + '}', quote(str(value), safe=''))


def check(base, kind, path, expect, version):
  status, headers, body = fetch(base + path, headers_for(kind, version))
  if status in (301, 302, 307, 308) and headers.get('location'):
    path = redirect_path(base, headers['location'])
    status, headers, body = fetch(base + path, headers_for(kind, version))
  if status != 200:
    return path, answer(status, headers)
  try:
    doc = body_json(kind, body)
  except ValueError:
    return path, 'body is not JSON'
  if doc is None:
    return path, 'no Inertia page in the HTML'
  if not get_path(doc, expect):
    return path, f'`{expect}` is empty'
  return path, None


def resolve(base, ep, version):
  params = ep.get('params') or {}
  if len(params) > 1:
    raise SystemExit(f'{ep["name"]}: one parameter per endpoint is supported')
  if params:
    (name, spec), = params.items()
    values, why = param_values(base, spec)
    if why:
      return [], why
    candidates = [fill(ep['path'], name, v) for v in values]
  else:
    candidates = [ep['path']]
  urls, reasons = [], []
  for c in candidates:
    path, why = check(base, ep['kind'], c, ep['expect'], version)
    if why:
      reasons.append(f'{c} {why}')
    elif path not in urls:
      urls.append(path)
    if len(urls) >= MAX_URLS:
      break
  return urls, None if urls else '; '.join(reasons[:3])


def main():
  if len(sys.argv) != 4:
    raise SystemExit(__doc__)
  spec_path, base, out = sys.argv[1], sys.argv[2].rstrip('/'), sys.argv[3]
  with open(spec_path, encoding='utf-8') as f:
    spec = json.load(f)
  version = inertia_version(base)
  resolved, excluded = [], []
  for ep in spec['endpoints']:
    urls, why = resolve(base, ep, version)
    if why:
      excluded.append({'name': ep['name'], 'reason': why})
      print(f'::warning::endpoint {ep["name"]} is out of the mix: {why}')
      continue
    resolved.append({k: ep[k] for k in ('name', 'kind', 'weight', 'why')} | {'urls': urls})
    print(f'ok {ep["name"]}: {len(urls)} url(s), first {urls[0]}')
  with open(out, 'w', encoding='utf-8') as f:
    json.dump({'resolved_against': base, 'inertia_version': version, 'endpoints': resolved, 'excluded': excluded},
              f, indent=1, ensure_ascii=False)
  if len(resolved) < MIN_ENDPOINTS:
    raise SystemExit(f'only {len(resolved)} endpoints resolved (need {MIN_ENDPOINTS}): the seeded data is missing rows, see the warnings above')


if __name__ == '__main__':
  main()
