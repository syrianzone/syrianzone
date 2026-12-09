import { normalizeArabic } from '@/Lib/arabic';
import { ENTITIES, START_ID } from './graph';
import type { JisrEntity } from './types';

function stripArabicArticle(text: string): string {
  return text
    .split(' ')
    .map((word) => (word.length > 3 && word.startsWith('ال') ? word.slice(2) : word))
    .join(' ');
}

function foldQuery(text: string): string {
  return normalizeArabic(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Bounded Damerau-Levenshtein distance (handles single-char typos & adjacent transpositions).
 * Stops early once distance exceeds `maxDist`.
 */
function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) d[i][0] = i;
  for (let j = 0; j <= n; j += 1) d[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return d[m][n];
}

interface SearchIndexEntry {
  entity: JisrEntity;
  primaryAr: string;
  primaryArBare: string;
  primaryEn: string;
  aliases: string[];
  aliasesBare: string[];
  allTokens: string[];
}

const SEARCH_INDEX: SearchIndexEntry[] = ENTITIES.map((entity) => {
  const primaryAr = foldQuery(entity.nameAr);
  const primaryArBare = stripArabicArticle(primaryAr);
  const primaryEn = foldQuery(entity.nameEn);
  const aliases = [
    ...entity.aliasesAr.map(foldQuery),
    ...entity.aliasesEn.map(foldQuery),
    entity.id.toLowerCase(),
  ].filter(Boolean);
  const aliasesBare = aliases.map(stripArabicArticle);
  const allTokens = Array.from(
    new Set(
      [primaryAr, primaryArBare, primaryEn, ...aliases, ...aliasesBare]
        .flatMap((s) => s.split(' '))
        .filter((t) => t.length >= 2),
    ),
  );
  return {
    entity,
    primaryAr,
    primaryArBare,
    primaryEn,
    aliases,
    aliasesBare,
    allTokens,
  };
});

export interface SearchResult {
  entity: JisrEntity;
  alreadyGuessed: boolean;
  /** True when the matched English name/alias is helpful to show as secondary text. */
  matchedEnglish: boolean;
}

export interface SearchOptions {
  targetId: string;
  guessedIds: ReadonlySet<string>;
  limit?: number;
}

/**
 * 100% local Arabic + English fuzzy search for Jisr countries & territories.
 * Never reveals classification or usefulness; excludes Syria and the current target.
 */
export function searchEntities(
  rawQuery: string,
  options: SearchOptions,
): SearchResult[] {
  const q = foldQuery(rawQuery);
  if (!q) return [];
  const qBare = stripArabicArticle(q);
  const isLatinQuery = /^[a-z0-9\s]+$/.test(q);
  const maxTypos = q.length >= 6 ? 2 : q.length >= 3 ? 1 : 0;
  const limit = options.limit ?? 8;

  const scored: Array<{ entry: SearchIndexEntry; score: number }> = [];

  for (const entry of SEARCH_INDEX) {
    const id = entry.entity.id;
    if (id !== START_ID && id !== options.targetId) continue;
    if (
      entry.primaryAr === q ||
      entry.primaryArBare === qBare ||
      entry.primaryEn === q ||
      entry.aliases.includes(q) ||
      entry.aliasesBare.includes(qBare)
    ) {
      return [];
    }
  }

  for (const entry of SEARCH_INDEX) {
    const id = entry.entity.id;
    if (id === START_ID || id === options.targetId) continue;

    let best = 0;

    // 1. Exact matches
    if (entry.primaryAr === q || entry.primaryArBare === qBare || entry.primaryEn === q) {
      best = 1000;
    } else if (entry.aliases.includes(q) || entry.aliasesBare.includes(qBare)) {
      best = 920;
    }

    // 2. Prefix matches
    if (best < 800) {
      if (
        entry.primaryAr.startsWith(q) ||
        entry.primaryArBare.startsWith(qBare) ||
        entry.primaryEn.startsWith(q)
      ) {
        best = Math.max(best, 800 - Math.min(40, entry.primaryAr.length));
      } else if (
        entry.aliases.some((a) => a.startsWith(q)) ||
        entry.aliasesBare.some((a) => a.startsWith(qBare))
      ) {
        best = Math.max(best, 720);
      }
    }

    // 3. Word-boundary prefix match inside multi-word names (e.g. "السودان" -> "جنوب السودان")
    if (best < 640 && entry.allTokens.some((tok) => tok.startsWith(q) || tok.startsWith(qBare))) {
      best = Math.max(best, 640);
    }

    // 4. Substring match
    if (best < 500 && q.length >= 2) {
      if (
        entry.primaryAr.includes(q) ||
        entry.primaryArBare.includes(qBare) ||
        entry.primaryEn.includes(q) ||
        entry.aliases.some((a) => a.includes(q))
      ) {
        best = Math.max(best, 500);
      }
    }

    // 5. Typo-tolerant fuzzy match (Damerau-Levenshtein on full strings & tokens)
    if (best === 0 && maxTypos > 0) {
      const candidates = [
        entry.primaryAr,
        entry.primaryArBare,
        entry.primaryEn,
        ...entry.aliases,
        ...entry.aliasesBare,
        ...entry.allTokens,
      ];
      let minDist = maxTypos + 1;
      for (const cand of candidates) {
        if (cand.length < 3) continue;
        // Compare against full candidate or same-length prefix for partial typo typing
        const dFull = boundedEditDistance(qBare, cand, maxTypos);
        if (dFull < minDist) minDist = dFull;
        if (cand.length > qBare.length && qBare.length >= 4) {
          const dPref = boundedEditDistance(qBare, cand.slice(0, qBare.length), 1);
          if (dPref < minDist) minDist = dPref;
        }
        if (minDist === 1) break;
      }
      if (minDist <= maxTypos) {
        best = 340 - minDist * 80;
      }
    }

    if (best > 0) {
      // Slight preference for sovereign states over territories on exact ties,
      // and push already-guessed items slightly down so fresh guesses stay on top.
      if (entry.entity.isTerritory) best -= 15;
      if (options.guessedIds.has(id)) best -= 120;
      scored.push({ entry, score: best });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.entity.nameAr.localeCompare(b.entry.entity.nameAr, 'ar');
  });

  return scored.slice(0, limit).map(({ entry }) => ({
    entity: entry.entity,
    alreadyGuessed: options.guessedIds.has(entry.entity.id),
    matchedEnglish: isLatinQuery,
  }));
}
