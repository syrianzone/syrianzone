import { describe, expect, it } from 'vitest'
import type { RouteProperties, StopPlace } from '../_types'
import { searchLines, searchPlaces } from './search'
import { readQuery, writeQuery, type PageState } from './url'
import { distanceText, ridesText, stopsText } from './words'

const line = (id: string, nameAr: string, nameEn: string | null = null): RouteProperties => ({ id, nameAr, nameEn, colorIndex: 0, priceOld: null, priceNew: null })
const place = (id: string, nameAr: string): StopPlace => ({ id, nameAr, coordinates: [36.3, 33.5], stopIds: [id], routeIds: [] })

describe('page state in the URL', () => {
  it('survives the round trip for every view', () => {
    const from = { coordinates: [36.3, 33.51] as [number, number], label: 'ساحة الأمويين، دمشق' }
    const to = { coordinates: [36.32, 33.52] as [number, number], label: 'البرامكة' }
    const states: PageState[] = [
      { view: { kind: 'lines' }, from: null, to: null },
      { view: { kind: 'line', id: 'damascus-001' }, from: null, to: null },
      { view: { kind: 'place', id: 'stop-1' }, from: null, to: null },
      { view: { kind: 'nearby' }, from: null, to: null },
      { view: { kind: 'trip' }, from, to },
    ]
    for (const state of states) expect(readQuery(writeQuery(state))).toEqual(state)
  })

  it('never writes where the visitor is', () => {
    const mine = { coordinates: [36.29123, 33.51123] as [number, number], label: 'موقعي', mine: true }
    const query = writeQuery({ view: { kind: 'trip' }, from: mine, to: null })
    expect(query).toBe('?view=trip&from=me')
    expect(readQuery(query).from).toBeNull()
    expect(readQuery(query, mine).from).toBe(mine)
  })

  it('keeps old line links working and ignores broken points', () => {
    expect(readQuery('?route=homs-1').view).toEqual({ kind: 'line', id: 'homs-1' })
    expect(readQuery('?from=abc,def&to=95,36')).toEqual({ view: { kind: 'lines' }, from: null, to: null })
  })
})

describe('local search', () => {
  it('folds Arabic spelling, needs every word and puts the closest name first', () => {
    const lines = [line('1', 'مزة فيلات غربية'), line('2', 'المزة أوتوستراد'), line('3', 'مزة'), line('4', 'برزة', 'Barzeh')]
    expect(searchLines(lines, 'مزه').map((l) => l.id)).toEqual(['3', '1', '2'])
    expect(searchLines(lines, 'مزة اوتوستراد').map((l) => l.id)).toEqual(['2'])
    expect(searchLines(lines, 'barz').map((l) => l.id)).toEqual(['4'])
    expect(searchPlaces([place('a', 'دوار العمارة')], 'العماره')).toHaveLength(1)
    expect(searchPlaces([place('a', 'دوار العمارة')], '  ')).toEqual([])
  })
})

describe('words', () => {
  it('counts and measures the Arabic way', () => {
    expect(stopsText(2)).toBe('موقفان')
    expect(stopsText(7)).toBe('7 مواقف')
    expect(ridesText(2)).toBe('تبديل واحد')
    expect(distanceText(33)).toBe('30 م')
    expect(distanceText(372)).toBe('350 م')
    expect(distanceText(1240)).toBe('1.2 كم')
  })
})
