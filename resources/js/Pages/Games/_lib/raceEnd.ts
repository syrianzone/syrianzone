import type { GameResult } from '../_components/match/ResultCard';
import { bothNames, castName, toName } from './cast';
import { PIECES } from './ludo';
import { readerWon } from './raceTalk';
import { describeRace, homeCounts, isBarsis, type RaceState } from './raceText';
import { raceView } from './raceView';

/** Seat 0 is the reader; the computer has the others. */
const HUMAN = 0;

/** Who sits at a race board against the computer, by seat: whoever is across from the reader is always Makdous. */
export function raceCast(state: RaceState): number[] {
  const { look } = raceView(isBarsis(state) ? 'barsis' : 'ludo', state.players, HUMAN);
  return state.pieces.map((_, seat) => look(seat));
}

/** What the board says once the match is over, and the same match as the reader tells it to a friend. */
export function raceResult(state: RaceState): { title: string; result: Omit<GameResult, 'streak'> } {
  const cast = raceCast(state);
  const homes = homeCounts(state);
  const won = readerWon(state);
  const share = { slug: isBarsis(state) ? 'barsis' : 'ludo', won, question: won ? 'مين بيغلبني؟' : 'مين بياخد بتاري؟' };

  if (isBarsis(state) && state.players === 4) {
    const rivals = bothNames(castName(1), castName(3));
    const total = (seats: number[]): string => `${seats.reduce((sum, seat) => sum + homes[seat], 0)}/${PIECES * 2}`;
    return {
      title: won ? 'فزتم بالمباراة!' : 'خسرتم المباراة',
      result: {
        ...share,
        headline: won ? `غلبنا ${rivals}!` : `غلبونا ${rivals}`,
        sides: [
          { name: `أنا و${castName(2)}`, total: total([0, 2]), faces: [2], mine: true, won },
          { name: rivals, total: total([1, 3]), faces: [1, 3], won: !won },
        ],
      },
    };
  }

  const winner = castName(cast[state.winner ?? HUMAN]);
  return {
    title: won ? 'فزت!' : `الفوز ${toName(winner)}`,
    result: {
      ...share,
      headline: won ? (state.players === 2 ? `غلبت ${castName(cast[1])}!` : 'سبقت الكل!') : `الفوز ${toName(winner)}`,
      sides: cast.map((face, seat) => ({
        name: seat === HUMAN ? 'أنا' : castName(face),
        total: `${homes[seat]}/${PIECES}`,
        faces: seat === HUMAN ? [] : [face],
        mine: seat === HUMAN,
        won: seat === state.winner,
      })),
    },
  };
}

/** What the last action did, for the live region, and once the match is over who won it. */
export function raceNews(prev: RaceState, next: RaceState, names: string[]): string {
  return [describeRace(prev, next, names, HUMAN), next.phase === 'over' ? raceResult(next).title : ''].filter(Boolean).join('، ');
}
