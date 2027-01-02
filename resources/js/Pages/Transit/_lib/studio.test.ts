import { beforeEach, describe, expect, it } from 'vitest'
import { nearestOnLine, type LngLat } from './metric'
import { fromGeoJson, hasGaps, joinLine, openingCity, resembles, snapTo, toFeatureCollection } from './studio'
import { useStudioStore } from '../_store/useStudioStore'

const at = (x: number, y: number): LngLat => [36 + x / 100, 33 + y / 100]
const line = [at(0, 0), at(1, 0), at(2, 0)]
const store = () => useStudioStore.getState()
const names = () => store().doc.stops.map((stop) => stop.nameAr)

beforeEach(() => useStudioStore.setState(useStudioStore.getInitialState(), true))

describe('drawing', () => {
  it('finds the closest point of a line and how far along it is', () => {
    const nearest = nearestOnLine(line, at(1.5, 0.1))
    expect(nearest.point[0]).toBeCloseTo(36.015)
    expect(nearest.point[1]).toBeCloseTo(33)
    expect(nearest.meters).toBeCloseTo(111, 0)
    expect(nearest.along).toBeGreaterThan(1390)
  })

  it('continues a line from the end the new piece starts at', () => {
    expect(joinLine(line, [at(2, 0), at(3, 0)])).toEqual([...line, at(3, 0)])
    expect(joinLine(line, [at(0, 0), at(-1, 0)])).toEqual([at(-1, 0), ...line])
  })

  it('snaps to the nearest published line within reach only', () => {
    const published = [line, [at(0, 1), at(2, 1)]]
    expect(snapTo(published, at(1, 0.01), 20)?.[1]).toBeCloseTo(33)
    expect(snapTo(published, at(1, 0.5), 20)).toBeUndefined()
  })

  it('names the published line a drawn one repeats, not one it crosses', () => {
    const published = [
      { nameAr: 'مطابق', line: [at(-1, 0.01), at(3, 0.01)] },
      { nameAr: 'متقاطع', line: [at(1, -2), at(1, 2)] },
    ]
    expect(resembles(line, published)).toBe('مطابق')
    expect(resembles(line, published.slice(1))).toBeNull()
  })
})

describe('the studio document', () => {
  const known = { id: 'stop-1', nameAr: 'الساعة', coordinates: at(1, 0.02) }

  it('puts stops in riding order and new ones on the line', () => {
    store().setLine(line)
    store().addStop(at(1.8, 0.1))
    store().addStop(at(0.2, 0.1))
    store().attachStop(known)
    store().renameStop(store().doc.stops[0].key, 'أول')
    store().renameStop(store().doc.stops[2].key, 'آخر')

    expect(names()).toEqual(['أول', 'الساعة', 'آخر'])
    expect(store().doc.stops[0].coordinates[1]).toBeCloseTo(33)
    // A published stop is where it is, beside the line or not.
    expect(store().doc.stops[1].coordinates).toEqual(known.coordinates)
    expect(store().attachStop(known)).toBe(false)
  })

  it('turns a published stop into a new one when it is moved or renamed', () => {
    store().setLine(line)
    store().attachStop(known)
    const { key } = store().doc.stops[0]
    store().moveStop(key, at(1.5, 0))
    expect(store().doc.stops[0].stopId).toBeNull()
    store().undo()
    expect(store().doc.stops[0].stopId).toBe('stop-1')
    store().renameStop(key, 'اسم آخر')
    expect(store().doc.stops[0].stopId).toBeNull()
  })

  it('undoes lines and stops in one order, and keeps names typed since', () => {
    store().finishDrawing(line)
    store().addStop(at(1, 0))
    store().renameStop(store().doc.stops[0].key, 'الجامعة')
    store().setLine([...line, at(3, 0)])

    store().undo()
    expect(store().doc.line).toEqual(line)
    expect(names()).toEqual(['الجامعة'])
    store().undo()
    expect(names()).toEqual([])
    store().undo()
    expect(store().doc.line).toBeNull()
    store().undo()
    store().redo()
    store().redo()
    expect(store().doc.stops).toHaveLength(1)
  })

  it('never removes a point from a two-point line', () => {
    store().finishDrawing(line)
    store().setVertex(1)
    store().removeVertex()
    expect(store().doc.line).toEqual([line[0], line[2]])
    store().setVertex(0)
    store().removeVertex()
    expect(store().doc.line).toHaveLength(2)
  })

  it('sends what it opened, stop ids and colour included', () => {
    const sent = toFeatureCollection({ line, stops: [{ key: 1, ...known, stopId: 'stop-1' }, { key: 2, coordinates: at(2, 0), nameAr: ' جديد ', stopId: null }] }, 4)
    expect(sent.features[2].properties).toEqual({ nameAr: 'جديد' })

    const { doc, colorIndex } = fromGeoJson(JSON.stringify(sent))
    expect(colorIndex).toBe(4)
    expect(doc.line).toEqual(line)
    expect(doc.stops.map((stop) => stop.stopId)).toEqual(['stop-1', null])
  })

  it('joins parts that meet and tells a line with gaps apart', () => {
    const stored = (...coordinates: LngLat[][]) => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } })
    const whole = stored([at(0, 0), at(1, 0)], [at(1, 0), at(2, 0)])
    expect(hasGaps(whole)).toBe(false)
    expect(fromGeoJson(whole).doc.line).toEqual(line)
    expect(hasGaps(stored([at(0, 0), at(1, 0)], [at(1.5, 0), at(2, 0)]))).toBe(true)
    expect(hasGaps(toFeatureCollection({ line, stops: [] }, 0))).toBe(false)
  })

  it('sends a change made after submitting to the same draft', () => {
    store().submitted(42)
    store().resume()
    expect(store().editingDraftId).toBe(42)
  })
})

describe('the city the studio opens on', () => {
  const cities = ['aleppo', 'damascus', 'homs']

  it('follows the link, then the work, then the list', () => {
    expect(openingCity(cities, { asked: 'homs', current: 'damascus', restored: false })).toBe('homs')
    expect(openingCity(cities, { asked: null, current: '', restored: false })).toBe('aleppo')
    expect(openingCity(cities, { asked: null, current: 'idlib', restored: false })).toBe('aleppo')
    expect(openingCity([], { asked: null, current: '', restored: false })).toBe('')
  })

  it('never moves restored work to another city', () => {
    store().restore({ cityId: 'damascus', drawnLine: line, stops: [] })
    expect(openingCity(cities, { asked: null, current: store().cityId, restored: true })).toBe('damascus')
    expect(openingCity(cities, { asked: 'homs', current: store().cityId, restored: true })).toBe('damascus')
  })
})
