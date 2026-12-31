// Geometry shared by the scripts that draw Syria from the site's boundary files
// (`og/export-map.mjs` for the share cards, `export-crossings-map.mjs` for the
// /crossings illustration). Both project the same way, so a point placed with
// the `projection` they store lands on either drawing.

/** The rings of a Polygon or MultiPolygon, flattened into one list. */
export function rings(geometry) {
  return geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : geometry.coordinates
}

/** Rounds a projected coordinate to a tenth of a unit, which keeps path text short. */
export function round(value) {
  return Math.round(value * 10) / 10
}

/**
 * The site's equirectangular projection: longitude scaled by the cosine of the
 * frame's middle latitude, then the frame fitted to `width`.
 *
 *   x = (lon - minLon) * kx * scale
 *   y = (maxLat - lat) * scale
 *
 * `projection` is what a reader needs to place a lat/lng on the drawing.
 */
export function equirectangular({ minLon, maxLon, minLat, maxLat }, width) {
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
  const scale = width / ((maxLon - minLon) * kx)

  return {
    height: Math.round((maxLat - minLat) * scale),
    projection: { minLon, maxLat, kx, scale },
    project: ([lon, lat]) => [round((lon - minLon) * kx * scale), round((maxLat - lat) * scale)],
  }
}

/** Douglas-Peucker simplification of a projected line, `tolerance` in projected units. */
export function simplify(points, tolerance) {
  if (points.length < 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()
    const [ax, ay] = points[first]
    const [bx, by] = points[last]
    const dx = bx - ax
    const dy = by - ay
    const length = Math.hypot(dx, dy)
    let worst = -1
    let index = -1
    for (let i = first + 1; i < last; i++) {
      // A closed ring starts and ends on the same point: measure from that point.
      const distance = length === 0
        ? Math.hypot(points[i][0] - ax, points[i][1] - ay)
        : Math.abs(dy * points[i][0] - dx * points[i][1] + bx * ay - by * ax) / length
      if (distance > worst) {
        worst = distance
        index = i
      }
    }
    if (worst > tolerance) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return points.filter((_, i) => keep[i])
}

/** Projected points as SVG path data, closed by default. */
export function pathOf(points, close = true) {
  return `M${points.map(([x, y]) => `${x} ${y}`).join('L')}${close ? 'Z' : ''}`
}

/** A number of tenths as the shortest decimal text: 5 → ".5", -12 → "-1.2", 30 → "3". */
function tenths(n) {
  const sign = n < 0 ? '-' : ''
  const whole = Math.floor(Math.abs(n) / 10)
  const fraction = Math.abs(n) % 10

  return `${sign}${whole || !fraction ? whole : ''}${fraction ? `.${fraction}` : ''}`
}

/** Numbers joined the way SVG path data allows: a minus sign separates on its own. */
function joinNumbers(numbers) {
  return numbers.reduce((text, number, i) => (i === 0 || number.startsWith('-') ? text + number : `${text} ${number}`), '')
}

/**
 * Projected points (already rounded to tenths) as compact SVG path data: an
 * absolute move, then relative lines (`l`), with no repeated command letters
 * and no leading zeros. About 40 % smaller than `pathOf` before gzip and the
 * same shape. Closed by default.
 */
export function compactPathOf(points, close = true) {
  const t = points.map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)])
  const deltas = t.slice(1).flatMap(([x, y], i) => [tenths(x - t[i][0]), tenths(y - t[i][1])])

  return `M${joinNumbers([tenths(t[0][0]), tenths(t[0][1])])}${deltas.length ? `l${joinNumbers(deltas)}` : ''}${close ? 'z' : ''}`
}

/**
 * Path data of moves and lines (M, m, L, l, H, h, V, v, Z, z) back into
 * absolute point lists, one per subpath; for tests and checks, not rendering.
 */
export function parsePath(d) {
  const tokens = d.match(/[MmLlHhVvZz]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  const paths = []
  let current = null
  let command = null
  let x = 0
  let y = 0
  let start = [0, 0]
  for (let i = 0; i < tokens.length; ) {
    const token = tokens[i]
    if (/[A-Za-z]/.test(token)) {
      command = token
      i++
      if (command === 'Z' || command === 'z') {
        ;[x, y] = start
        current = null
      }
      continue
    }
    const read = () => Number(tokens[i++])
    if (command === 'M' || command === 'm') {
      const [nx, ny] = [read(), read()]
      ;[x, y] = command === 'm' ? [x + nx, y + ny] : [nx, ny]
      start = [x, y]
      current = [[x, y]]
      paths.push(current)
      command = command === 'm' ? 'l' : 'L'
      continue
    }
    if (command === 'L') [x, y] = [read(), read()]
    else if (command === 'l') {
      const [dx, dy] = [read(), read()]
      ;[x, y] = [x + dx, y + dy]
    } else if (command === 'H') x = read()
    else if (command === 'h') x += read()
    else if (command === 'V') y = read()
    else if (command === 'v') y += read()
    else throw new Error(`unsupported path command ${command}`)
    current.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10])
  }

  return paths
}

/** True when a projected point is inside a ring (even-odd rule). */
export function insideRing([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-15) + xi) inside = !inside
  }
  return inside
}

/** Shortest distance from a point to the segment a–b. */
export function distanceToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Shortest distance from a point to any edge of any ring. */
export function distanceToRings(point, rings) {
  let best = Infinity
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) best = Math.min(best, distanceToSegment(point, ring[i], ring[(i + 1) % ring.length]))
  }
  return best
}

/** True when a point is inside a polygon given as [outer, ...holes]. */
export function insidePolygon(point, [outer, ...holes]) {
  return insideRing(point, outer) && !holes.some((hole) => insideRing(point, hole))
}
