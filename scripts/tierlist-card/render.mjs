// Renders the weekly/monthly top-3 and bottom-3 tierlist cards as PNGs plus
// caption files, one per group, from the public leaderboard API. The images
// are meant for the @SyrianZone X account after a human approves them.
//
// Zero npm dependencies: node fetch + system chromium's --screenshot.
// Chromium from snap cannot write outside $HOME, so keep --out under it.
//
// usage:
//   node scripts/tierlist-card/render.mjs --period weekly
//   node scripts/tierlist-card/render.mjs --period monthly --groups ministers
//   optional: --handles map.json (name -> handle overrides while the API
//   still lacks x_handle), --base-url, --out, --chrome

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

// ***** arguments *****

const args = {}
for (let i = 2; i < process.argv.length; i += 2) {
  args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
}

const PERIOD = args.period === 'monthly' ? 'monthly' : 'weekly'
const BASE_URL = (args['base-url'] || 'https://syrian.zone').replace(/\/$/, '')
const OUT_DIR = resolve(args.out || join(HERE, 'out'))
const GROUPS = (args.groups || 'ministers,governors,security').split(',')
const HANDLE_OVERRIDES = args.handles ? JSON.parse(readFileSync(args.handles, 'utf8')) : {}

const GROUP_LABELS = { ministers: 'الحكومة', governors: 'المحافظون', security: 'مسؤولو الأمن' }

// Levantine month names, used in Syria.
const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول']

function damascusNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Damascus' }))
}

function periodLabel() {
  if (PERIOD === 'weekly') return 'لهذا الأسبوع'
  return `لشهر ${MONTHS[damascusNow().getMonth()]}`
}

function chromeBinary() {
  const candidates = [args.chrome, process.env.CHROME_BIN, 'chromium-browser', 'chromium', 'google-chrome']
  for (const name of candidates.filter(Boolean)) {
    try {
      execFileSync('which', [name], { stdio: 'pipe' })
      return name
    } catch { /* keep looking */ }
  }
  throw new Error('no chromium found; pass --chrome or set CHROME_BIN')
}

// ***** data *****

async function fetchLeaderboard() {
  const response = await fetch(`${BASE_URL}/api/polls/best-ministers/leaderboard`)
  if (!response.ok) throw new Error(`leaderboard fetch failed: ${response.status}`)
  return response.json()
}

async function fetchDataUrl(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'syrianzone-card-renderer' } })
  if (!response.ok) throw new Error(`image fetch failed ${response.status}: ${url}`)
  const type = response.headers.get('content-type') || 'image/jpeg'
  const bytes = Buffer.from(await response.arrayBuffer())
  return `data:${type};base64,${bytes.toString('base64')}`
}

function pick(rows) {
  if (rows.length < 6) throw new Error(`group has only ${rows.length} candidates`)
  return { top: rows.slice(0, 3), bottom: rows.slice(-3).reverse() }
}

function handleOf(row) {
  return row.xHandle || HANDLE_OVERRIDES[row.name] || null
}

// ***** caption *****

// X weighs a URL as 23 characters regardless of length.
function weightedLength(text) {
  return [...text.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length
}

function captionLine(row, index, withTitle, withHandle) {
  const handle = handleOf(row)
  const parts = [
    row.name,
    withTitle ? row.title : null,
    withHandle && handle ? `(@${handle})` : null,
  ].filter(Boolean)
  return `${index + 1}. ${parts.join(' ')}`
}

function caption(top, bottom) {
  const label = periodLabel()
  // The vote call and link live in the image footer, not the tweet text.
  const compose = (withTitle, withHandle) => [
    `الأعلى تقييماً ${label}`,
    ...top.map((row, index) => captionLine(row, index, withTitle, withHandle)),
    '',
    `الأقل تقييماً ${label}`,
    // Names only for the bottom three: tagging someone on a bad ranking is not our style.
    ...bottom.map((row, index) => captionLine(row, index, withTitle, false)),
  ].join('\n')

  // The posts go out unattended, so the caption must fit a standard account.
  // Titles go first (the image shows them), handles only as a last resort.
  for (const [withTitle, withHandle] of [[true, true], [false, true], [false, false]]) {
    const text = compose(withTitle, withHandle)
    if (weightedLength(text) <= 280) return text
  }
  return compose(false, false)
}

// ***** template *****

const ROOT = resolve(HERE, '..', '..')
const TOKENS = JSON.parse(readFileSync(join(ROOT, 'resources', 'og', 'tokens.json'), 'utf8'))
const FONT_WOFF2 = (relPath) => readFileSync(join(ROOT, 'public', 'fonts', relPath)).toString('base64')
const LOGO = readFileSync(join(ROOT, 'public', 'assets', 'logo-darkmode-v2.svg'), 'utf8')

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// The tier a board vote lands in starts at these points (App\Services\VotingService
// TIER_MINIMUMS); a candidate's average therefore reads as a tier. The colours
// are the board's own, read from the tier vocabulary so they cannot drift.
const TIER_FLOORS = [['S', 50], ['A', 40], ['B', 30], ['C', 20], ['D', 10], ['F', 0]]
const TIER_SOURCE = readFileSync(join(ROOT, 'resources', 'js', 'Domain', 'polls', 'tiers.ts'), 'utf8')
const TIER_COLOURS = Object.fromEntries(
  [...TIER_SOURCE.matchAll(/\b([SABCDF]):\s*\{[^}]*?color:\s*'(#[0-9a-fA-F]{6})'/g)].map((m) => [m[1], m[2]]),
)
for (const [tier] of TIER_FLOORS) {
  if (!TIER_COLOURS[tier]) throw new Error(`no colour for tier ${tier} in resources/js/Domain/polls/tiers.ts`)
}
const tierOf = (avg) => TIER_FLOORS.find(([, floor]) => Number(avg) >= floor)[0]

// One decimal, always: "40.0" beside "49.9", never "40".
const formatAvg = (avg) => Number(avg).toFixed(1)

// "3218 صوتاً", "5 أصوات", "100 صوت": the noun agrees with the number.
function votesLabel(n) {
  const count = Number(n) || 0
  const tail = count % 100
  const noun = count === 1 ? 'صوت واحد' : count === 2 ? 'صوتان' : tail >= 3 && tail <= 10 ? 'أصوات' : tail >= 11 ? 'صوتاً' : 'صوت'
  return count <= 2 ? noun : `${count} ${noun}`
}

function personRow(row, index) {
  const handle = handleOf(row)
  const tier = tierOf(row.avg)
  return `
  <div class="person">
    <div class="rank">${index + 1}</div>
    <img class="photo" src="${row.photo}" alt="">
    <div class="who">
      <div class="name">${escapeHtml(row.name)}</div>
      <div class="title">${escapeHtml(row.title ?? '')}</div>
      ${handle ? `<div class="handle">@${escapeHtml(handle)}</div>` : ''}
    </div>
    <div class="score">
      <div class="avg">${escapeHtml(formatAvg(row.avg))}</div>
      <div class="votes" dir="rtl">${escapeHtml(votesLabel(row.votes))}</div>
    </div>
    <div class="tier" style="background:${TIER_COLOURS[tier]}">${tier}</div>
  </div>`
}

function html(groupKey, top, bottom) {
  const t = TOKENS.dark
  const date = damascusNow()
  const dateLabel = `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
  const groupLabel = GROUP_LABELS[groupKey] || groupKey
  return `<!doctype html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
  @font-face {
    font-family: 'Beiruti';
    font-weight: 700 800;
    font-style: normal;
    src: url(data:font/woff2;base64,${FONT_WOFF2('beiruti/Beiruti-VariableFont_wght.woff2')}) format('woff2');
  }
  @font-face {
    font-family: 'IBM Plex Sans Arabic';
    font-weight: 400 500;
    font-style: normal;
    src: url(data:font/woff2;base64,${FONT_WOFF2('ibm-plex-sans-arabic/ibm-plex-sans-arabic-regular.woff2')}) format('woff2');
  }
  @font-face {
    font-family: 'IBM Plex Sans Arabic';
    font-weight: 600 700;
    font-style: normal;
    src: url(data:font/woff2;base64,${FONT_WOFF2('ibm-plex-sans-arabic/ibm-plex-sans-arabic-bold.woff2')}) format('woff2');
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 1080px;
    height: 1350px;
    overflow: hidden;
    font-family: 'IBM Plex Sans Arabic', sans-serif;
    line-height: 1.35;
    color: ${t.foreground};
    background: ${t.background};
    display: flex;
    flex-direction: column;
    padding: 56px 64px 0;
  }
  /* «المساحة السورية | تقييم الحكومة», as on every link preview */
  .topbar { display: flex; align-items: center; gap: 22px; }
  .topbar svg { height: 64px; width: auto; display: block; }
  .topbar .rule { width: 2px; height: 40px; background: ${t.border}; }
  .topbar .section { font-size: 26px; font-weight: 700; color: ${t.mutedForeground}; }
  .hero { margin-top: 44px; }
  .facts { display: flex; align-items: center; gap: 14px; font-size: 24px; color: ${t.mutedForeground}; }
  .facts .lead { color: ${t.node}; font-weight: 700; }
  .node { width: 10px; height: 10px; border-radius: 3px; background: ${t.node}; display: inline-block; }
  .hero h1 {
    font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif;
    font-size: 76px;
    font-weight: 800;
    line-height: 1.1;
    margin-top: 14px;
  }
  .sections { flex: 1; display: flex; flex-direction: column; justify-content: space-evenly; min-height: 0; }
  .section-head { display: flex; align-items: center; gap: 14px; padding-bottom: 6px; }
  .section h2 { font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif; font-size: 36px; font-weight: 800; line-height: 1.2; }
  .section-head .node { width: 14px; height: 14px; border-radius: 4px; }
  .top .section-head .node { background: ${t.node}; }
  .bottom .section-head .node { background: ${t.destructive}; }
  .person { display: flex; align-items: center; gap: 22px; padding: 16px 0; border-top: 1px solid ${t.border}; }
  .rank {
    font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif;
    font-size: 40px;
    font-weight: 800;
    width: 30px;
    text-align: center;
    line-height: 1;
    color: ${t.mutedForeground};
  }
  /* the brand node's shape (corner ratio 0.284) */
  .photo { width: 92px; height: 92px; border-radius: 26px; object-fit: cover; flex-shrink: 0; background: ${t.muted}; }
  .who { flex: 1; min-width: 0; }
  .name { font-size: 31px; font-weight: 700; line-height: 1.25; }
  .title { font-size: 22px; color: ${t.mutedForeground}; margin-top: 4px; line-height: 1.35; }
  .handle { font-size: 20px; color: ${t.primary}; direction: ltr; text-align: right; margin-top: 3px; }
  .score { text-align: left; flex-shrink: 0; }
  .score .avg {
    font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif;
    font-size: 44px;
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    direction: ltr;
  }
  .score .votes { font-size: 19px; color: ${t.mutedForeground}; margin-top: 6px; }
  .tier {
    width: 64px;
    height: 64px;
    border-radius: 18px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif;
    font-size: 38px;
    font-weight: 800;
    color: #ffffff;
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.12);
  }
  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 24px 0 40px;
    border-top: 1px solid ${t.border};
    font-size: 25px;
  }
  .footer .vote { color: ${t.node}; font-weight: 700; }
  .footer .site { direction: ltr; color: ${t.mutedForeground}; font-weight: 600; letter-spacing: 0.2px; }
</style></head>
<body>
  <div class="topbar">
    ${LOGO}
    <span class="rule"></span>
    <span class="section">تقييم الحكومة</span>
  </div>
  <div class="hero">
    <div class="facts">
      <span class="lead">${escapeHtml(groupLabel)}</span>
      <span class="node"></span>
      <span>${escapeHtml(periodLabel())}</span>
      <span class="node"></span>
      <span>${escapeHtml(dateLabel)}</span>
    </div>
    <h1>الأعلى والأقل تقييماً</h1>
  </div>
  <div class="sections">
    <div class="section top">
      <div class="section-head"><span class="node"></span><h2>الأعلى تقييماً</h2></div>
      ${top.map((row, index) => personRow(row, index)).join('')}
    </div>
    <div class="section bottom">
      <div class="section-head"><span class="node"></span><h2>الأقل تقييماً</h2></div>
      ${bottom.map((row, index) => personRow(row, index)).join('')}
    </div>
  </div>
  <div class="footer">
    <span class="vote">صوّت وضع تقييمك</span>
    <span class="site">syrian.zone/tierlist</span>
  </div>
</body></html>`
}

// ***** main *****

const leaderboard = await fetchLeaderboard()
const chrome = chromeBinary()
mkdirSync(OUT_DIR, { recursive: true })

for (const groupKey of GROUPS) {
  const rows = leaderboard[groupKey]
  if (!rows) throw new Error(`unknown group ${groupKey}`)
  const { top, bottom } = pick(rows)

  for (const row of [...top, ...bottom]) {
    row.photo = await fetchDataUrl(row.imageUrl)
  }

  const page = join(OUT_DIR, `${groupKey}-${PERIOD}.html`)
  const png = join(OUT_DIR, `${groupKey}-${PERIOD}.png`)
  writeFileSync(page, html(groupKey, top, bottom))
  execFileSync(chrome, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=2', '--window-size=1080,1350',
    `--screenshot=${png}`, page,
  ], { stdio: 'pipe' })
  rmSync(page)

  writeFileSync(join(OUT_DIR, `${groupKey}-${PERIOD}.txt`), caption(top, bottom))
  console.log(`${groupKey}: ${png}`)
}
