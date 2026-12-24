import file from '../../../data/atlas-top-towns.json';

export interface TopTown {
  code: string;
  name: string;
  /** People back from displacement and from abroad. */
  returned: number;
}

const UNITS = file.units as unknown as Record<string, [string, string, number][] | undefined>;

/** The month the counts were taken, and the month they start from. */
export const TOP_TOWNS_PERIOD = { since: file.since, until: file.reference_period };

/** The towns most people came back to in an atlas unit (`gov:idlib`, `dist:idlib/al-mara`), built by `scripts/atlas/build-towns.mjs`. */
export const topTowns = (unitId: string): TopTown[] => (UNITS[unitId] ?? []).map(([code, name, returned]) => ({ code, name, returned }));

export const townHref = (code: string) => `/atlas/my-town?t=${code}`;
