import { useCallback, useEffect, useState } from 'react';

export const HADITH_PREFS_KEY = 'sz-muslim-hadith-prefs';

/** Reading sizes in rem, so they also follow the browser's own font size. */
export const HADITH_TEXT_SIZES = [1, 1.125, 1.25, 1.5, 1.75, 2, 2.375] as const;

export interface HadithReaderPrefs {
  /** Index into `HADITH_TEXT_SIZES`. */
  size: number;
  tashkeel: boolean;
}

export const DEFAULT_HADITH_PREFS: HadithReaderPrefs = { size: 2, tashkeel: true };

export function clampTextSize(size: number): number {
  return Math.min(HADITH_TEXT_SIZES.length - 1, Math.max(0, Math.round(size)));
}

export function readHadithPrefs(): HadithReaderPrefs {
  if (typeof window === 'undefined') return DEFAULT_HADITH_PREFS;
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(HADITH_PREFS_KEY) ?? 'null',
    ) as Partial<HadithReaderPrefs> | null;
    return {
      size:
        typeof parsed?.size === 'number' && Number.isFinite(parsed.size)
          ? clampTextSize(parsed.size)
          : DEFAULT_HADITH_PREFS.size,
      tashkeel:
        typeof parsed?.tashkeel === 'boolean' ? parsed.tashkeel : DEFAULT_HADITH_PREFS.tashkeel,
    };
  } catch {
    return DEFAULT_HADITH_PREFS;
  }
}

export function writeHadithPrefs(prefs: HadithReaderPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HADITH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or a full store: the choice still holds until the page closes.
  }
}

/** Reader preferences, kept on the device. The server always renders the defaults. */
export function useHadithPrefs() {
  const [prefs, setPrefs] = useState<HadithReaderPrefs>(DEFAULT_HADITH_PREFS);

  useEffect(() => {
    setPrefs(readHadithPrefs());
    const onStorage = (event: StorageEvent) => {
      if (event.key === HADITH_PREFS_KEY) setPrefs(readHadithPrefs());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updatePrefs = useCallback(
    (patch: Partial<HadithReaderPrefs>) => {
      const next = { ...prefs, ...patch };
      setPrefs(next);
      writeHadithPrefs(next);
    },
    [prefs],
  );

  return { prefs, updatePrefs };
}
