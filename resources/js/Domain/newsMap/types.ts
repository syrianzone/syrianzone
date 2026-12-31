/** `[longitude, latitude]`. */
export type LngLat = [number, number];

export type Reach = 'town' | 'city' | 'governorate' | 'country' | 'abroad';

/** What an announcement says happened, as the reader wrote it down. */
export type State = 'started' | 'open' | 'announced' | 'needed' | 'stopped' | 'warning' | 'moved';

/** The five ways a story is marked: a warning and a move are shown as something that stopped. */
export type Mark = 'open' | 'started' | 'announced' | 'stopped' | 'needed';

export type TotalKind = 'water' | 'home' | 'school';

export interface Place {
  name: string;
  governorate: string | null;
  country: string | null;
  at: LngLat;
}

export interface ApiStep {
  link: string;
  told_at: string;
  state: State;
  title: string;
}

/** A way through a closed junction: the street before, and the way around it now. */
export interface Way {
  from: Side;
  to: Side;
  meters_before: number;
  meters_now: number;
  before: LngLat[];
  now: LngLat[];
}

export type Side = 'N' | 'S' | 'E' | 'W';

export interface Detour {
  at: LngLat;
  sides: { side: Side; at: LngLat }[];
  ways: Way[];
}

/** One story, as `GET /api/v1/news-stories` answers it. */
export interface ApiStory {
  link: string;
  told_at: string;
  title: string;
  short: string | null;
  reach: Reach;
  thing: string;
  state: State;
  number: { value: number; unit: string } | null;
  places: Place[];
  audience: string | null;
  abroad: Place[];
  steps: ApiStep[];
  follows: string | null;
  total: { what: TotalKind; count: number } | null;
  road: { ends: string[]; line: LngLat[] } | null;
  detour: Detour | null;
}

/** One post of a story, on the page's own clock. */
export interface Step {
  link: string;
  toldAt: string;
  /** Days since the first day of the news, with the time as the fraction. */
  at: number;
  state: State;
  mark: Mark;
  title: string;
}

/** A story ready for the page. `steps` always holds its own post last. */
export interface Story {
  link: string;
  /** `2026-12-28T01:21`, in Damascus. */
  toldAt: string;
  at: number;
  title: string;
  short: string;
  reach: Reach;
  thing: string;
  state: State;
  mark: Mark;
  number: { value: number; unit: string } | null;
  places: Place[];
  audience: string | null;
  abroad: Place[];
  steps: Step[];
  follows: string | null;
  total: { what: TotalKind; count: number } | null;
  road: { ends: string[]; line: LngLat[] } | null;
  detour: Detour | null;
}
