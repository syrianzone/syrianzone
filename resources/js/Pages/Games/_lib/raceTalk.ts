import { KITCHEN, throwsAgain, unitOf } from './barsis';
import { HOME, PIECES, lostToSixes } from './ludo';
import { thrown } from './raceMotion';
import { isBarsis, type RaceState } from './raceText';
import type { Talk } from './voices';

/** Seat 0 is the reader; the computer has the others. */
const HUMAN = 0;

/** What the last action on a race board gives the computer players to talk about. */
export function raceTalk(state: RaceState): Talk[] {
  const { last, players } = state;
  if (!last) return players === 4 && isBarsis(state) ? [{ seat: 2, moment: 'hello', chance: 1 }] : [];
  const { seat } = last;
  const throws = thrown(state);
  if (throws) {
    if (seat === HUMAN) return [];
    if (isBarsis(state)) return throws.some(throwsAgain) ? [{ seat, moment: 'bigThrow', chance: 0.5 }] : [];
    return throws[0] === 6 && !lostToSixes(state) ? [{ seat, moment: 'six', chance: 0.25 }] : [];
  }
  const victims = [...new Set((last.captured ?? []).map((piece) => Math.floor(piece / PIECES)))].filter((victim) => victim !== HUMAN);
  if (last.captured?.length) {
    const partner = isBarsis(state) && players === 4 && seat === HUMAN;
    return [
      // The reader's partner is pleased; otherwise whoever took it, then whoever lost it.
      ...(partner ? [{ seat: 2, moment: 'praise' as const, chance: 0.6 }] : []),
      ...(seat !== HUMAN ? [{ seat, moment: 'ate' as const, chance: 0.6 }] : []),
      ...victims.map((victim): Talk => ({ seat: victim, moment: 'eaten', chance: 0.9 })),
    ];
  }
  if (seat === HUMAN || state.phase === 'over') return [];
  if (isBarsis(state)) return last.to === KITCHEN ? [{ seat, moment: 'kitchen', chance: 0.7 }] : [];
  return last.to === HOME ? [{ seat, moment: 'pieceHome', chance: 0.7 }] : [];
}

/** Whether the match went to the reader's side. */
export const readerWon = (state: RaceState): boolean =>
  state.winner !== null && state.winner === (isBarsis(state) ? unitOf(state.players, HUMAN) : HUMAN);

/** Who has the last word: the winner, the reader's partner, or whoever sits next to a reader who won alone. */
export function raceEndTalk(state: RaceState): Talk[] {
  const { winner, players } = state;
  if (winner === null) return [];
  const teams = isBarsis(state) && players === 4;
  if (readerWon(state)) return [{ seat: teams ? 2 : 1, moment: teams ? 'wonTogether' : 'lostMatch', chance: 1 }];
  return [{ seat: teams ? 1 : winner, moment: teams ? 'wonTogether' : 'wonMatch', chance: 1 }];
}
