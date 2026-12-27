import { clock } from './clock';
import { GAMES_MATCH_KEYS, readRecord, readSave, readStats, type MatchSlug } from './scores';

/** The one thing worth saying about a game on its tile. */
export interface HubFact {
  /** A game that waits to go on, or the reader's best in it. */
  kind: 'going' | 'wins' | 'best' | 'time';
  name: string;
  value?: string;
}

/** A saved run in which something has been done. */
const isGoing = (slug: '2048' | 'solitare' | 'tawla'): boolean => {
  const { score, steps, waiting } = (readSave(slug) ?? {}) as { score?: unknown; steps?: unknown; waiting?: unknown };
  return (typeof score === 'number' && score > 0) || (Array.isArray(steps) && steps.length > 0) || Boolean(waiting);
};

const GOING: HubFact = { kind: 'going', name: 'تكملة' };

/** What this device knows about each game, by its slug. A game nothing is known about is left out. */
export function readHubFacts(): Partial<Record<string, HubFact>> {
  const facts: Partial<Record<string, HubFact>> = {};
  for (const slug of Object.keys(GAMES_MATCH_KEYS) as MatchSlug[]) {
    const { wins } = readStats(slug);
    if (wins > 0) facts[slug] = { kind: 'wins', name: 'مرات الفوز: ', value: String(wins) };
  }
  const best = readRecord('2048');
  const time = readRecord('solitare');
  const riders = Math.max(readRecord('microbus-0'), readRecord('microbus-1'), readRecord('microbus-2'));
  if (riders > 0) facts.microbus = { kind: 'best', name: 'أكتر ركّاب: ', value: String(riders) };
  const jobs = Math.max(readRecord('kahraba-0'), readRecord('kahraba-1'), readRecord('kahraba-2'));
  if (jobs > 0) facts.kahraba = { kind: 'best', name: 'أكتر شغلات: ', value: String(jobs) };
  if (best > 0) facts[2048] = { kind: 'best', name: 'أعلى نقاط: ', value: String(best) };
  if (time > 0) facts.solitare = { kind: 'time', name: 'أفضل وقت: ', value: clock(time) };
  if (isGoing('2048')) facts[2048] = GOING;
  if (isGoing('solitare')) facts.solitare = GOING;
  if (isGoing('tawla')) facts.tawla = GOING;
  return facts;
}
