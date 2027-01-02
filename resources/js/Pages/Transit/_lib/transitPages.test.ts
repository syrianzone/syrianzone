import { describe, expect, it } from 'vitest'
import type { RouteProperties, StopPlace } from '../_types'
import { placesAlong } from './order'
import { searchLines, searchPlaces } from './search'
import { endsAtMe, readQuery, writeQuery, type PageState } from './url'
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

  it('keeps an end at the visitor in the address until the location is known', () => {
    const state: PageState = { view: { kind: 'trip' }, from: null, to: { coordinates: [36.32, 33.52], label: 'البرامكة' } }
    const waiting = endsAtMe('?view=trip&from=me')
    expect(waiting).toEqual({ from: true, to: false })
    expect(writeQuery(state, waiting)).toMatch(/^\?view=trip&from=me&to=/)
    expect(writeQuery({ ...state, from: state.to }, waiting)).not.toContain('from=me')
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
    expect(searchPlaces([place('a', 'دوار العمارة')], new Map(), 'العماره')).toHaveLength(1)
    expect(searchPlaces([place('a', 'دوار العمارة')], new Map(), '  ')).toEqual([])
  })

  it('finds a place by the name any of its stops was recorded under', () => {
    const grouped = { ...place('a', 'الجمارك'), stopIds: ['a', 'b'] }
    const names = new Map([['a', 'الجمارك'], ['b', 'كلية الهندسة']])
    expect(searchPlaces([grouped], names, 'الهندسه')).toEqual([{ place: grouped, alias: 'كلية الهندسة' }])
    expect(searchPlaces([grouped], names, 'الجمارك')[0].alias).toBeNull()
  })
})

describe('the stops of a line', () => {
  it('come in riding order, also when several stand along one long segment', () => {
    const stop = (id: string, lng: number) => ({ ...place(id, id), coordinates: [lng, 33.5] as [number, number] })
    const path = { type: 'LineString' as const, coordinates: [[36.3, 33.5], [36.4, 33.5]] }
    expect(placesAlong(path, [stop('c', 36.34), stop('a', 36.31), stop('b', 36.32)]).map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(placesAlong(null, [stop('c', 36.34)])).toHaveLength(1)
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
