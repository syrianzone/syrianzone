"""Helpers shared by prepare.py and parity.py: one HTTP client that never follows redirects, and the Inertia page parser."""
import html
import http.client
import json
import os
import random
import re
import urllib.error
import urllib.parse
import urllib.request

# The host of APP_URL, set by bench.sh. Every request carries it as its Host header, like k6/bench.js: in production
# mode Laravel Rust answers 400 to any other host, and production traffic arrives with the site's own host anyway.
HOST = os.environ.get('BENCH_HOST', '')


# The bench speaks to private container addresses. Both apps trust private proxies, so X-Forwarded-For sets the client
# address. The same pool as k6/bench.js (100.64.0.0/18, never a trusted range) keeps the 60 per minute throttles quiet.
def client_ip():
  n = random.randrange(16384)
  return f'100.64.{n >> 8}.{n & 255}'


def headers_for(kind, version=''):
  # Identity encoding for both targets: compression belongs to the edge (Caddy, Cloudflare), not to the app under test.
  h = {'Accept-Encoding': 'identity', 'X-Forwarded-For': client_ip(), 'User-Agent': 'sz-bench'}
  if HOST:
    h['Host'] = HOST
  if kind == 'api':
    h['Accept'] = 'application/json'
  elif kind == 'inertia':
    h.update({'Accept': 'text/html, application/xhtml+xml', 'X-Inertia': 'true', 'X-Inertia-Version': version or '',
              'X-Requested-With': 'XMLHttpRequest'})
  else:
    h['Accept'] = 'text/html'
  return h


class _NoRedirect(urllib.request.HTTPRedirectHandler):
  def redirect_request(self, *args, **kwargs):
    return None


_opener = urllib.request.build_opener(_NoRedirect)


def fetch(url, headers, timeout=30):
  """GET without following redirects. Returns (status, headers as a lowercase dict, body bytes).

  A request that gets no HTTP answer returns status 0 with the reason in the `x-bench-error` header, so the caller
  can name the URL and the cause instead of dying on a traceback."""
  req = urllib.request.Request(url, headers=headers, method='GET')
  try:
    with _opener.open(req, timeout=timeout) as res:
      return res.status, {k.lower(): v for k, v in res.headers.items()}, res.read()
  except urllib.error.HTTPError as e:
    return e.code, {k.lower(): v for k, v in e.headers.items()}, e.read()
  except (urllib.error.URLError, http.client.HTTPException, OSError) as e:
    return 0, {'x-bench-error': f'{type(e).__name__}: {e}'}, b''


def answer(status, headers):
  """How a response reads in an error message."""
  return f'answered {status}' if status else f'gave no answer ({headers.get("x-bench-error", "unknown error")})'


def inertia_page(body):
  """The page object of a full Inertia HTML document: a <script data-page> element (Inertia 2+) or a data-page attribute."""
  text = body.decode('utf-8', 'replace') if isinstance(body, bytes) else body
  m = re.search(r'<script\b[^>]*\bdata-page\b[^>]*>(.*?)</script>', text, re.S)
  if m:
    return json.loads(m.group(1))
  m = re.search(r'\bdata-page="([^"]*)"', text)
  if m:
    return json.loads(html.unescape(m.group(1)))
  return None


def inertia_version(base):
  status, headers, body = fetch(base + '/', headers_for('html'))
  if status != 200:
    raise SystemExit(f'cannot read the Inertia version: GET {base}/ {answer(status, headers)}')
  try:
    page = inertia_page(body)
  except ValueError:
    page = None
  if page is None:
    raise SystemExit(f'cannot read the Inertia version: no data-page JSON in the HTML of {base}/')
  return page.get('version') or ''


def body_json(kind, body):
  """The JSON a response carries: the body for api and inertia, the embedded page object for html."""
  if kind == 'html':
    return inertia_page(body)
  return json.loads(body)


def get_path(obj, path):
  """Dotted path lookup; None when any step is missing."""
  for part in path.split('.') if path else []:
    if isinstance(obj, dict) and part in obj:
      obj = obj[part]
    else:
      return None
  return obj


def redirect_path(base, location):
  """The path of a redirect target. The host is dropped on purpose: Laravel may build it from APP_URL, not the request."""
  u = urllib.parse.urlsplit(urllib.parse.urljoin(base + '/', location))
  return u.path + (f'?{u.query}' if u.query else '')
