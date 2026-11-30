import { isUnderPath } from '@/Lib/routes';

// When and where the floating Quran mini player shows. Pure, so the rules are
// tested on their own (miniPlayerRules.test.ts) — the one promise they keep:
// audio that can be heard always has a visible control somewhere.

export type PlayerSource = 'reader' | 'continuous' | null;

interface PlaybackSnapshot {
  source: PlayerSource;
  current: unknown;
  playing: boolean;
  loading: boolean;
}

/**
 * Whether there is playback for the mini player to represent. Anything
 * audible or about to be (playing, loading) counts on its own, whoever owns
 * it; a paused position counts while an owner holds it.
 */
export function hasPlayback(s: PlaybackSnapshot): boolean {
  return s.playing || s.loading || (s.source !== null && s.current !== null);
}

/**
 * - `hidden`: this page already shows the full controls for this playback.
 * - `top`: show, but keep clear of the page's own bottom transport bar.
 * - `shown`: show where the visitor put it.
 */
export type MiniPlayerPlacement = 'hidden' | 'top' | 'shown';

export function miniPlayerPlacement(pathname: string, source: PlayerSource): MiniPlayerPlacement {
  const onReader = isUnderPath(pathname, '/muslim/quran');
  const onRadio = isUnderPath(pathname, '/muslim/radio');
  // The reader's bar controls the reader's playback; the radio page, the radio's.
  if (source === 'reader' && onReader) return 'hidden';
  if (source === 'continuous' && onRadio) return 'hidden';
  // The radio keeps playing in the reader (its "continue in the reader"), but
  // the reader's bar only drives the reader: the radio needs its own control,
  // above that bar rather than over it.
  if (onReader) return 'top';
  return 'shown';
}
