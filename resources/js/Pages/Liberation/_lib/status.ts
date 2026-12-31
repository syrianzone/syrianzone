import type { Town } from '@/Domain/atlas/towns';
import type { Fate, Shares } from '@/Domain/liberation/hours';
import { momentAr } from '@/Domain/liberation/story';

/** What the page shows around the picture; it changes a few times a second at most. */
export interface Status {
    phase: 'loading' | 'failed' | 'intro' | 'film' | 'end' | 'town';
    playing: boolean;
    /** Seconds of the film in a second of watching. */
    speed: number;
    /** Whether the narrator reads the captions. */
    voice: boolean;
    /** Whole seconds of the film. */
    second: number;
    chapter: number;
    beat: number;
    day: number | null;
    date: string;
    hour: string | null;
    shares: Shares;
    freed: number;
    town: { town: Town; fate: Fate } | null;
}

export const FIRST_STATUS: Status = {
    phase: 'loading', playing: false, speed: 1, voice: true, second: 0, chapter: 0, beat: 0, ...momentAr(-60),
    shares: { free: 0, regime: 0, sdf: 0, apart: 0 }, freed: 0, town: null,
};
