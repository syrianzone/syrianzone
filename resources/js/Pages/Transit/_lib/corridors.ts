import type { Feature, FeatureCollection, LineString } from 'geojson'
import type { RouteProperties } from '../_types'
import { densify, headingBetween, PointGrid, type LngLat } from './metric'
import type { PlannerRoute } from './planner'

/**
 * Lines that share a street, laid side by side instead of on top of each other.
 *
 * Each line is cut into runs that keep the same company, and every run carries
 * a `lane`: how many line-widths to shift it from the street's centre. The map
 * turns the lane into a `line-offset`.
 */

const SAMPLE_M = 40
/** Two lines this close and this parallel are on one street, in metres. */
const SHARED_M = 22
const PARALLEL = Math.cos((30 * Math.PI) / 180)
/** A shorter run is drawn with its neighbour: a lane change every few metres is noise. */
const MIN_RUN = 8
/** Lanes either side of the centre. A busier street is squeezed into them. */
export const MAX_LANE = 2.5

export type LaneProperties = RouteProperties & { lane: number }

interface Path {
  route: RouteProperties
  points: LngLat[]
  start: number
}

/** Smooth a value that flickers: runs shorter than MIN_RUN take the value before them. */
function settle(values: number[]): number[] {
  const out = [...values]
  let start = 0
  for (let i = 1; i <= out.length; i++) {
    if (i < out.length && out[i] === out[start]) continue
    if (i - start < MIN_RUN && start > 0) out.fill(out[start - 1], start, i)
    start = i
  }
  // The first run has nothing before it, so it takes what follows.
  const first = out.findIndex((value) => value !== out[0])
  if (first > 0 && first < MIN_RUN) out.fill(out[first], 0, first)
  return out
}

export function layLanes(routes: readonly PlannerRoute[]): FeatureCollection<LineString, LaneProperties> {
  const paths: Path[] = []
  const points: LngLat[] = []
  const headings: number[] = []
  const owner: number[] = []

  for (const { geometry, properties } of routes) {
    const parts =
      geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []
    for (const part of parts) {
      const samples = densify(part as LngLat[], SAMPLE_M)
      if (samples.length < 2) continue
      const start = points.length
      samples.forEach((point, i) => {
        points.push(point)
        headings.push(headingBetween(samples[Math.max(0, i - 1)], samples[Math.min(samples.length - 1, i + 1)]))
        owner.push(paths.length)
      })
      paths.push({ route: properties, points: samples, start })
    }
  }

  const grid = new PointGrid(points, SHARED_M * 2)
  const features: Array<Feature<LineString, LaneProperties>> = []

  paths.forEach((path, self) => {
    const lanes = path.points.map((point, i) => {
      const heading = headings[path.start + i]
      const company = new Set([self])
      grid.near(point, SHARED_M, (index) => {
        if (Math.abs(Math.cos(headings[index] - heading)) >= PARALLEL) company.add(owner[index])
      })
      if (company.size === 1) return 0
      const order = [...company].sort((a, b) => a - b)
      const middle = (order.length - 1) / 2
      const lane = (order.indexOf(self) - middle) * Math.min(1, MAX_LANE / middle)
      // MapLibre offsets to the right of the way a line is drawn. Two lines
      // drawn in opposite directions must still agree on which side is which.
      const eastward = Math.cos(heading) > 1e-6 || (Math.abs(Math.cos(heading)) <= 1e-6 && Math.sin(heading) > 0)
      return Math.round((eastward ? lane : -lane) * 2) / 2 || 0
    })

    const settled = settle(lanes)
    let start = 0
    for (let i = 1; i <= settled.length; i++) {
      if (i < settled.length && settled[i] === settled[start]) continue
      // Runs share their joint, so the line has no gap where its lane changes.
      const coordinates = path.points.slice(start, Math.min(i + 1, path.points.length))
      if (coordinates.length > 1) {
        features.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates },
          properties: { ...path.route, lane: settled[start] },
        })
      }
      start = i
    }
  })

  return { type: 'FeatureCollection', features }
}
