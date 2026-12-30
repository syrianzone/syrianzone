/** Flat-earth metres, exact enough inside one governorate. */

export type LngLat = [number, number]

const METERS_PER_DEGREE = 111_195

export function metersBetween(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * METERS_PER_DEGREE * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  const y = (b[1] - a[1]) * METERS_PER_DEGREE
  return Math.hypot(x, y)
}

/** Compass-free heading of a→b in radians: 0 is east, counter-clockwise. */
export function headingBetween(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  return Math.atan2(b[1] - a[1], x)
}

/** The line with extra points added so that no two neighbours are further apart than `step`. */
export function densify(line: readonly LngLat[], step: number): LngLat[] {
  if (line.length === 0) return []
  const out: LngLat[] = [line[0]]
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const pieces = Math.max(1, Math.ceil(metersBetween(a, b) / step))
    for (let k = 1; k <= pieces; k++) {
      const t = k / pieces
      out.push(k === pieces ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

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

/** Points bucketed by square cells, for "what lies within `cell` metres of here". */
export class PointGrid {
  private readonly cells = new Map<string, number[]>()
  private readonly lngStep: number
  private readonly latStep: number

  constructor(private readonly points: readonly LngLat[], private readonly cell: number) {
    const latitude = points[0]?.[1] ?? 0
    this.latStep = cell / METERS_PER_DEGREE
    this.lngStep = cell / (METERS_PER_DEGREE * Math.cos((latitude * Math.PI) / 180))
    points.forEach((point, index) => {
      const key = this.key(Math.floor(point[0] / this.lngStep), Math.floor(point[1] / this.latStep))
      const bucket = this.cells.get(key)
      if (bucket) bucket.push(index)
      else this.cells.set(key, [index])
    })
  }

  private key(x: number, y: number): string {
    return `${x}:${y}`
  }

  /** Every point within `radius` metres, with its distance. */
  near(point: LngLat, radius: number, visit: (index: number, meters: number) => void): void {
    const reach = Math.ceil(radius / this.cell)
    const cx = Math.floor(point[0] / this.lngStep)
    const cy = Math.floor(point[1] / this.latStep)
    for (let x = cx - reach; x <= cx + reach; x++) {
      for (let y = cy - reach; y <= cy + reach; y++) {
        for (const index of this.cells.get(this.key(x, y)) ?? []) {
          const meters = metersBetween(point, this.points[index])
          if (meters <= radius) visit(index, meters)
        }
      }
    }
  }
}
