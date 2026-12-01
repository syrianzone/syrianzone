// Building blocks shared by every card template: theme colours, text, icons,
// the «المدار» logo and its node, badges, and the data drawings (map, transit
// network, route). Each returns an SVG fragment.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './engine.mjs'
import { escapeXml, fontAttributes, ltr, measureLine, rtl } from './text.mjs'

const read = (path) => readFileSync(join(ROOT, path))
const tokens = JSON.parse(read('resources/og/tokens.json'))
const iconSet = JSON.parse(read('resources/og/icons.json'))
const syria = JSON.parse(read('resources/og/syria.json'))

/** The colours of one colourway ("light" = نيلي or "dark" = ليل نيلي), plus the brand extras. */
export function theme(name = 'light') {
  if (!tokens[name]) throw new Error(`unknown card theme: ${name}`)
  return { name, ...tokens[name], gold: tokens.brand.gold }
}

/** `#RRGGBBAA` is split into a colour and an opacity, which every SVG renderer understands. */
export function paint(property, colour, extraOpacity = 1) {
  if (!colour || colour === 'none') return `${property}="none"`
  const alpha = colour.length === 9 ? parseInt(colour.slice(7), 16) / 255 : 1
  const opacity = alpha * extraOpacity
  return `${property}="${colour.slice(0, 7)}"${opacity < 1 ? ` ${property}-opacity="${opacity.toFixed(3)}"` : ''}`
}

/** `#RRGGBB` at the given alpha, as `#RRGGBBAA`. */
export const alpha = (colour, amount) =>
  colour.slice(0, 7) + Math.round(amount * 255).toString(16).padStart(2, '0')

/**
 * One line of text. `x` is the right edge for RTL text and the left edge for
 * LTR text, so callers always position from the side the text starts on.
 * `weight: 'display'` draws in Beiruti, the brand's heading face.
 */
export function line(content, { x, y, size, weight = 400, colour, dir = 'rtl', anchor }) {
  const wrapped = dir === 'rtl' ? rtl(content) : ltr(content)
  const textAnchor = anchor ?? (dir === 'rtl' ? 'end' : 'start')
  return `<text x="${x}" y="${y}" ${fontAttributes(weight)} font-size="${size}" text-anchor="${textAnchor}" ${paint('fill', colour)}>${escapeXml(wrapped)}</text>`
}

/** A multicolour module icon from the site's own set, drawn into a square box. */
export function icon(key, t, { x, y, size }) {
  const entry = iconSet.icons[key]
  if (!entry) throw new Error(`unknown card icon: ${key}`)
  const body = entry[t.name]
    .replaceAll('hsl(var(--primary))', t.primary)
    .replaceAll('hsl(var(--sz-node))', t.node)
    .replaceAll('currentColor', t.primary)
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${entry.viewBox}">${body}</svg>`
}

export const hasIcon = (key) => Boolean(iconSet.icons[key])

/** A small single-colour glyph (lucide), drawn into a square box. */
export function glyph(name, { x, y, size, colour }) {
  const entry = iconSet.glyphs[name]
  if (!entry) throw new Error(`unknown card glyph: ${name}`)
  const body = entry.body.replaceAll('currentColor', colour.slice(0, 7))
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${entry.viewBox}">${body}</svg>`
}

export const hasGlyph = (name) => Boolean(iconSet.glyphs[name])

// ---------------------------------------------------------------------------
// The «المدار» logo, read from the site's own component so the cards cannot
// drift from it: ink (the wordmark), orbit, bowl and the three nodes.

const LOGO_SOURCE = read('resources/js/Components/brand/Logo.tsx').toString()
const logoPart = (key) => {
  const match = LOGO_SOURCE.match(new RegExp(`${key}:\\s*"([^"]+)"`))
  if (!match) throw new Error(`Logo.tsx has no ${key} path`)
  return match[1]
}
const LOGO = { ink: logoPart('ink'), orbit: logoPart('orbit'), bowl: logoPart('bowl'), node: logoPart('node') }
const LOCKUP = { x: 0, y: 0, width: 499.9, height: 181.2 }
// The mark alone sits at x 324.8–499.9 of the lockup; this square frames it.
const MARK = { x: 318.75, y: -3, width: 187.2, height: 187.2 }

/** Logo colours for a colourway, or the light-on-photo variant. */
export function logoColours(t, { onPhoto = false } = {}) {
  if (onPhoto) {
    const dark = theme('dark')
    return { ink: '#FFFFFF', orbit: dark.orbit, bowl: dark.bowl, node: dark.node }
  }
  return { ink: t.foreground, orbit: t.orbit, bowl: t.bowl, node: t.node }
}

/**
 * The lockup (wordmark and mark) or the mark alone, placed by its top-right
 * corner, which is where right-to-left reading starts. Returns its width too.
 */
export function logo(colours, { right, top, height, variant = 'lockup' }) {
  const box = variant === 'mark' ? MARK : LOCKUP
  const scale = height / box.height
  const width = box.width * scale
  const x = right - width
  const parts = variant === 'mark' ? ['orbit', 'bowl', 'node'] : ['ink', 'orbit', 'bowl', 'node']
  const svg =
    `<g transform="translate(${(x - box.x * scale).toFixed(2)} ${(top - box.y * scale).toFixed(2)}) scale(${scale.toFixed(5)})">` +
    parts.map((part) => `<path d="${LOGO[part]}" ${paint('fill', colours[part])}/>`).join('') +
    '</g>'
  return { svg, width }
}

// ---------------------------------------------------------------------------
// The node: the saffron rounded square of the mark (corner ratio 0.284). The
// site uses it as its bullet, breadcrumb separator and badge dot.

export function node(colour, { cx, cy, size }) {
  const r = size * 0.284
  return `<rect x="${(cx - size / 2).toFixed(1)}" y="${(cy - size / 2).toFixed(1)}" width="${size}" height="${size}" rx="${r.toFixed(1)}" ${paint('fill', colour)}/>`
}

/** Fill, border, dot and text colour for each badge tone (the PHP side names the tones). */
function badgeColours(t, tone) {
  switch (tone) {
    case 'primary':
      return { fill: alpha(t.primary, t.name === 'dark' ? 0.18 : 0.1), border: 'none', dot: t.primary, text: t.primary }
    case 'destructive':
      return { fill: alpha(t.destructive, t.name === 'dark' ? 0.18 : 0.1), border: 'none', dot: t.destructive, text: t.destructive }
    case 'outline':
      return { fill: 'none', border: alpha(t.foreground, 0.22), dot: t.node, text: t.foreground }
    case 'glass': // over a photograph
      return { fill: '#00000066', border: '#FFFFFF33', dot: theme('dark').node, text: '#FFFFFF' }
    default: // soft
      return { fill: alpha(t.foreground, t.name === 'dark' ? 0.09 : 0.06), border: 'none', dot: t.mutedForeground, text: t.foreground }
  }
}

/**
 * A status badge like the site's StatusBadge: a rounded chip with a small
 * node-shaped dot before its label. Returns its size and a `draw(right, top)`.
 */
export function badge(t, { label, tone = 'soft', size = 24 }) {
  const height = Math.round(size * 1.9)
  const padding = Math.round(size * 0.72)
  const dot = Math.round(size * 0.42)
  const gap = Math.round(size * 0.42)
  const textWidth = measureLine(label, size, 700)
  const width = Math.ceil(padding * 2 + dot + gap + textWidth)
  const colours = badgeColours(t, tone)

  const draw = (right, top) => {
    const left = right - width
    const box = `<rect x="${left}" y="${top}" width="${width}" height="${height}" rx="${height / 2}" ${paint('fill', colours.fill)}${colours.border === 'none' ? '' : ` ${paint('stroke', colours.border)} stroke-width="2"`}/>`
    const dotSvg = node(colours.dot, { cx: right - padding - dot / 2, cy: top + height / 2, size: dot })
    const text = line(label, { x: right - padding - dot - gap, y: top + height / 2 + size * 0.36, size, weight: 700, colour: colours.text })
    return box + dotSvg + text
  }
  return { width, height, draw }
}

/** A call to action: the site's primary button with a trailing arrow. */
export function button(t, { label, size = 30 }) {
  const height = Math.round(size * 2)
  const padding = Math.round(size * 0.9)
  const mark = Math.round(size * 1.0)
  const gap = Math.round(size * 0.4)
  const width = Math.ceil(padding * 2 + mark + gap + measureLine(label, size, 700))
  const draw = (right, top) => {
    const left = right - width
    return (
      `<rect x="${left}" y="${top}" width="${width}" height="${height}" rx="${Math.round(height * 0.3)}" ${paint('fill', t.primary)}/>` +
      line(label, { x: right - padding, y: top + height / 2 + size * 0.36, size, weight: 700, colour: t.primaryForeground }) +
      glyph('ArrowLeft', { x: left + padding, y: top + (height - mark) / 2, size: mark, colour: t.primaryForeground })
    )
  }
  return { width, height, draw }
}

/**
 * A row of short facts separated by nodes, like the site's breadcrumbs:
 * «الوعد رقم 7 ▪ الرواتب والأجور». Drawn from `right` towards the left.
 * Returns its width and the fragment.
 */
export function facts(items, { right, baseline, size, colour, nodeColour, weight = 400, gap }) {
  const space = gap ?? Math.round(size * 0.62)
  const dot = Math.round(size * 0.34)
  let cursor = right
  let svg = ''
  items.forEach((text, i) => {
    if (i > 0) {
      svg += node(nodeColour, { cx: cursor - space - dot / 2, cy: baseline - size * 0.34, size: dot })
      cursor -= space * 2 + dot
    }
    svg += line(text, { x: cursor, y: baseline, size, weight, colour })
    cursor -= measureLine(text, size, weight)
  })
  return { svg, width: right - cursor }
}

/** The width `facts()` would take, without drawing. */
export function factsWidth(items, { size, weight = 400, gap }) {
  const space = gap ?? Math.round(size * 0.62)
  const dot = Math.round(size * 0.34)
  return items.reduce((sum, text, i) => sum + measureLine(text, size, weight) + (i > 0 ? space * 2 + dot : 0), 0)
}

// ---------------------------------------------------------------------------
// The orbit: the mark's broken ring and its three nodes, drawn around a piece
// of artwork (a module icon, a portrait). Same geometry as `Rings` on the site:
// three arcs with gaps at twelve, three and six o'clock, a node in each gap.

export function orbit(t, { cx, cy, r, stroke = 3, nodeSize = 22, ringColour, nodeColour }) {
  const colour = ringColour ?? alpha(t.orbit, t.name === 'dark' ? 0.5 : 0.4)
  const gap = (nodeSize * 1.1) / r // radians left open around each node
  const at = (angle) => [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
  const arc = (from, to) => {
    const [x1, y1] = at(from)
    const [x2, y2] = at(to)
    const large = to - from > Math.PI ? 1 : 0
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`
  }
  const top = -Math.PI / 2
  const right = 0
  const bottom = Math.PI / 2
  const path = [arc(top + gap, right - gap), arc(right + gap, bottom - gap), arc(bottom + gap, top + 2 * Math.PI - gap)].join(' ')
  const nodes = [at(top), at(right), at(bottom)].map(([x, y]) => node(nodeColour ?? t.node, { cx: x, cy: y, size: nodeSize })).join('')
  return `<path d="${path}" fill="none" ${paint('stroke', colour)} stroke-width="${stroke}" stroke-linecap="round"/>` + nodes
}

// ---------------------------------------------------------------------------
// Data drawings.

/** Projects latitude/longitude onto the map's own units (see export-map.mjs). */
function mapPoint([lat, lon]) {
  const { minLon, maxLat, kx, scale } = syria.projection
  return [(lon - minLon) * kx * scale, (maxLat - lat) * scale]
}

export const mapAspect = syria.width / syria.height

/**
 * Syria with its governorates: one of them filled in the brand colour and/or a
 * point marked with a node. Drawn to fit a box, keeping the country's shape.
 */
export function map(t, { x, y, width, height, highlight, point }) {
  const scale = Math.min(width / syria.width, height / syria.height)
  const ox = x + (width - syria.width * scale) / 2
  const oy = y + (height - syria.height * scale) / 2
  const land = alpha(t.mutedForeground, t.name === 'dark' ? 0.22 : 0.15)
  let svg = `<g transform="translate(${ox.toFixed(1)} ${oy.toFixed(1)}) scale(${scale.toFixed(4)})" stroke-linejoin="round">`
  for (const [id, d] of Object.entries(syria.governorates)) {
    if (id === highlight) continue
    svg += `<path d="${d}" ${paint('fill', land)} ${paint('stroke', t.background)} stroke-width="${(2.5 / scale).toFixed(2)}"/>`
  }
  // Drawn last so its outline is not covered by a neighbour's.
  if (highlight && syria.governorates[highlight]) {
    svg += `<path d="${syria.governorates[highlight]}" ${paint('fill', t.primary)} ${paint('stroke', t.background)} stroke-width="${(2.5 / scale).toFixed(2)}"/>`
  }
  svg += '</g>'

  const marker = (cx, cy) =>
    `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="32" ${paint('fill', t.node, 0.2)}/>` +
    `<rect x="${(cx - 14).toFixed(1)}" y="${(cy - 14).toFixed(1)}" width="28" height="28" rx="8" ${paint('fill', t.node)} ${paint('stroke', t.background)} stroke-width="4"/>`
  if (point) {
    const [px, py] = mapPoint(point)
    svg += marker(ox + px * scale, oy + py * scale)
  } else if (highlight && syria.centres[highlight] && syria.centres[highlight][2] * scale < 40) {
    const [px, py] = syria.centres[highlight]
    svg += marker(ox + px * scale, oy + py * scale)
  }
  return svg
}

/** The bounding box of a set of [lat, lon] lines, and a projector into a box. */
function fitLines(lines, { x, y, width, height }) {
  let minLat = Infinity
  let maxLat = -Infinity
  let minLon = Infinity
  let maxLon = -Infinity
  for (const points of lines) {
    for (const [lat, lon] of points) {
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
      minLon = Math.min(minLon, lon)
      maxLon = Math.max(maxLon, lon)
    }
  }
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
  const spanX = Math.max((maxLon - minLon) * kx, 1e-6)
  const spanY = Math.max(maxLat - minLat, 1e-6)
  const scale = Math.min(width / spanX, height / spanY)
  const ox = x + (width - spanX * scale) / 2
  const oy = y + (height - spanY * scale) / 2
  return ([lat, lon]) => [ox + (lon - minLon) * kx * scale, oy + (maxLat - lat) * scale]
}

const polyline = (points, project) =>
  points.map((p, i) => {
    const [px, py] = project(p)
    return `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`
  }).join('')

/**
 * A transit network or a single route, drawn from its real geometry.
 *
 *   lines   [{ colour, points: [[lat, lon], ...] }] every line of the city
 *   focus   index of the line to draw on top, with its stops; the rest fade
 *   stops   [[lat, lon], ...] the focused line's stops, in order
 *   clip    id of a clipPath: the other lines run on past the frame
 */
export function network(t, { x, y, width, height, lines, focus, stops = [], clip }) {
  const all = lines.map((l) => l.points).concat(stops.length ? [stops] : [])
  // Frame the focused line when there is one, so a short route is not lost in the city.
  const framed = focus === undefined ? all : [lines[focus].points, ...(stops.length ? [stops] : [])]
  const project = fitLines(framed, { x, y, width, height })
  let svg = `<g fill="none" stroke-linecap="round" stroke-linejoin="round"${clip ? ` clip-path="url(#${clip})"` : ''}>`
  lines.forEach((l, i) => {
    if (i === focus) return
    svg += focus === undefined
      ? `<path d="${polyline(l.points, project)}" stroke="${l.colour}" stroke-width="6"/>`
      : `<path d="${polyline(l.points, project)}" ${paint('stroke', alpha(t.foreground, 0.12))} stroke-width="5"/>`
  })
  if (focus !== undefined) {
    const l = lines[focus]
    svg += `<path d="${polyline(l.points, project)}" ${paint('stroke', t.background)} stroke-width="20"/>`
    svg += `<path d="${polyline(l.points, project)}" stroke="${l.colour}" stroke-width="11"/>`
  }
  svg += '</g>'
  if (focus !== undefined && stops.length) {
    const colour = lines[focus].colour
    stops.forEach((p, i) => {
      const [cx, cy] = project(p)
      const end = i === 0 || i === stops.length - 1
      svg += end
        ? node(colour, { cx, cy, size: 26 }) + node(t.background, { cx, cy, size: 10 })
        : `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="6.5" ${paint('fill', t.background)} stroke="${colour}" stroke-width="4"/>`
    })
  }
  return svg
}
