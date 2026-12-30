import type { Feature, FeatureCollection } from 'geojson'
import { geometryPositions, normalizeFeatureCollection, normalizePosition } from '@/Components/map/geo'
import { densify, metersBetween, PointGrid, type LngLat } from './metric'

/**
 * What a contributor draws, and the plain functions that change it. The map and
 * the panel both work on this document; neither holds a copy of its own.
 */

export interface StudioStop {
  /** Local identity, for the list and the markers. */
  key: number
  coordinates: LngLat
  nameAr: string
  /** The published stop this one is, or null for a new stop. */
  stopId: string | null
}

export interface StudioDoc {
  line: LngLat[] | null
  stops: StudioStop[]
}

/** A published stop a contributor can put on the line. */
export interface KnownStop {
  id: string
  nameAr: string
  coordinates: LngLat
}

let lastKey = 0
export const nextKey = (): number => ++lastKey

/** The closest point of the line, how far it is, and how far along the line it lies. */
export function nearestOnLine(line: readonly LngLat[], point: LngLat): { point: LngLat; meters: number; along: number } {
  const squash = Math.cos((point[1] * Math.PI) / 180)
  let best = { point: line[0], meters: metersBetween(line[0], point), along: 0 }
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const dx = (b[0] - a[0]) * squash
    const dy = b[1] - a[1]
    const length = dx * dx + dy * dy
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((point[0] - a[0]) * squash * dx + (point[1] - a[1]) * dy) / length))
    const at: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    const meters = metersBetween(at, point)
    if (meters < best.meters) best = { point: at, meters, along: walked + metersBetween(a, at) }
    walked += metersBetween(a, b)
  }
  return best
}

const hasLine = (line: LngLat[] | null): line is LngLat[] => line !== null && line.length >= 2

/** A new line under the same stops. New stops follow it; published ones stay where they are. */
export function withLine(doc: StudioDoc, line: LngLat[] | null): StudioDoc {
  if (!hasLine(line)) return { ...doc, line }
  return {
    line,
    stops: doc.stops.map((stop) => (stop.stopId ? stop : { ...stop, coordinates: nearestOnLine(line, stop.coordinates).point })),
  }
}

/** Put a stop where it belongs in the riding order: before the first stop further along. */
export function withStop(doc: StudioDoc, stop: Omit<StudioStop, 'key'>): { doc: StudioDoc; key: number } {
  const { line } = doc
  const key = nextKey()
  if (!hasLine(line)) return { doc: { ...doc, stops: [...doc.stops, { ...stop, key }] }, key }

  const nearest = nearestOnLine(line, stop.coordinates)
  const added = { ...stop, key, coordinates: stop.stopId ? stop.coordinates : nearest.point }
  const before = doc.stops.findIndex((other) => nearestOnLine(line, other.coordinates).along > nearest.along)
  const stops = [...doc.stops]
  stops.splice(before === -1 ? stops.length : before, 0, added)
  return { doc: { ...doc, stops }, key }
}

/** Moving a published stop makes it a new one: the published one is not the contributor's to move. */
export function withStopMoved(doc: StudioDoc, key: number, to: LngLat): StudioDoc {
  const coordinates = hasLine(doc.line) ? nearestOnLine(doc.line, to).point : to
  return { ...doc, stops: doc.stops.map((stop) => (stop.key === key ? { ...stop, coordinates, stopId: null } : stop)) }
}

export function reversed(doc: StudioDoc): StudioDoc {
  return { line: doc.line ? [...doc.line].reverse() : null, stops: [...doc.stops].reverse() }
}

/** Continue a line with a newly drawn piece, from whichever end the piece starts nearer to. */
export function joinLine(line: LngLat[], piece: LngLat[]): LngLat[] {
  if (piece.length === 0) return line
  const [first, last] = [line[0], line[line.length - 1]]
  const atStart = metersBetween(piece[0], first) < metersBetween(piece[0], last)
  const end = atStart ? first : last
  // Drawing usually starts on the end point itself; do not repeat it.
  const rest = metersBetween(piece[0], end) < 1 ? piece.slice(1) : piece
  return atStart ? [...[...rest].reverse(), ...line] : [...line, ...rest]
}

/** Every line a drawn one may snap to, and the closest point of them within reach. */
export function snapTo(lines: readonly LngLat[][], point: LngLat, reach: number): LngLat | undefined {
  let best: { point: LngLat; meters: number } | undefined
  for (const line of lines) {
    if (line.length < 2) continue
    const nearest = nearestOnLine(line, point)
    if (nearest.meters <= reach && (!best || nearest.meters < best.meters)) best = nearest
  }
  return best?.point
}

const SAME_STREET_M = 40
const SAME_LINE_SHARE = 0.85

/** The published line this one mostly repeats, so a contributor can check before sending. */
export function resembles(line: LngLat[], published: ReadonlyArray<{ nameAr: string; line: LngLat[] }>): string | null {
  const points = densify(line, 60)
  let best: { name: string; share: number } | null = null
  for (const other of published) {
    if (other.line.length < 2) continue
    const grid = new PointGrid(densify(other.line, 30), SAME_STREET_M)
    const covered = points.filter((point) => {
      let found = false
      grid.near(point, SAME_STREET_M, () => { found = true })
      return found
    }).length
    const share = covered / points.length
    if (share >= SAME_LINE_SHARE && (!best || share > best.share)) best = { name: other.nameAr, share }
  }
  return best?.name ?? null
}

export function toFeatureCollection(doc: StudioDoc, colorIndex: number): FeatureCollection {
  const features: Feature[] = []
  if (doc.line) features.push({ type: 'Feature', properties: { colorIndex }, geometry: { type: 'LineString', coordinates: doc.line } })
  for (const stop of doc.stops) {
    features.push({
      type: 'Feature',
      properties: { nameAr: stop.nameAr.trim(), ...(stop.stopId ? { stopId: stop.stopId } : {}) },
      geometry: { type: 'Point', coordinates: stop.coordinates },
    })
  }
  return { type: 'FeatureCollection', features }
}

/** A stored draft or published line, opened for editing. */
export function fromGeoJson(raw: unknown): { doc: StudioDoc; colorIndex: number | null } {
  let line: LngLat[] | null = null
  let colorIndex: number | null = null
  const stops: StudioStop[] = []

  for (const { geometry, properties } of normalizeFeatureCollection(raw).features) {
    const color = properties?.colorIndex ?? properties?.color_index
    if (color !== undefined && color !== null && Number.isFinite(Number(color))) colorIndex = Number(color)

    if (geometry.type === 'LineString' || geometry.type === 'MultiLineString') {
      const positions = geometryPositions(geometry).map(normalizePosition).filter((position): position is LngLat => position !== null)
      if (positions.length > 0) line = positions
    } else if (geometry.type === 'Point') {
      const coordinates = normalizePosition(geometry.coordinates)
      if (coordinates) {
        const stopId = properties?.stopId
        stops.push({ key: nextKey(), coordinates, nameAr: String(properties?.nameAr ?? ''), stopId: typeof stopId === 'string' ? stopId : null })
      }
    }
  }
  return { doc: { line, stops }, colorIndex }
}

/**
 * The city the studio opens on: the one the link names, unless stored work was
 * just restored into its own; then the one already open; then the first.
 */
export function openingCity(cities: readonly string[], { asked, current, restored }: { asked: string | null; current: string; restored: boolean }): string {
  if (asked && !restored && cities.includes(asked)) return asked
  return cities.includes(current) ? current : (cities[0] ?? current)
}
