import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';

// One script, one profile per run, like the Laravel Rust benchmark's k6/benchmark.js
// (https://laravel.com/blog/laravel-rust-benchmark): arrival-rate executors, 5 s request timeouts, 200 preallocated and
// 1,500 maximum VUs on the ramp, and no thresholds or abort rules, because overload is part of the measurement.
// Differences: the workload is our resolved endpoint mix (prepare.py), the ramp is 8 minutes instead of 20, and bodies are
// discarded after the status and content type checks so the single generator core spends its time sending requests.
//
// k6 run -e BASE_URL=http://10.0.0.2:8080 -e HOST_HEADER=bench.test -e PROFILE=steady -e ENDPOINTS=/abs/resolved.json \
//   -e SUMMARY_PATH=/abs/k6-summary.json --out csv=fileName=raw.csv,timeFormat=unix_micro bench.js
// PROFILE: warmup | steady | ramp | soak (needs RATE) | spike (SPIKE_BASE, default 50)

const BASE = __ENV.BASE_URL || '';
if (!/^https?:\/\/[^/?#@]+$/.test(BASE)) {
  throw new Error('Set BASE_URL to an http origin without a path or trailing slash');
}
// The host of APP_URL, sent as the Host header to both targets. In production mode Laravel Rust answers 400 to any
// other host, and BASE_URL is a container address. Production traffic arrives with the site's own host anyway.
const HOST = __ENV.HOST_HEADER || '';
const PROFILE = __ENV.PROFILE;
const TIMEOUT = '5s';
const MAX_VUS = 1500;
const workload = JSON.parse(open(__ENV.ENDPOINTS));
const EPS = workload.endpoints;
if (!EPS || EPS.length === 0) throw new Error('ENDPOINTS has no endpoints; run prepare.py first');

// Spike shape in seconds. process.py reads the phase tag, not these numbers.
const SPIKE = { pre: 60, rise: 1, burst: 20, fall: 1, post: 60, factor: 10 };

function constant(rate, duration) {
  return {
    executor: 'constant-arrival-rate', rate, timeUnit: '1s', duration,
    preAllocatedVUs: Math.min(MAX_VUS, Math.max(20, Math.ceil(rate / 4))), maxVUs: MAX_VUS, gracefulStop: TIMEOUT,
  };
}

function soak() {
  const rate = Math.floor(Number(__ENV.RATE));
  if (!(rate > 0)) throw new Error('soak needs RATE, 80 percent of the best ramp window');
  return constant(rate, '3m');
}

function spike() {
  const b = Math.floor(Number(__ENV.SPIKE_BASE || 50));
  const peak = b * SPIKE.factor;
  return {
    executor: 'ramping-arrival-rate', startRate: b, timeUnit: '1s',
    stages: [
      { duration: `${SPIKE.pre}s`, target: b },
      { duration: `${SPIKE.rise}s`, target: peak },
      { duration: `${SPIKE.burst}s`, target: peak },
      { duration: `${SPIKE.fall}s`, target: b },
      { duration: `${SPIKE.post}s`, target: b },
    ],
    preAllocatedVUs: Math.min(MAX_VUS, peak), maxVUs: MAX_VUS, gracefulStop: TIMEOUT,
  };
}

const profiles = {
  warmup: () => constant(25, '30s'),
  steady: () => constant(50, '2m'),
  ramp: () => ({
    executor: 'ramping-arrival-rate', startRate: 1, timeUnit: '1s',
    stages: [{ duration: '8m', target: 2000 }],
    preAllocatedVUs: 200, maxVUs: MAX_VUS, gracefulStop: TIMEOUT,
  }),
  soak,
  spike,
};
if (!profiles[PROFILE]) throw new Error(`Set PROFILE to one of ${Object.keys(profiles).join(', ')}`);

export const options = {
  scenarios: { [PROFILE]: Object.assign(profiles[PROFILE](), { exec: 'hit' }) },
  discardResponseBodies: true,
  // A VU keeps its cookies across iterations, like a returning visitor. Otherwise every web request would open a new
  // session row, which grows the sessions table without bound during the ramp.
  noCookiesReset: true,
  maxRedirects: 0,
  // Few system tags keep the per-request CSV small; the endpoint tag replaces url and name.
  systemTags: ['status', 'error_code', 'expected_response', 'method'],
  setupTimeout: '60s',
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
};

// Only a 200 is a success. A redirect, a 304 or a 429 from a throttle is a failure the summary must show.
http.setResponseCallback(http.expectedStatuses(200));

// Smooth weighted round robin: each endpoint gets its share, spread evenly instead of in blocks.
function schedule(eps) {
  const total = eps.reduce((s, e) => s + e.weight, 0);
  const current = eps.map(() => 0);
  const out = [];
  for (let i = 0; i < total; i++) {
    let best = 0;
    for (let j = 0; j < eps.length; j++) {
      current[j] += eps[j].weight;
      if (current[j] > current[best]) best = j;
    }
    current[best] -= total;
    out.push(best);
  }
  return out;
}
const SCHEDULE = schedule(EPS);

function rand(n) {
  return Math.floor(Math.random() * n);
}

// Both apps trust private proxies, so X-Forwarded-For sets the client address. A pool of 16,384 addresses in
// 100.64.0.0/18 keeps every address far below the 60 per minute throttles even at 2,000 req/s (about 7 per minute each),
// while bounding the throttle rows in the database cache table. See README.md, fairness rules.
function clientIp() {
  const n = rand(16384);
  return `100.64.${n >> 8}.${n & 255}`;
}

function headers(kind, version) {
  const h = { 'Accept-Encoding': 'identity', 'X-Forwarded-For': clientIp(), 'User-Agent': 'sz-bench' };
  if (HOST) h.Host = HOST;
  if (kind === 'api') h.Accept = 'application/json';
  else if (kind === 'inertia') {
    Object.assign(h, {
      Accept: 'text/html, application/xhtml+xml', 'X-Inertia': 'true', 'X-Inertia-Version': version,
      'X-Requested-With': 'XMLHttpRequest',
    });
  } else h.Accept = 'text/html';
  return h;
}

function unescapeHtml(s) {
  return s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function inertiaPage(html) {
  let m = /<script\b[^>]*\bdata-page\b[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (m) return JSON.parse(m[1]);
  m = /\bdata-page="([^"]*)"/.exec(html);
  return m ? JSON.parse(unescapeHtml(m[1])) : null;
}

export function setup() {
  const res = http.get(`${BASE}/`, {
    headers: headers('html', ''), responseType: 'text', timeout: '30s', redirects: 0, tags: { endpoint: 'setup', phase: 'setup' },
  });
  const page = res.status === 200 ? inertiaPage(res.body) : null;
  if (!page) {
    // A 400 from Laravel Rust means it does not serve this Host header; status 0 is a network error.
    throw new Error(`no Inertia page at ${BASE}/ (status ${res.status}${res.error ? `, ${res.error}` : ''}); cannot read the asset version`);
  }
  return { version: String(page.version ?? '') };
}

function phase() {
  if (PROFILE !== 'spike') return 'load';
  const s = (Date.now() - exec.scenario.startTime) / 1000;
  if (s < SPIKE.pre) return 'pre';
  if (s < SPIKE.pre + SPIKE.rise + SPIKE.burst) return 'burst';
  return 'post';
}

const CONTENT = { api: 'application/json', inertia: 'application/json', html: 'text/html' };

export function hit(data) {
  const i = exec.scenario.iterationInTest;
  const ep = EPS[SCHEDULE[i % SCHEDULE.length]];
  const path = ep.urls[Math.floor(i / SCHEDULE.length) % ep.urls.length];
  const tags = { endpoint: ep.name, phase: phase() };
  const res = http.get(BASE + path, { headers: headers(ep.kind, data.version), timeout: TIMEOUT, redirects: 0, tags });
  check(res, {
    'content type': (r) => (r.headers['Content-Type'] || '').toLowerCase().startsWith(CONTENT[ep.kind]),
  }, tags);
}

export function handleSummary(data) {
  const out = __ENV.SUMMARY_PATH || 'k6-summary.json';
  const m = data.metrics;
  const reqs = m.http_reqs ? m.http_reqs.values.count : 0;
  const failed = m.http_req_failed ? m.http_req_failed.values.passes : 0;
  const dropped = m.dropped_iterations ? m.dropped_iterations.values.count : 0;
  return {
    [out]: JSON.stringify(data, null, 1),
    stdout: `${PROFILE}: ${reqs} requests, ${failed} failed, ${dropped} dropped iterations\n`,
  };
}
