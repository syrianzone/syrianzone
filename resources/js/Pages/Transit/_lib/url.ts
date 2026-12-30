import type { Endpoint, View } from '../_store/useTransitStore'

/**
 * Every view of the city page as a query string, so any of them can be shared
 * or reached with Back. `?route=` is the form older links and the share cards
 * already use.
 *
 * The visitor's own location is written as `me`, never as coordinates: a shared
 * link must not say where its sender was standing.
 */

export interface PageState {
  view: View
  from: Endpoint | null
  to: Endpoint | null
}

const ME = 'me'

function writeEnd(end: Endpoint): string {
  if (end.mine) return ME
  const [lng, lat] = end.coordinates
  return [lat.toFixed(5), lng.toFixed(5), end.label].join(',')
}

function readEnd(raw: string | null, mine: Endpoint | null): Endpoint | null {
  if (!raw) return null
  if (raw === ME) return mine
  const [lat, lng, ...label] = raw.split(',')
  const coordinates: [number, number] = [Number(lng), Number(lat)]
  if (!lat || !lng || !coordinates.every(Number.isFinite)) return null
  if (Math.abs(coordinates[0]) > 180 || Math.abs(coordinates[1]) > 90) return null
  return { coordinates, label: label.join(',').slice(0, 120) || 'نقطة على الخريطة' }
}

/** The ends a query string gives as the visitor's own location. */
export function endsAtMe(search: string): { from: boolean; to: boolean } {
  const query = new URLSearchParams(search)
  return { from: query.get('from') === ME, to: query.get('to') === ME }
}

/** `waiting` keeps `me` in the address for an end whose location is not known yet. */
export function writeQuery({ view, from, to }: PageState, waiting = { from: false, to: false }): string {
  const query = new URLSearchParams()
  if (view.kind === 'line') query.set('route', view.id)
  if (view.kind === 'place') query.set('stop', view.id)
  if (view.kind === 'nearby') query.set('view', 'nearby')
  if (view.kind === 'trip') {
    query.set('view', 'trip')
    if (from || waiting.from) query.set('from', from ? writeEnd(from) : ME)
    if (to || waiting.to) query.set('to', to ? writeEnd(to) : ME)
  }
  const text = query.toString()
  return text ? `?${text}` : ''
}

export function readQuery(search: string, mine: Endpoint | null = null): PageState {
  const query = new URLSearchParams(search)
  const from = readEnd(query.get('from'), mine)
  const to = readEnd(query.get('to'), mine)
  const route = query.get('route')
  const stop = query.get('stop')
  const named = query.get('view')
  const view: View = route
    ? { kind: 'line', id: route }
    : stop
      ? { kind: 'place', id: stop }
      : named === 'nearby'
        ? { kind: 'nearby' }
        : named === 'trip' || from || to
          ? { kind: 'trip' }
          : { kind: 'lines' }
  return { view, from, to }
}
