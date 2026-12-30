import type { Geometry } from 'geojson'
import type { RouteProperties, StopPlace } from '../_types'
import { densify, metersBetween, PointGrid, type LngLat } from './metric'

/**
 * Trip planning over the published lines, in the browser.
 *
 * A servees stops where it is hailed, and about a third of the lines have no
 * recorded stops, so a rider may board and leave anywhere along a line's path.
 * There is no timetable: the cost below only ranks options against each other
 * and must never be shown as a duration.
 *
 * The search runs in rounds, one per ride. Within a round each line is swept
 * once in each direction it may be ridden, so a plan costs a few passes over
 * the network rather than a graph search.
 */

/** Furthest a rider is sent on foot to reach a line, or from it, in metres. */
export const MAX_ACCESS_M = 1000
/** Furthest between two lines of one transfer, in metres. */
export const MAX_TRANSFER_M = 200
export const MAX_RIDES = 3

const SAMPLE_M = 60
// Cost units are metres ridden. Walking is about four times slower than a
// servees in town, and each boarding is worth a wait.
const WALK_WEIGHT = 4
const BOARD_COST = 1200
const TRANSFER_COST = 800
/** Riding an unmarked line against the way it was drawn is a guess. */
const REVERSE_COST = 1500
const DIRECT_WALK_M = 1200
const MAX_OPTIONS = 4
/**
 * Fares recorded before the redenomination (100 old pounds = 1 new) are still
 * among the published ones, in the same column. No servees costs this much in
 * new pounds, so a fare above it is in old ones and must not be added to others.
 */
const OLD_POUND_FARE = 1000
/** An option this much worse than the best one is noise. */
const WORST_RATIO = 1.8

export interface PlannerRoute {
  geometry: Geometry
  properties: RouteProperties
}

export interface WalkLeg {
  kind: 'walk'
  from: LngLat
  to: LngLat
  meters: number
}

export interface RideLeg {
  kind: 'ride'
  route: RouteProperties
  path: LngLat[]
  meters: number
  /** The named places nearest to where the rider boards and leaves, when any is close. */
  boardPlace: StopPlace | null
  alightPlace: StopPlace | null
  /** Ridden against the drawn direction of a line whose name states none. */
  checkDirection: boolean
}

export type TripLeg = WalkLeg | RideLeg

export interface Trip {
  /** The lines in order: what makes two options the same trip. */
  id: string
  legs: TripLeg[]
  rides: number
  walkMeters: number
  /** Sum of the fares; null when a line has none, or when old and new pounds are mixed. */
  fare: number | null
  checkDirection: boolean
  cost: number
}

export type LineDirection = 'one-way' | 'both'

/** «ذهاب» or «إياب» alone in the name marks one direction of a line. */
export function lineDirection(nameAr: string): LineDirection {
  const outbound = /ذهاب/.test(nameAr)
  const inbound = /[إا]ياب/.test(nameAr)
  return outbound !== inbound ? 'one-way' : 'both'
}

interface Line {
  route: RouteProperties
  start: number
  end: number
  bothWays: boolean
}

export interface Network {
  lines: Line[]
  points: LngLat[]
  /** Metres from the previous point of the same line. */
  step: Float64Array
  grid: PointGrid
  /** Per point, the nearest point of each other line within a transfer walk. */
  links: Array<Array<{ to: number; meters: number }>>
  places: readonly StopPlace[]
}

function linesOf(geometry: Geometry): LngLat[][] {
  if (geometry.type === 'LineString') return [geometry.coordinates as LngLat[]]
  if (geometry.type === 'MultiLineString') return geometry.coordinates as LngLat[][]
  return []
}

export function buildNetwork(routes: readonly PlannerRoute[], places: readonly StopPlace[]): Network {
  const lines: Line[] = []
  const points: LngLat[] = []
  const steps: number[] = []
  const lineOf: number[] = []

  for (const { geometry, properties } of routes) {
    for (const path of linesOf(geometry)) {
      const samples = densify(path, SAMPLE_M)
      if (samples.length < 2) continue
      const start = points.length
      samples.forEach((point, i) => {
        points.push(point)
        steps.push(i === 0 ? 0 : metersBetween(samples[i - 1], point))
        lineOf.push(lines.length)
      })
      lines.push({
        route: properties,
        start,
        end: points.length - 1,
        bothWays: lineDirection(properties.nameAr) === 'both',
      })
    }
  }

  const grid = new PointGrid(points, MAX_TRANSFER_M)
  const links = points.map((point, index) => {
    const nearest = new Map<number, { to: number; meters: number }>()
    grid.near(point, MAX_TRANSFER_M, (to, meters) => {
      if (lines[lineOf[to]].route.id === lines[lineOf[index]].route.id) return
      const best = nearest.get(lineOf[to])
      if (!best || meters < best.meters) nearest.set(lineOf[to], { to, meters })
    })
    return [...nearest.values()]
  })

  return { lines, points, step: Float64Array.from(steps), grid, links, places }
}

interface Round {
  /** Cost of standing at a point, ready to board. */
  ready: Float64Array
  /** The point the rider walked from: -1 is the origin. */
  readyFrom: Int32Array
  /** Cost of having just left the line at a point. */
  left: Float64Array
  boarded: Int32Array
}

function newRound(size: number): Round {
  return {
    ready: new Float64Array(size).fill(Infinity),
    readyFrom: new Int32Array(size).fill(-1),
    left: new Float64Array(size).fill(Infinity),
    boarded: new Int32Array(size).fill(-1),
  }
}

function sweep(network: Network, line: Line, round: Round, forward: boolean): void {
  let onboard = Infinity
  let boardedAt = -1
  const from = forward ? line.start : line.end
  const to = forward ? line.end + 1 : line.start - 1
  const move = forward ? 1 : -1
  const boardCost = BOARD_COST + (forward ? 0 : REVERSE_COST)

  for (let i = from; i !== to; i += move) {
    if (i !== from) onboard += network.step[forward ? i : i + 1]
    if (onboard < round.left[i]) {
      round.left[i] = onboard
      round.boarded[i] = boardedAt
    }
    const fresh = round.ready[i] + boardCost
    if (fresh < onboard) {
      onboard = fresh
      boardedAt = i
    }
  }
}

function nearestPlace(network: Network, routeId: string, point: LngLat): StopPlace | null {
  let best: StopPlace | null = null
  let bestMeters = 200
  for (const place of network.places) {
    if (!place.routeIds.includes(routeId)) continue
    const meters = metersBetween(place.coordinates, point)
    if (meters < bestMeters) {
      best = place
      bestMeters = meters
    }
  }
  return best
}

function search(network: Network, from: LngLat, to: LngLat, banned: ReadonlySet<string>): Trip[] {
  const size = network.points.length
  const rounds: Round[] = []
  const exits: Array<{ index: number; meters: number }> = []
  network.grid.near(to, MAX_ACCESS_M, (index, meters) => exits.push({ index, meters }))
  if (exits.length === 0) return []

  const trips: Trip[] = []
  let bestCost = Infinity

  for (let r = 0; r < MAX_RIDES; r++) {
    const round = newRound(size)
    rounds.push(round)

    if (r === 0) {
      network.grid.near(from, MAX_ACCESS_M, (index, meters) => {
        round.ready[index] = meters * WALK_WEIGHT
      })
    } else {
      const previous = rounds[r - 1]
      for (let i = 0; i < size; i++) {
        if (previous.left[i] === Infinity) continue
        for (const link of network.links[i]) {
          const cost = previous.left[i] + link.meters * WALK_WEIGHT + TRANSFER_COST
          if (cost < round.ready[link.to]) {
            round.ready[link.to] = cost
            round.readyFrom[link.to] = i
          }
        }
      }
    }

    for (const line of network.lines) {
      if (banned.has(line.route.id)) continue
      sweep(network, line, round, true)
      if (line.bothWays) sweep(network, line, round, false)
    }

    let end = -1
    let endCost = Infinity
    for (const exit of exits) {
      const cost = round.left[exit.index] + exit.meters * WALK_WEIGHT
      if (cost < endCost) {
        end = exit.index
        endCost = cost
      }
    }
    // One more ride has to buy something.
    if (end === -1 || endCost >= bestCost) continue
    bestCost = endCost
    trips.push(trace(network, rounds, r, end, from, to, endCost))
  }

  return trips
}

function lineAt(network: Network, index: number): Line {
  const line = network.lines.find((l) => index >= l.start && index <= l.end)
  if (!line) throw new Error(`No line holds point ${index}`)
  return line
}

function trace(network: Network, rounds: Round[], last: number, end: number, from: LngLat, to: LngLat, cost: number): Trip {
  const legs: TripLeg[] = []
  const { points } = network
  let alight = end
  let walkTo = to

  for (let r = last; r >= 0; r--) {
    const board = rounds[r].boarded[alight]
    const line = lineAt(network, board)
    const forward = board <= alight
    const path = forward ? points.slice(board, alight + 1) : points.slice(alight, board + 1).reverse()

    legs.unshift({ kind: 'walk', from: points[alight], to: walkTo, meters: metersBetween(points[alight], walkTo) })
    legs.unshift({
      kind: 'ride',
      route: line.route,
      path,
      meters: path.reduce((sum, point, i) => (i === 0 ? 0 : sum + metersBetween(path[i - 1], point)), 0),
      boardPlace: nearestPlace(network, line.route.id, points[board]),
      alightPlace: nearestPlace(network, line.route.id, points[alight]),
      checkDirection: !forward,
    })

    walkTo = points[board]
    alight = rounds[r].readyFrom[board]
  }
  legs.unshift({ kind: 'walk', from, to: walkTo, meters: metersBetween(from, walkTo) })

  const rides = legs.filter((leg): leg is RideLeg => leg.kind === 'ride')
  return {
    id: rides.map((leg) => leg.route.id).join('>'),
    // A few metres on foot is not a step worth telling anyone about.
    legs: legs.filter((leg) => leg.kind === 'ride' || leg.meters >= 15),
    rides: rides.length,
    walkMeters: legs.reduce((sum, leg) => (leg.kind === 'walk' ? sum + leg.meters : sum), 0),
    fare: totalFare(rides.map((leg) => leg.route.priceNew)),
    checkDirection: rides.some((leg) => leg.checkDirection),
    cost,
  }
}

function totalFare(fares: Array<number | null>): number | null {
  const known = fares.filter((fare): fare is number => typeof fare === 'number' && fare > 0)
  const old = known.filter((fare) => fare >= OLD_POUND_FARE).length
  if (known.length < fares.length || (old > 0 && old < known.length)) return null
  return known.reduce((sum, fare) => sum + fare, 0)
}

/** Trips from one point to another, best first. Empty when no line serves both ends. */
export function planTrips(network: Network, from: LngLat, to: LngLat): Trip[] {
  const found = new Map<string, Trip>()
  const keep = (trips: Trip[]) => {
    for (const trip of trips) {
      const known = found.get(trip.id)
      if (!known || trip.cost < known.cost) found.set(trip.id, trip)
    }
  }

  if (network.points.length > 0) {
    keep(search(network, from, to, new Set()))
    // Alternatives: what is left when each line of the best trip is not running.
    const best = [...found.values()].sort((a, b) => a.cost - b.cost)[0]
    for (const id of best ? new Set(best.id.split('>')) : []) keep(search(network, from, to, new Set([id])))
  }

  const straight = metersBetween(from, to)
  if (straight <= DIRECT_WALK_M) {
    found.set('walk', {
      id: 'walk',
      legs: [{ kind: 'walk', from, to, meters: straight }],
      rides: 0,
      walkMeters: straight,
      fare: 0,
      checkDirection: false,
      cost: straight * WALK_WEIGHT,
    })
  }

  const trips = [...found.values()].sort((a, b) => a.cost - b.cost)
  return trips.filter((trip) => trip.cost <= trips[0].cost * WORST_RATIO).slice(0, MAX_OPTIONS)
}
