import rawReels from '../../../data/aman-reels.json';
import type { AmanReel, AmanReelChoice, AmanTrackId } from './types';

export const AMAN_REELS: readonly AmanReel[] = rawReels as AmanReel[];

const REEL_MAP = new Map<string, AmanReel>(AMAN_REELS.map((reel) => [reel.id, reel]));

export function getAmanReelById(id: string): AmanReel | undefined {
  return REEL_MAP.get(id);
}

export function getAmanReelsByTrack(track: AmanTrackId | 'all' = 'all'): readonly AmanReel[] {
  if (track === 'all') return AMAN_REELS;
  return AMAN_REELS.filter((reel) => reel.track === track);
}

export function findSafeReelChoice(reel: AmanReel): AmanReelChoice {
  return reel.choices.find((choice) => choice.isSafe) ?? reel.choices[0];
}
