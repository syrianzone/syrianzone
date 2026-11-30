// Renders a card PNG plus a meta json for each NEW answer on the community
// Q&A (answers.syrian.zone, Apache Answer) so a scheduled workflow can post
// them to the @SyrianZone X account via `answers:post-card`.
//
// Zero npm dependencies: node fetch + system chromium's --screenshot.
// Chromium from snap cannot write outside $HOME, so keep --out under it.
//
// usage:
//   node scripts/answers-card/render.mjs
//   optional: --base-url, --out, --chrome, --lookback-hours, --max, --pages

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

const BASE_URL = (args['base-url'] || 'https://answers.syrian.zone').replace(/\/$/, '')
const OUT_DIR = resolve(args.out || join(HERE, 'out'))
const LOOKBACK_HOURS = parseFloat(args['lookback-hours'] || '48')
// NOTE: the cap counts already-posted answers too (the server skips dupes),
// so a backlog beyond it needs a manual dispatch with a longer lookback.
const MAX_CARDS = parseInt(args.max || '20', 10)
const PAGES = parseInt(args.pages || '2', 10)

// Levantine month names, used in Syria.
const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول']

function damascusDate(unixSeconds) {
  return new Date(new Date(unixSeconds * 1000).toLocaleString('en-US', { timeZone: 'Asia/Damascus' }))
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

async function fetchApi(path) {
  const response = await fetch(`${BASE_URL}${path}`)
  if (!response.ok) throw new Error(`api fetch failed ${response.status}: ${path}`)
  const body = await response.json()
  if (body.code !== 200) throw new Error(`api error ${body.code}: ${path}`)
  return body.data
}

async function fetchNewAnswers() {
  const cutoff = Date.now() - LOOKBACK_HOURS * 3600e3
  const found = []
  for (let page = 1; page <= PAGES; page++) {
    const { list, count } = await fetchApi(`/answer/api/v1/question/page?page=${page}&page_size=20&order=active`)
    for (const question of list || []) {
      if (!question.answer_count) continue
      // order=default ranks accepted/upvoted first, so a fresh answer on a
      // busy question can sit past page 1; walk up to 3 pages by count.
      for (let answerPage = 1; answerPage <= 3; answerPage++) {
        const answers = await fetchApi(`/answer/api/v1/answer/page?question_id=${question.id}&page=${answerPage}&page_size=20&order=default`)
        for (const answer of answers.list || []) {
          if (answer.create_time * 1000 < cutoff) continue
          // The ids become file paths and urls; trust nothing off-site.
          if (!/^\d+$/.test(answer.id) || !/^\d+$/.test(answer.question_id)) {
            console.log(`skipping answer with non-numeric ids on question ${question.id}`)
            continue
          }
          // A net-downvoted answer is the community saying no; do not amplify it.
          if ((answer.vote_count ?? 0) < 0) {
            console.log(`skipping downvoted answer ${answer.id}`)
            continue
          }
          found.push({ question, answer })
        }
        if (!answers.list?.length || answerPage * 20 >= (answers.count || 0)) break
      }
    }
    if (!list?.length || page * 20 >= count) break
  }
  // Oldest first so the timeline reads in posting order.
  found.sort((a, b) => a.answer.create_time - b.answer.create_time)
  if (found.length > MAX_CARDS) {
    console.log(`dropping ${found.length - MAX_CARDS} answers beyond --max ${MAX_CARDS}`)
    return found.slice(0, MAX_CARDS)
  }
  return found
}

// ***** caption *****

// Bidi overrides in user text can visually reorder a caption or card line
// into something the author never wrote; drop them everywhere.
function stripBidi(text) {
  return String(text).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
}

// X weighs a URL as 23 characters regardless of length, and per twitter-text
// these code point ranges weigh 1 while everything else (emoji, cjk, arabic
// presentation forms) weighs 2. Counting per code point overcounts zwj emoji
// sequences, which only errs toward shorter captions.
function weightedLength(text) {
  let length = 0
  for (const char of text.replace(/https?:\/\/\S+/g, 'x'.repeat(23))) {
    const cp = char.codePointAt(0)
    length += cp <= 0x10ff || (cp >= 0x2000 && cp <= 0x200a) || (cp >= 0x2010 && cp <= 0x201f) || (cp >= 0x2032 && cp <= 0x2037) ? 1 : 2
  }
  return length
}

// The title is user text entering an official account's tweet. Strip urls so
// nobody smuggles a link, and break @/#/$ autolinking with a zero-width space
// so a title cannot mention or tag anyone as @SyrianZone.
function tweetSafeTitle(title) {
  return stripBidi(title)
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[@#$]/g, (match) => `${match}\u200b`)
    .replace(/\s+/g, ' ')
    .trim() || 'سؤال وجواب على إجابات سوريا'
}

function caption(title, url) {
  const safe = tweetSafeTitle(title)
  let text = `${safe}\n\n${url}`
  if (weightedLength(text) <= 280) return text
  // The url must survive, so the title takes the trim. Iterate instead of
  // computing the excess once, since code points carry different weights.
  const kept = [...safe]
  do {
    kept.pop()
    text = `${kept.join('')}…\n\n${url}`
  } while (kept.length && weightedLength(text) > 280)
  return text
}

// ***** template *****

const ROOT = resolve(HERE, '..', '..')
const TOKENS = JSON.parse(readFileSync(join(ROOT, 'resources', 'og', 'tokens.json'), 'utf8'))
const FONT_WOFF2 = (relPath) => readFileSync(join(ROOT, 'public', 'fonts', relPath)).toString('base64')
const LOGO = readFileSync(join(ROOT, 'public', 'assets', 'logo-lightmode-v2.svg'), 'utf8')

// The card shows the markdown source as plain text; strip the syntax that
// reads as noise on an image. The full formatting lives behind the link.
function stripMarkdown(text) {
  return String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|`)/g, '')
}

// Answers are user-generated, unlike the admin-controlled tierlist data,
// so everything from the API must be escaped before interpolation.
function escapeHtml(text) {
  return stripBidi(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// A link in an answer is shown as its address without the scheme, `www.` or
// query string ("instagram.com/suk8n_space"), left to right, so tracking
// parameters do not fill the card. The full link is one tap away.
const URL_PATTERN = /https?:\/\/[^\s<>()]+/g

function shortLink(url) {
  try {
    const parsed = new URL(url)
    const path = parsed.pathname.replace(/\/+$/, '')
    const short = `${parsed.hostname.replace(/^www\./, '')}${path}`
    return short.length > 42 ? `${short.slice(0, 41)}…` : short
  } catch {
    return url
  }
}

function answerHtml(text) {
  const plain = stripMarkdown(text)
  let out = ''
  let last = 0
  for (const match of plain.matchAll(URL_PATTERN)) {
    out += escapeHtml(plain.slice(last, match.index))
    out += `<span class="link" dir="ltr">${escapeHtml(shortLink(match[0]))}</span>`
    last = match.index + match[0].length
  }
  return out + escapeHtml(plain.slice(last))
}

function html(question, answer) {
  const t = TOKENS.light
  // The answer's own date, not the render date: a card can go out up to a
  // lookback window after the answer was written.
  const date = damascusDate(answer.create_time)
  const dateLabel = `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
  const description = (question.description || '').trim()
  const tags = (question.tags || []).slice(0, 3).map((tag) => escapeHtml(tag.display_name || tag.slug_name || '')).filter(Boolean)
  const facts = [...tags, escapeHtml(dateLabel)].map((fact) => `<span>${fact}</span>`).join('<span class="node"></span>')
  // The upstream `html` field is deliberately unused: rendering server-made
  // markup from user content would reopen the injection door escapeHtml closes.
  // The markdown source shown as pre-wrap plain text is close enough visually.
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
  /* «المساحة السورية | إجابات سوريا», as on every link preview */
  .topbar { display: flex; align-items: center; gap: 22px; }
  .topbar svg { height: 64px; width: auto; display: block; }
  .topbar .rule { width: 2px; height: 40px; background: ${t.border}; }
  .topbar .section { font-size: 26px; font-weight: 700; color: ${t.mutedForeground}; }
  .node { width: 9px; height: 9px; border-radius: 2.5px; background: ${t.node}; display: inline-block; flex-shrink: 0; }
  .question { margin-top: 44px; }
  .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 22px; color: ${t.mutedForeground}; }
  .question h1 {
    font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif;
    font-size: 60px;
    font-weight: 800;
    line-height: 1.22;
    margin-top: 16px;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
  }
  .question .description {
    font-size: 25px;
    color: ${t.mutedForeground};
    margin-top: 16px;
    line-height: 1.6;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .answer {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    margin-top: 34px;
    padding-top: 28px;
    border-top: 1px solid ${t.border};
  }
  .label-row { display: flex; align-items: center; gap: 16px; margin-bottom: 18px; }
  .label { font-family: 'Beiruti', 'IBM Plex Sans Arabic', sans-serif; font-size: 36px; font-weight: 800; color: ${t.primary}; line-height: 1.15; }
  /* like the site's StatusBadge: a soft chip with a node-shaped dot */
  .accepted {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 20px;
    font-weight: 700;
    color: ${t.success};
    background: ${t.success}1A;
    border-radius: 999px;
    padding: 6px 18px;
  }
  .accepted .dot { width: 9px; height: 9px; border-radius: 2.5px; background: ${t.success}; }
  .text {
    font-size: 29px;
    line-height: 1.75;
    white-space: pre-wrap;
    word-break: break-word;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 11;
    overflow: hidden;
  }
  .text .link { color: ${t.primary}; unicode-bidi: isolate; }
  .byline { margin-top: auto; padding: 20px 0 0; display: flex; align-items: center; gap: 12px; font-size: 23px; color: ${t.mutedForeground}; }
  .byline-name { font-weight: 700; color: ${t.foreground}; }
  .footer {
    margin-top: 26px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 24px 0 40px;
    font-size: 25px;
    border-top: 1px solid ${t.border};
  }
  .footer .more { color: ${t.primary}; font-weight: 700; }
  .footer .site { direction: ltr; color: ${t.mutedForeground}; font-weight: 600; letter-spacing: 0.2px; }
</style></head>
<body>
  <div class="topbar">
    ${LOGO}
    <span class="rule"></span>
    <span class="section">إجابات سوريا</span>
  </div>
  <div class="question">
    <div class="facts">${facts}</div>
    <h1>${escapeHtml(question.title)}</h1>
    ${description ? `<div class="description">${escapeHtml(description)}</div>` : ''}
  </div>
  <div class="answer">
    <div class="label-row">
      <span class="label">الإجابة</span>
      ${answer.accepted === 2 ? '<span class="accepted"><span class="dot"></span>إجابة معتمدة</span>' : ''}
    </div>
    <div class="text">${answerHtml(answer.content)}</div>
    ${answer.user_info?.display_name ? `<div class="byline"><span class="node"></span><span>بقلم</span><span class="byline-name">${escapeHtml(answer.user_info.display_name)}</span></div>` : ''}
  </div>
  <div class="footer">
    <div class="more">الإجابة الكاملة عبر الرابط</div>
    <div class="site">answers.syrian.zone</div>
  </div>
</body></html>`
}

// ***** main *****

const selected = await fetchNewAnswers()
if (!selected.length) {
  console.log('no new answers')
  process.exit(0)
}

const chrome = chromeBinary()
mkdirSync(OUT_DIR, { recursive: true })

for (const { question, answer } of selected) {
  const url = `${BASE_URL}/questions/${answer.question_id}/${answer.id}`
  const page = join(OUT_DIR, `answer-${answer.id}.html`)
  const png = join(OUT_DIR, `answer-${answer.id}.png`)
  writeFileSync(page, html(question, answer))
  execFileSync(chrome, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=2', '--window-size=1080,1350',
    `--screenshot=${png}`, page,
  ], { stdio: 'pipe' })
  rmSync(page)

  writeFileSync(join(OUT_DIR, `answer-${answer.id}.json`), JSON.stringify({
    answer_id: answer.id,
    question_id: answer.question_id,
    title: question.title,
    url,
    caption: caption(question.title, url),
  }, null, 2))
  console.log(`answer ${answer.id}: ${png}`)
}
