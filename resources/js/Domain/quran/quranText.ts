import { useEffect, useState } from 'react';
import { getSurahText, type TextWord } from '@/Domain/quran/mp3quran';

// Written words of a surah, by ayah, in the recitation's riwayah. Cached per
// (riwayah, surah) so the followed-recitation text does not refetch as it walks
// ayah by ayah.

const cache = new Map<string, Map<number, TextWord[]>>();
const pending = new Map<string, Promise<Map<number, TextWord[]>>>();

function load(surah: number, riwayah: string): Promise<Map<number, TextWord[]>> {
  const key = `${riwayah}:${surah}`;
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = pending.get(key);
  if (existing) return existing;
  const request = getSurahText(surah, { riwayah })
    .then((res) => {
      const map = new Map<number, TextWord[]>();
      for (const [ayah, words] of res.ayahs) map.set(ayah, words);
      cache.set(key, map);
      pending.delete(key);
      return map;
    })
    .catch((e) => {
      pending.delete(key);
      throw e;
    });
  pending.set(key, request);
  return request;
}

interface AyahRef {
  surah: number;
  ayah: number;
}

interface WordRef extends AyahRef {
  position: number;
}

/**
 * The word a followed text rests on: the one being recited, else the last one
 * heard in this ayah, else the ayah's first word. -1 when there is no text yet.
 */
export function focusWordIndex(
  flat: readonly { ayah: number; position: number }[],
  current: AyahRef | null,
  active: WordRef | null,
  held: WordRef | null,
): number {
  if (!current) return -1;
  const word = active ?? (held?.ayah === current.ayah ? held : null);
  const at = word?.surah === current.surah
    ? flat.findIndex((w) => w.ayah === word.ayah && w.position === word.position)
    : -1;
  return at >= 0 ? at : flat.findIndex((w) => w.ayah === current.ayah);
}

/** The surah's words, or null until they load: never another surah's meanwhile. */
export function useSurahWords(surah: number | null, riwayah: string): Map<number, TextWord[]> | null {
  const key = surah ? `${riwayah}:${surah}` : null;
  const [loaded, setLoaded] = useState(() => ({ key, words: key ? cache.get(key) ?? null : null }));

  useEffect(() => {
    if (!surah) return;
    let live = true;
    load(surah, riwayah)
      .then((words) => {
        if (live) setLoaded({ key: `${riwayah}:${surah}`, words });
      })
      .catch(() => {
        if (live) setLoaded({ key: `${riwayah}:${surah}`, words: null });
      });
    return () => {
      live = false;
    };
  }, [surah, riwayah]);

  return loaded.key === key ? loaded.words : null;
}
