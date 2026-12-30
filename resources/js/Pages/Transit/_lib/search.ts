import { normalizeArabic } from '@/Lib/arabic'
import type { RouteProperties, StopPlace } from '../_types'

/**
 * Lines and stop places matching a query, from the data the page already holds,
 * so the search answers at once and with no connection. Every word has to
 * match; names that start with the query come first.
 */

const LIMIT = 8

function ranked<T extends { nameAr: string }>(rows: readonly T[], query: string, also: (row: T) => string | null): T[] {
  const folded = normalizeArabic(query)
  const words = folded.split(' ').filter(Boolean)
  if (words.length === 0) return []

  return rows
    .map((row) => ({ row, name: normalizeArabic(row.nameAr), other: normalizeArabic(also(row) ?? '') }))
    .filter(({ name, other }) => words.every((word) => name.includes(word) || other.includes(word)))
    .map((hit) => ({ ...hit, rank: hit.name.startsWith(folded) ? 0 : hit.name.includes(folded) ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name, 'ar'))
    .slice(0, LIMIT)
    .map(({ row }) => row)
}

export const searchLines = (routes: readonly RouteProperties[], query: string) => ranked(routes, query, (r) => r.nameEn)

export const searchPlaces = (places: readonly StopPlace[], query: string) => ranked(places, query, () => null)
