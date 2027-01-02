import { describe, expect, it } from 'vitest'
import type { StopPlace } from '../_types'
import { metersBetween, type LngLat } from './metric'
import { buildNetwork, lineDirection, planTrips, type PlannerRoute, type RideLeg } from './planner'

/** Kilometres east and north of a fixed point in Damascus. */
const at = (east: number, north: number): LngLat => [36.3 + east / (111.195 * Math.cos((33.5 * Math.PI) / 180)), 33.5 + north / 111.195]

function route(id: string, path: LngLat[], over: Partial<PlannerRoute['properties']> = {}): PlannerRoute {
  return {
    geometry: { type: 'LineString', coordinates: path },
    properties: { id, nameAr: `خط ${id}`, nameEn: null, colorIndex: 0, priceOld: null, priceNew: 40, ...over },
  }
}

const rides = (trip: { legs: Array<{ kind: string }> }) => trip.legs.filter((leg): leg is RideLeg => leg.kind === 'ride')

describe('lineDirection', () => {
  it('reads one direction from the name and assumes both otherwise', () => {
    expect(lineDirection('خط ذهاب برزة البلد')).toBe('one-way')
    expect(lineDirection('خط إياب برزة')).toBe('one-way')
    expect(lineDirection('اياب المزة')).toBe('one-way')
    expect(lineDirection('خط المزة ذهاب وإياب')).toBe('both')
    expect(lineDirection('مهاجرين صناعة')).toBe('both')
  })
})

describe('planTrips', () => {
  const eastWest = route('ew', [at(0, 0), at(6, 0)])
  const northSouth = route('ns', [at(6, 0.05), at(6, 5)], { priceNew: 25 })

  it('rides one line between two points beside it', () => {
    const [trip] = planTrips(buildNetwork([eastWest], []), at(0.5, 0.1), at(5, 0.1))

    expect(trip.rides).toBe(1)
    expect(trip.fare).toBe(40)
    expect(trip.checkDirection).toBe(false)
    expect(rides(trip)[0].meters).toBeGreaterThan(4300)
    expect(rides(trip)[0].meters).toBeLessThan(4700)
    expect(trip.walkMeters).toBeLessThan(400)
  })

  it('transfers where two lines meet and adds the fares', () => {
    const [trip] = planTrips(buildNetwork([eastWest, northSouth], []), at(0.5, 0), at(6, 4.5))

    expect(trip.id).toBe('ew>ns')
    expect(trip.fare).toBe(65)
    expect(metersBetween(rides(trip)[0].path.at(-1)!, rides(trip)[1].path[0])).toBeLessThan(200)
  })

  it('never rides a one-way line backwards', () => {
    const outbound = route('out', [at(0, 0), at(6, 0)], { nameAr: 'ذهاب المزة' })

    expect(planTrips(buildNetwork([outbound], []), at(5, 0), at(1, 0))).toEqual([])
    expect(planTrips(buildNetwork([outbound], []), at(1, 0), at(5, 0))).toHaveLength(1)
  })

  it('says so when it rides an unmarked line against its drawn direction', () => {
    const [trip] = planTrips(buildNetwork([eastWest], []), at(5, 0), at(1, 0))

    expect(trip.checkDirection).toBe(true)
    expect(rides(trip)[0].path[0][0]).toBeGreaterThan(rides(trip)[0].path.at(-1)![0])
  })

  it('has no total fare when one line has no price', () => {
    const free = { ...northSouth, properties: { ...northSouth.properties, priceNew: null } }

    expect(planTrips(buildNetwork([eastWest, free], []), at(0.5, 0), at(6, 4.5))[0].fare).toBeNull()
  })

  it('does not add a fare in old pounds to one in new pounds', () => {
    const old = { ...northSouth, properties: { ...northSouth.properties, priceNew: 3500 } }
    const bothOld = { ...eastWest, properties: { ...eastWest.properties, priceNew: 4000 } }

    expect(planTrips(buildNetwork([eastWest, old], []), at(0.5, 0), at(6, 4.5))[0].fare).toBeNull()
    expect(planTrips(buildNetwork([bothOld, old], []), at(0.5, 0), at(6, 4.5))[0].fare).toBe(7500)
  })

  it('offers another line beside the best one, and names the nearest places', () => {
    const parallel = route('par', [at(0, 0.3), at(6, 0.3)])
    const place: StopPlace = { id: 's1', nameAr: 'محطة شورى', coordinates: at(0.5, 0), stopIds: ['s1'], routeIds: ['ew'] }
    const trips = planTrips(buildNetwork([eastWest, parallel], [place]), at(0.5, 0), at(5, 0))

    expect(trips.map((trip) => trip.id)).toEqual(['ew', 'par'])
    expect(rides(trips[0])[0].boardPlace?.nameAr).toBe('محطة شورى')
    expect(rides(trips[0])[0].alightPlace).toBeNull()
  })

  it('suggests walking for a short distance and nothing where no line goes', () => {
    expect(planTrips(buildNetwork([], []), at(0, 0), at(0.5, 0))[0]).toMatchObject({ id: 'walk', rides: 0, fare: 0 })
    expect(planTrips(buildNetwork([eastWest], []), at(0, 20), at(5, 20))).toEqual([])
  })
})
