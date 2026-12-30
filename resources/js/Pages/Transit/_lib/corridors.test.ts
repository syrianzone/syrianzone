import { describe, expect, it } from 'vitest'
import { layLanes, MAX_LANE } from './corridors'
import type { LngLat } from './metric'
import type { PlannerRoute } from './planner'

const at = (east: number, north: number): LngLat => [36.3 + east / (111.195 * Math.cos((33.5 * Math.PI) / 180)), 33.5 + north / 111.195]
const route = (id: string, coordinates: LngLat[]): PlannerRoute => ({
  geometry: { type: 'LineString', coordinates },
  properties: { id, nameAr: id, nameEn: null, colorIndex: 0, priceOld: null, priceNew: null },
})
const lanesOf = (features: ReturnType<typeof layLanes>, id: string) =>
  features.features.filter((f) => f.properties.id === id).map((f) => f.properties.lane)

describe('layLanes', () => {
  it('leaves a line alone on its street in the centre', () => {
    const laid = layLanes([route('a', [at(0, 0), at(3, 0)]), route('b', [at(0, 1), at(3, 1)])])
    expect(lanesOf(laid, 'a')).toEqual([0])
    expect(lanesOf(laid, 'b')).toEqual([0])
  })

  it('puts two lines of one street on either side of it, whichever way each was drawn', () => {
    const same = layLanes([route('a', [at(0, 0), at(3, 0)]), route('b', [at(0, 0.005), at(3, 0.005)])])
    expect(lanesOf(same, 'a')).toEqual([-0.5])
    expect(lanesOf(same, 'b')).toEqual([0.5])

    // Drawn the other way, the same side of the street is the opposite offset.
    const opposite = layLanes([route('a', [at(0, 0), at(3, 0)]), route('b', [at(3, 0.005), at(0, 0.005)])])
    expect(lanesOf(opposite, 'a')).toEqual([-0.5])
    expect(lanesOf(opposite, 'b')).toEqual([-0.5])
  })

  it('shifts a line only while it has company, without a gap at the joint', () => {
    const laid = layLanes([route('a', [at(0, 0), at(4, 0)]), route('b', [at(0, 0), at(2, 0), at(2, 3)])])
    const parts = laid.features.filter((f) => f.properties.id === 'a')
    expect(parts.map((f) => f.properties.lane)).toEqual([-0.5, 0])
    expect(parts[0].geometry.coordinates.at(-1)).toEqual(parts[1].geometry.coordinates[0])
  })

  it('does not treat a crossing as a shared street', () => {
    const laid = layLanes([route('a', [at(0, 0), at(3, 0)]), route('b', [at(1.5, -1.5), at(1.5, 1.5)])])
    expect(lanesOf(laid, 'a')).toEqual([0])
    expect(lanesOf(laid, 'b')).toEqual([0])
  })

  it('squeezes a busy street into the widest lane allowed', () => {
    const many = Array.from({ length: 12 }, (_, i) => route(`l${String(i).padStart(2, '0')}`, [at(0, 0), at(3, 0)]))
    const lanes = layLanes(many).features.map((f) => Math.abs(f.properties.lane))
    expect(Math.max(...lanes)).toBeLessThanOrEqual(MAX_LANE)
  })
})
