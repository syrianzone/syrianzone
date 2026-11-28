// The card templates, drawn in the «المدار» identity the site uses: the paper
// ground, the Beiruti display title, IBM Plex for everything else, the saffron
// node as the only ornament, and hairline rules. One layout carries every family:
//
//   brand    the site itself (home, last-resort fallback)
//   split    text on the right, the record's own data on the left: a portrait,
//            the map of Syria, a transit network or route, or a module icon
//            for a page that has nothing of its own to show
//   photo    a photograph with a name over a scrim (places, species, cities)
//
// A card is described by a plain model so the same description can come from a
// JSON file at build time or from PHP at runtime. Everything reads right to left.

import { HEIGHT, WIDTH } from './engine.mjs'
import {
  alpha, badge, button, facts, factsWidth, glyph, hasGlyph, icon, line, logo,
  logoColours, map, mapAspect, network, node, orbit, paint, theme,
} from './draw.mjs'
import { clean, fitText, measureLine } from './text.mjs'

const PAD = 72
const RIGHT = WIDTH - PAD
const HEADER_TOP = 56
const LOGO_HEIGHT = 62
const FOOTER_RULE = HEIGHT - 98
const FOOTER_BASELINE = HEIGHT - 47
const BODY_TOP = HEADER_TOP + LOGO_HEIGHT + 30
const BODY_BOTTOM = FOOTER_RULE - 30
const ART_GAP = 64

const svgOpen = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`

// Texts of the card being drawn that had to be cut short. The build reads this
// to refuse card copy that does not fit.
let cut = []
const noteCut = (fit, what) => {
  if (fit.truncated) cut.push(what)
  return fit
}

/** Draws a card and reports which of its texts did not fit and were cut. */
export function inspectCard(model) {
  cut = []
  const svg = drawCard(model)
  return { svg, truncated: [...cut] }
}

/** Draws a card model to a complete SVG document. */
export function drawCard(model) {
  const t = theme(model.theme ?? 'light')
  switch (model.kind) {
    case 'brand':
      return brandCard(model, t)
    case 'photo':
      // Without its photograph a record is drawn like any other.
      return model.photo ? photoCard(model, t) : splitCard(model, t)
    case 'split':
      return splitCard(model, t)
    default:
      throw new Error(`unknown card kind: ${model.kind}`)
  }
}

/** The page colour, flat: a texture or gradient makes the PNG several times larger. */
const ground = (t) => `<rect width="${WIDTH}" height="${HEIGHT}" ${paint('fill', t.background)}/>`

/**
 * The logo in the top-right corner. A record adds the section it belongs to
 * after a hairline, the way a co-branded header reads: «المساحة السورية | عداد الوعود».
 */
function header(t, { section, onPhoto = false } = {}) {
  const mark = logo(logoColours(t, { onPhoto }), { right: RIGHT, top: HEADER_TOP, height: LOGO_HEIGHT })
  let svg = mark.svg
  if (section) {
    const ruleX = RIGHT - mark.width - 26
    const rule = onPhoto ? '#FFFFFF59' : alpha(t.foreground, 0.16)
    svg += `<rect x="${ruleX - 1}" y="${HEADER_TOP + 8}" width="2" height="${LOGO_HEIGHT - 16}" ${paint('fill', rule)}/>`
    const label = fitText(clean(section), { maxWidth: ruleX - 26 - PAD - 200, maxLines: 1, maxSize: 27, minSize: 22, weight: 700 })
    svg += line(label.lines[0], {
      x: ruleX - 26,
      y: HEADER_TOP + LOGO_HEIGHT / 2 + 10,
      size: label.size,
      weight: 700,
      colour: onPhoto ? '#FFFFFFE6' : t.mutedForeground,
    })
  }
  return svg
}

/** A hairline, the address on the left and, on the right, one fact about the record. */
function footer(t, { url, meta }) {
  let svg = `<rect x="${PAD}" y="${FOOTER_RULE}" width="${RIGHT - PAD}" height="2" ${paint('fill', t.border)}/>`
  if (url) svg += line(url, { x: PAD, y: FOOTER_BASELINE, size: 25, colour: t.mutedForeground, dir: 'ltr' })
  if (!meta?.value) return svg

  let right = RIGHT
  if (meta.glyph && hasGlyph(meta.glyph)) {
    svg += glyph(meta.glyph, { x: right - 28, y: FOOTER_BASELINE - 24, size: 28, colour: t.node })
    right -= 40
  }
  if (meta.label) {
    const label = clean(meta.label)
    svg += line(label, { x: right, y: FOOTER_BASELINE, size: 25, colour: t.mutedForeground })
    right -= measureLine(label, 25) + 12
  }
  return svg + line(clean(meta.value), { x: right, y: FOOTER_BASELINE, size: 27, weight: 700, colour: t.foreground })
}

// ---------------------------------------------------------------------------
// The artwork on the left of a split card. Each kind declares the width it
// needs, so the text column takes the rest.

const PORTRAIT = 236
const ART_WIDTH = { icon: 320, emblem: 320, portrait: PORTRAIT, figure: 300, map: 380, network: 360, route: 360 }

/** The image a card shows as its portrait: an explicit one, or the person's. */
function portraitOf(m) {
  if (m.art?.type === 'portrait') return m.art.image ?? null
  if (m.art) return null
  return m.person?.image ?? null
}

/** Which artwork a model gets, after falling back from anything it cannot draw. */
function resolveArt(m) {
  const image = portraitOf(m)
  if (image) return { type: 'portrait', image }
  if (!m.art || m.art.type === 'portrait') return null
  // A line drawing needs its geometry; without it the section's icon stands in.
  if ((m.art.type === 'network' || m.art.type === 'route') && !m.art.lines?.length) return { type: 'icon', icon: m.art.icon ?? 'transit' }
  if (m.art.type === 'map' && !m.art.highlight && !m.art.point) return null
  return m.art
}

function artwork(t, art, { centreY }) {
  const width = ART_WIDTH[art.type]
  const x = PAD
  const centreX = x + width / 2

  if (art.type === 'icon') {
    const size = 168
    return orbit(t, { cx: centreX, cy: centreY, r: 138 }) + icon(art.icon, t, { x: centreX - size / 2, y: centreY - size / 2, size })
  }

  if (art.type === 'emblem') {
    // The mark is itself the orbit, so it stands alone.
    const size = 250
    return logo(logoColours(t), { right: centreX + size / 2, top: centreY - size / 2, height: size, variant: 'mark' }).svg
  }

  if (art.type === 'portrait') {
    // The brand node's shape (corner ratio 0.284) frames the face.
    const size = PORTRAIT
    const top = centreY - size / 2
    const rx = Math.round(size * 0.284)
    return (
      `<defs><clipPath id="portrait"><rect x="${x}" y="${top}" width="${size}" height="${size}" rx="${rx}"/></clipPath></defs>` +
      `<rect x="${x}" y="${top}" width="${size}" height="${size}" rx="${rx}" ${paint('fill', t.muted)}/>` +
      `<image x="${x}" y="${top}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#portrait)" href="${art.image}"/>` +
      `<rect x="${x + 1}" y="${top + 1}" width="${size - 2}" height="${size - 2}" rx="${rx - 1}" fill="none" ${paint('stroke', alpha(t.foreground, 0.1))} stroke-width="2"/>`
    )
  }

  if (art.type === 'figure') {
    const value = fitText(String(art.value), { maxWidth: width - 20, maxLines: 1, maxSize: 168, minSize: 72, weight: 'display' })
    const label = fitText(art.label ?? '', { maxWidth: width - 20, maxLines: 1, maxSize: 34, minSize: 24 })
    return (
      line(value.lines[0], { x: centreX, y: centreY + value.size * 0.22, size: value.size, weight: 'display', colour: t.primary, anchor: 'middle' }) +
      (label.lines[0] ? line(label.lines[0], { x: centreX, y: centreY + value.size * 0.22 + 58, size: label.size, colour: t.mutedForeground, anchor: 'middle' }) : '')
    )
  }

  if (art.type === 'map') {
    const height = Math.min(BODY_BOTTOM - BODY_TOP + 20, width / mapAspect)
    return map(t, { x, y: centreY - height / 2, width, height, highlight: art.highlight, point: art.point })
  }

  if (art.type === 'network' || art.type === 'route') {
    const size = width
    const top = centreY - size / 2
    const inset = 34
    return (
      `<defs><clipPath id="panel"><rect x="${x}" y="${top}" width="${size}" height="${size}" rx="40"/></clipPath></defs>` +
      `<rect x="${x}" y="${top}" width="${size}" height="${size}" rx="40" ${paint('fill', t.card)}/>` +
      network(t, { x: x + inset, y: top + inset, width: size - inset * 2, height: size - inset * 2, lines: art.lines, focus: art.focus, stops: art.stops, clip: 'panel' }) +
      `<rect x="${x + 1}" y="${top + 1}" width="${size - 2}" height="${size - 2}" rx="39" fill="none" ${paint('stroke', t.border)} stroke-width="2"/>`
    )
  }

  throw new Error(`unknown artwork type: ${art.type}`)
}

// ---------------------------------------------------------------------------

/** Stacks a column of text lines; returns its height and a draw function. */
function textBlock(fit, { right, leading, colour, weight }) {
  const advance = fit.size * leading
  // Beiruti's Arabic sits high in its box; its cap-to-baseline is shorter than Plex's.
  const ascent = weight === 'display' ? 0.78 : 0.86
  return {
    height: fit.size * (weight === 'display' ? 1.0 : 1.1) + (fit.lines.length - 1) * advance,
    draw: (top) => fit.lines.map((text, i) => line(text, { x: right, y: top + fit.size * ascent + i * advance, size: fit.size, weight, colour })).join(''),
  }
}

/**
 * The line above a record's title: a status badge (pills with a tone) and
 * then plain facts separated by nodes (pills without one).
 */
function trail(t, pills, { right, maxWidth }) {
  const badges = pills.filter((p) => p.tone).map((p) => badge(t, { label: clean(p.label), tone: p.tone, size: 24 }))
  let items = pills.filter((p) => !p.tone).map((p) => clean(p.label)).filter(Boolean)
  const height = badges.length ? badges[0].height : 34
  const badgesWidth = badges.reduce((sum, b) => sum + b.width + 14, 0)
  const size = 26
  // Facts that do not fit are dropped from the end rather than squeezed.
  while (items.length && badgesWidth + (badges.length ? 10 : 0) + factsWidth(items, { size }) > maxWidth) items = items.slice(0, -1)

  return {
    height,
    draw: (top) => {
      let cursor = right
      let svg = ''
      for (const b of badges) {
        svg += b.draw(cursor, top)
        cursor -= b.width + 14
      }
      if (items.length) {
        if (badges.length) cursor -= 10
        svg += facts(items, { right: cursor, baseline: top + height / 2 + size * 0.36, size, colour: t.mutedForeground, nodeColour: t.node }).svg
      }
      return svg
    },
  }
}

/** A person under the title: name, then role, with no avatar when the portrait is the artwork. */
function byline(t, who, { right, maxWidth }) {
  const name = fitText(clean(who.name), { maxWidth, maxLines: 1, maxSize: 32, minSize: 26, weight: 700 })
  const role = who.role ? fitText(clean(who.role), { maxWidth, maxLines: 1, maxSize: 26, minSize: 22 }) : null
  return {
    height: role ? 82 : 40,
    draw: (top) =>
      line(name.lines[0], { x: right, y: top + 32, size: name.size, weight: 700, colour: t.foreground }) +
      (role ? line(role.lines[0], { x: right, y: top + 74, size: role.size, colour: t.mutedForeground }) : ''),
  }
}

function splitCard(m, t) {
  const art = resolveArt(m)
  const columnRight = RIGHT
  const columnWidth = RIGHT - PAD - (art ? ART_WIDTH[art.type] + ART_GAP : 0)
  // A record (anything with facts, a person or its own data drawing) gets a
  // sentence-sized title; a page gets its name large.
  const isRecord = Boolean(m.pills?.length || m.person || (art && art.type !== 'icon' && art.type !== 'emblem'))
  const bodyHeight = BODY_BOTTOM - BODY_TOP

  // Everything except the title has a fixed height, so measure those first and
  // then give the title the largest size that still lets the stack fit.
  const fixed = []
  if (m.pills?.length) {
    fixed.push({ slot: 'trail', gap: 26, ...trail(t, m.pills, { right: columnRight, maxWidth: columnWidth }) })
  }
  if (m.subtitle) {
    const fit = noteCut(fitText(m.subtitle, { maxWidth: columnWidth, maxLines: 2, maxSize: isRecord ? 30 : 34, minSize: isRecord ? 26 : 28, singleLineMin: isRecord ? 26 : 30 }), 'subtitle')
    fixed.push({ slot: 'subtitle', gap: 30, ...textBlock(fit, { right: columnRight, leading: 1.5, colour: t.mutedForeground, weight: 400 }) })
  }
  if (m.person) {
    fixed.push({ slot: 'person', gap: 30, ...byline(t, m.person, { right: columnRight, maxWidth: columnWidth }) })
  }
  if (m.cta) {
    const b = button(t, { label: clean(m.cta) })
    fixed.push({ slot: 'cta', height: b.height, gap: 0, draw: (top) => b.draw(columnRight, top) })
  }

  const titleGap = m.subtitle ? 22 : 34
  const fixedHeight = fixed.reduce((sum, block) => sum + block.height + block.gap, 0)
  const maxSize = m.titleSize ?? (isRecord ? 80 : 120)
  const minSize = isRecord ? 50 : 64
  const maxLines = m.titleLines ?? (isRecord ? 3 : 2)
  // A page name reads best on one line; a record title is a sentence, so it
  // wraps rather than shrink far.
  const singleLineMin = Math.round(maxSize * (isRecord ? 0.78 : 0.7))

  const attempt = (size, lines) => {
    const fit = fitText(m.title, { maxWidth: columnWidth, maxLines: lines, maxSize: size, minSize: size, weight: 'display' })
    const block = textBlock(fit, { right: columnRight, leading: 1.22, colour: t.foreground, weight: 'display' })
    return { fit, block, ok: !fit.truncated && block.height + titleGap + fixedHeight <= bodyHeight }
  }
  let chosen = null
  for (let size = maxSize; size >= singleLineMin && !chosen; size -= 2) {
    const tried = attempt(size, 1)
    if (tried.ok) chosen = tried
  }
  for (let size = maxSize; size >= minSize && !chosen; size -= 2) {
    const tried = attempt(size, maxLines)
    if (tried.ok) chosen = tried
  }
  chosen ??= attempt(minSize, maxLines)
  noteCut(chosen.fit, 'title')
  const title = chosen.block

  // Reading order, top to bottom: the trail, the title, then whatever supports it.
  const lead = fixed.filter((block) => block.slot === 'trail')
  const rest = fixed.filter((block) => block.slot !== 'trail')
  const stack = [...lead, { ...title, gap: titleGap }, ...rest]
  stack[stack.length - 1].gap = 0

  const total = stack.reduce((sum, block) => sum + block.height + block.gap, 0)
  const centreY = (BODY_TOP + BODY_BOTTOM) / 2
  let top = Math.max(BODY_TOP, Math.round(centreY - total / 2))
  let body = ''
  for (const block of stack) {
    body += block.draw(top)
    top += block.height + block.gap
  }

  return (
    svgOpen +
    ground(t) +
    header(t, { section: m.kicker?.label }) +
    (art ? artwork(t, art, { centreY }) : '') +
    body +
    footer(t, { url: m.url, meta: m.meta }) +
    '</svg>'
  )
}

/** The site itself: the lockup large, one sentence, the address. Mirrors the brand kit's default card. */
function brandCard(m, t) {
  const lockupHeight = 200
  const centre = WIDTH / 2
  const mark = logo(logoColours(t), { right: 0, top: 0, height: lockupHeight })
  const lockup = logo(logoColours(t), { right: centre + mark.width / 2, top: 150, height: lockupHeight })
  const tagline = noteCut(fitText(m.subtitle ?? 'منصة سورية مفتوحة المصدر', { maxWidth: WIDTH - PAD * 4, maxLines: 1, maxSize: 40, minSize: 30 }), 'subtitle')
  const taglineY = 150 + lockupHeight + 76
  return (
    svgOpen +
    ground(t) +
    `<rect x="32" y="32" width="${WIDTH - 64}" height="${HEIGHT - 64}" rx="28" fill="none" ${paint('stroke', t.border)} stroke-width="2"/>` +
    lockup.svg +
    line(tagline.lines[0], { x: centre, y: taglineY, size: tagline.size, colour: t.mutedForeground, anchor: 'middle' }) +
    line(m.url ?? 'syrian.zone', { x: centre, y: HEIGHT - 72, size: 26, weight: 700, colour: t.primary, dir: 'ltr', anchor: 'middle' }) +
    '</svg>'
  )
}

function photoCard(m, t) {
  const title = noteCut(fitText(m.title, { maxWidth: RIGHT - PAD - 80, maxLines: 2, maxSize: 104, minSize: 60, weight: 'display', singleLineMin: 72 }), 'title')
  const leading = title.size * 1.18
  const titleHeight = title.size * 1.0 + (title.lines.length - 1) * leading
  const factItems = (m.pills ?? []).map((p) => clean(p.label)).filter(Boolean)
  const rowBaseline = HEIGHT - 52
  const titleTop = rowBaseline - 34 - 26 - titleHeight
  const ink = '#0E1129'

  return (
    svgOpen +
    `<rect width="${WIDTH}" height="${HEIGHT}" ${paint('fill', theme('dark').background)}/>` +
    `<image width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="xMidYMid slice" href="${m.photo}"/>` +
    // Darkens the top for the logo and the bottom for the name, and leaves the
    // middle of the photograph almost untouched.
    `<defs><linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${ink}" stop-opacity="0.62"/><stop offset="0.26" stop-color="${ink}" stop-opacity="0.06"/>` +
    `<stop offset="0.5" stop-color="${ink}" stop-opacity="0.2"/><stop offset="1" stop-color="${ink}" stop-opacity="0.92"/></linearGradient></defs>` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#scrim)"/>` +
    header(t, { section: m.kicker?.label, onPhoto: true }) +
    title.lines.map((text, i) => line(text, { x: RIGHT, y: titleTop + title.size * 0.78 + i * leading, size: title.size, weight: 'display', colour: '#FFFFFF' })).join('') +
    (factItems.length ? facts(factItems, { right: RIGHT, baseline: rowBaseline, size: 27, colour: '#FFFFFFE6', nodeColour: theme('dark').node }).svg : '') +
    (m.url ? line(m.url, { x: PAD, y: rowBaseline, size: 25, colour: '#FFFFFFB3', dir: 'ltr' }) : '') +
    '</svg>'
  )
}

