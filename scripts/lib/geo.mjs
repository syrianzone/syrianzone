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
