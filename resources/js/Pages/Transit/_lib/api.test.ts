import { beforeEach, describe, expect, it, vi } from 'vitest'

// The client reads every Transit response from the envelope only; the old
// keys and the bare-array lists are gone. Old-shaped bodies read as empty.
const get = vi.fn()
const post = vi.fn()

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>()
  return { ...actual, api: { ...actual.api, get, post } }
})

const { transitApi } = await import('./api')

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

const candidate = { name: 'خط', suggested_city_id: 'homs' }
const publishPayload = { city_id: 'homs', name_ar: 'خط', name_en: null, price: null, color_index: 0, notes: null, geojson: { type: 'FeatureCollection' as const, features: [] }, source_mid: null }

describe('transit import client', () => {
  it('reads preview candidates and the map id from the envelope alone', async () => {
    post.mockResolvedValueOnce({ data: [candidate], meta: { mid: 'abc', scope_filtered: 1 } })
    expect(await transitApi.importPreview({ url: 'u' })).toEqual({ mid: 'abc', routes: [candidate] })
  })

  it('ignores the old preview keys', async () => {
    post.mockResolvedValueOnce({ mid: 'abc', routes: [candidate], scope_filtered: 0 })
    expect(await transitApi.importPreview({ url: 'u' })).toEqual({ mid: null, routes: [] })
  })

  it('reads the new draft id from the envelope', async () => {
    post.mockResolvedValueOnce({ data: { id: 42, city_id: 'homs' }, meta: { message: 'ok' } })
    expect(await transitApi.importPublish({ ...publishPayload, mode: 'draft' } as never)).toEqual({ draft_id: 42 })

    post.mockResolvedValueOnce({ message: 'ok', draft_id: 43, draft: { id: 43 } })
    expect(await transitApi.importPublish({ ...publishPayload, mode: 'draft' } as never)).toEqual({ draft_id: undefined })
  })

  it('reads the published route from the envelope', async () => {
    const route = { id: 'route-homs-1', city_id: 'homs' }

    post.mockResolvedValueOnce({ data: route, meta: { message: 'ok' } })
    expect(await transitApi.importPublish({ ...publishPayload, mode: 'direct' } as never)).toEqual({ route })

    post.mockResolvedValueOnce({ message: 'ok', route })
    expect(await transitApi.importPublish({ ...publishPayload, mode: 'direct' } as never)).toEqual({ route: undefined })
  })

  it('reads the admin lists from the envelope', async () => {
    get.mockResolvedValueOnce({ data: [{ id: 1 }] })
    expect(await transitApi.routeDrafts()).toEqual([{ id: 1 }])
    get.mockResolvedValueOnce({ data: [{ id: 2 }] })
    expect(await transitApi.adminRoutes()).toEqual([{ id: 2 }])
  })
})

describe('transit public client', () => {
  const map = { routes: { type: 'FeatureCollection', features: [] }, stops: { type: 'FeatureCollection', features: [] } }

  it('reads the map from data, then the bare payload', async () => {
    get.mockResolvedValueOnce({ data: map })
    expect(await transitApi.mapData('homs')).toEqual(map)

    get.mockResolvedValueOnce(map)
    expect(await transitApi.mapData('homs')).toEqual(map)
  })

  it('reads search results from data, then the old keys, and POIs from data only', async () => {
    const results = { routes: [{ id: 'r' }], stops: [] }
    get.mockResolvedValueOnce({ data: results })
    expect(await transitApi.search('q', 'homs')).toEqual(results)
    get.mockResolvedValueOnce(results)
    expect(await transitApi.search('q', 'homs')).toEqual(results)

    get.mockResolvedValueOnce({ data: [{ name: 'جامع' }] })
    expect(await transitApi.geocoderPois('q', 'homs')).toEqual({ places: [{ name: 'جامع' }] })
    // The POI search is a Places endpoint, and its old `places` key is gone.
    get.mockResolvedValueOnce({ places: [{ name: 'مقهى' }] })
    expect(await transitApi.geocoderPois('q', 'homs')).toEqual({ places: [] })
  })

  it('reads a city\'s routes and the nearby stops from the envelope', async () => {
    get.mockResolvedValueOnce({ data: [{ id: 'r' }] })
    expect(await transitApi.routes('homs')).toEqual([{ id: 'r' }])
    // The service worker can still serve the bare array an earlier release cached.
    get.mockResolvedValueOnce([{ id: 'cached' }])
    expect(await transitApi.routes('homs')).toEqual([{ id: 'cached' }])
    get.mockResolvedValueOnce({ data: [{ id: 's' }] })
    expect(await transitApi.nearbyStops(34.7, 36.7, 500)).toEqual([{ id: 's' }])
  })

  it('reads a studio draft from data, then the bare draft', async () => {
    const draft = { id: 7, city_id: 'homs', name_ar: 'خط' }
    get.mockResolvedValueOnce({ data: draft })
    expect(await transitApi.studioRoute('7')).toEqual(draft)
    get.mockResolvedValueOnce(draft)
    expect(await transitApi.studioRoute('7')).toEqual(draft)

    post.mockResolvedValueOnce({ data: { id: 8 } })
    expect(await transitApi.saveStudioRoute(null, {})).toEqual({ id: 8 })
  })
})
