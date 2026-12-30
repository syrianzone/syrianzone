import { normalizeArabic } from '@/Lib/arabic'
import type { RouteProperties, StopPlace } from '../_types'

/**
 * Lines and stop places matching a query, from the data the page already holds,
 * so the search answers at once and with no connection. Every word has to
 * match; names that start with the query come first.
 */

const LIMIT = 8

function ranked<T extends { nameAr: string }>(rows: readonly T[], query: string, also: (row: T) => readonly string[]): T[] {
  const folded = normalizeArabic(query)
  const words = folded.split(' ').filter(Boolean)
  if (words.length === 0) return []

  return rows
    .map((row) => ({ row, name: normalizeArabic(row.nameAr), others: also(row).map(normalizeArabic) }))
    .filter(({ name, others }) => words.every((word) => name.includes(word) || others.some((other) => other.includes(word))))
    .map((hit) => ({ ...hit, rank: hit.name.startsWith(folded) ? 0 : hit.name.includes(folded) ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name, 'ar'))
    .slice(0, LIMIT)
    .map(({ row }) => row)
}

export const searchLines = (routes: readonly RouteProperties[], query: string) => ranked(routes, query, (r) => (r.nameEn ? [r.nameEn] : []))

/**
 * A place goes by the name most of its stops carry, but each stop keeps the name
 * it was recorded under, and a rider may know it by that one. `alias` is that
 * name when it is what the query matched.
 */
export function searchPlaces(
  places: readonly StopPlace[],
  stopNames: ReadonlyMap<string, string>,
  query: string,
): Array<{ place: StopPlace; alias: string | null }> {
  const others = (place: StopPlace) => place.stopIds.map((id) => stopNames.get(id) ?? '').filter((name) => name !== '' && name !== place.nameAr)
  const words = normalizeArabic(query).split(' ').filter(Boolean)
  const matches = (name: string) => words.every((word) => normalizeArabic(name).includes(word))
  return ranked(places, query, others).map((place) => ({
    place,
    alias: matches(place.nameAr) ? null : (others(place).find(matches) ?? null),
  }))
}
