import { clock } from './clock';
import { damascusDay } from './daily';
import { readLevel, slotAt } from './levels';
import { GAMES_MATCH_KEYS, readRecord, readSave, readStats, type MatchSlug, type SaveSlug } from './scores';

/** The one thing worth saying about a game on its tile. */
export interface HubFact {
  /** A game that waits to go on, or the reader's best in it. */
  kind: 'going' | 'wins' | 'best' | 'time';
  name: string;
  value?: string;
}

/** A tray of sweets on which something lies, in any of its three ways. */
const isBaking = (): boolean => {
  const { runs, day } = (readSave('siniyeh') ?? {}) as { runs?: Record<string, { score?: unknown }>; day?: unknown };
  // The tray of yesterday is gone.
  return Object.entries(runs ?? {}).some(([mode, { score }]) => typeof score === 'number' && score > 0 && (mode !== 'today' || day === damascusDay()));
};

/** A saved run in which something has been done. */
const isGoing = (slug: SaveSlug): boolean => {
  const { score, steps, waiting } = (readSave(slug) ?? {}) as { score?: unknown; steps?: unknown; waiting?: unknown };
  return (typeof score === 'number' && score > 0) || (Array.isArray(steps) && steps.length > 0) || Boolean(waiting);
};

const SINIYEH_RECORDS = ['siniyeh-shop-easy', 'siniyeh-shop-medium', 'siniyeh-shop-hard', 'siniyeh-classic-easy', 'siniyeh-classic-medium', 'siniyeh-classic-hard'] as const;

const GOING: HubFact = { kind: 'going', name: 'تكملة' };

/** What this device knows about each game, by its slug. A game nothing is known about is left out. */
export function readHubFacts(): Partial<Record<string, HubFact>> {
  const facts: Partial<Record<string, HubFact>> = {};
  for (const slug of Object.keys(GAMES_MATCH_KEYS) as MatchSlug[]) {
    const { wins } = readStats(slug);
    if (wins > 0) facts[slug] = { kind: 'wins', name: 'مرات الفوز: ', value: String(wins) };
  }
  // The level a game opens with is the one to speak of.
  const soap = slotAt('2048', readLevel('2048'));
  const cards = slotAt('solitare', readLevel('solitare'));
  const best = readRecord(soap);
  const time = readRecord(cards);
  const riders = Math.max(readRecord('microbus-0'), readRecord('microbus-1'), readRecord('microbus-2'));
  if (riders > 0) facts.microbus = { kind: 'best', name: 'أكتر ركّاب: ', value: String(riders) };
  const jobs = Math.max(readRecord('kahraba-0'), readRecord('kahraba-1'), readRecord('kahraba-2'));
  if (jobs > 0) facts.kahraba = { kind: 'best', name: 'أكتر شغلات: ', value: String(jobs) };
  const sold = Math.max(...SINIYEH_RECORDS.map(readRecord));
  if (sold > 0) facts.siniyeh = { kind: 'best', name: 'أعلى نقاط: ', value: String(sold) };
  if (best > 0) facts[2048] = { kind: 'best', name: 'أعلى نقاط: ', value: String(best) };
  if (time > 0) facts.solitare = { kind: 'time', name: 'أفضل وقت: ', value: clock(time) };
  if (isGoing(soap)) facts[2048] = GOING;
  if (isGoing(cards)) facts.solitare = GOING;
  if (isGoing('tawla')) facts.tawla = GOING;
  if (isBaking()) facts.siniyeh = GOING;
  return facts;
}
