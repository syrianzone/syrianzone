import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Move } from 'chess.js';
import { confirmDialog } from '@/Lib/confirm';
import { useComputerMove } from '../_components/useComputerMove';
import { describeMove, other, outcomeText, replay, type Colour, type Outcome } from './chess';
import { chooseMove } from './chessAi';
import { playMove } from './chessSounds';
import { playSound } from './gameSounds';
import { castName } from './cast';
import { chessTalk } from './chessTalk';
import { RIVALS, chooseRival, newSitting, nextSitting, outcomeFor, withResult, type DuelMode, type Sitting } from './duelMatch';
import { useBanter, useImpatience, type LastWord } from './useBanter';
import { useMatchRecord, type MatchRecord } from './useMatchRecord';
import { useStart, type Start } from './useStart';

/** The last move and the fallen king are seen this long before the result covers the board. */
const LOOK_MS = 1_900;

/** A move in chess takes longer than one at the card table. */
const PATIENCE_MS = 60_000;

/** The reader's place in the cast of a table of two is the first. */
const RIVAL_SEAT = [1];

const confirmNew = (): Promise<boolean> =>
  confirmDialog({
    title: 'بدء لعبة جديدة؟',
    description: 'ستضيع اللعبة الحالية.',
    confirmText: 'لعبة جديدة',
    cancelText: 'متابعة اللعبة',
    destructive: true,
  });

export interface ChessTable {
  /** Which game of this visit, so that a new one sets up its own board. */
  match: number;
  history: readonly Move[];
  fen: string;
  turn: Colour;
  check: boolean;
  outcome: Outcome | null;
  sitting: Sitting<Colour>;
  /** The portrait across the board, against the computer. */
  face: number;
  start: Start;
  /** The side at the reader's end. */
  orientation: Colour;
  flip: () => void;
  /** The result may cover the board. */
  ended: boolean;
  canMove: boolean;
  canUndo: boolean;
  line: (LastWord & { ms: number }) | null;
  lastWord: LastWord | null;
  record: MatchRecord;
  announcement: string;
  move: (uci: string) => void;
  takeBack: () => void;
  /** Play against this one of the three. */
  choose: (rival: number) => void;
  /** Another game, or the same page played another way. */
  startOver: (mode?: DuelMode) => Promise<void>;
}

/** Chess on this device: against one of the three computer players, or between two friends. */
export function useChess(): ChessTable {
  const [moves, setMoves] = useState<readonly string[]>([]);
  const [match, setMatch] = useState(0);
  const [sitting, setSitting] = useState<Sitting<Colour>>(() => newSitting<Colour>('w'));
  const start = useStart('chess');
  const [flipped, setFlipped] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [record, finish] = useMatchRecord('chess');
  const { mode, human, rival } = sitting;
  const face = RIVALS[rival];
  const { line, lastWord, say } = useBanter([0, face]);

  const { chess, history, outcome } = useMemo(() => replay(moves), [moves]);
  const turn = chess.turn();
  const computerTurn = mode === 'computer' && !outcome && turn !== human;
  const canMove = !outcome && !computerTurn;

  /** The game whose result may cover the board. */
  const [seen, setSeen] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (!outcome) return;
    const timer = window.setTimeout(() => setSeen(moves), LOOK_MS);
    return () => window.clearTimeout(timer);
  }, [moves, outcome]);

  /** Whoever sits down across says hello, and again at every new game, when the reader changes sides. */
  useEffect(() => {
    if (mode === 'computer') say(chessTalk(undefined, null, human));
  }, [mode, human, rival, say]);
  useImpatience(mode === 'computer' && canMove && !start.held, say, RIVAL_SEAT, PATIENCE_MS);

  const near = mode === 'computer' ? human : 'w';
  const orientation = flipped ? other(near) : near;
  const advance = (uci: string): void => {
    const next = replay([...moves, uci]);
    const played = next.history.at(-1);
    if (next.illegalAt !== null || !played) return;
    playMove(played, orientation);
    setMoves([...moves, uci]);
    setAnnouncement(`${describeMove(played)}${next.outcome ? ` ${outcomeText(next.outcome)}` : ''}`);
    if (mode === 'computer') say(chessTalk(played, next.outcome, human), next.outcome !== null);
    if (!next.outcome) return;
    const { winner } = next.outcome;
    setSitting((now) => withResult(now, winner, 'w'));
    if (mode === 'computer') finish(outcomeFor(next.outcome.winner, human));
  };

  useComputerMove(computerTurn && !start.held ? moves : null, () => {
    const uci = chooseMove(chess.fen(), start.level);
    if (uci) advance(uci);
  });

  const startOver = useCallback(
    async (next: DuelMode = mode): Promise<void> => {
      if (moves.length > 0 && !outcome && !(await confirmNew())) return;
      if (next !== mode) setSitting(newSitting<Colour>('w', next));
      // A board nobody has touched yet is the same game.
      else if (moves.length > 0) setSitting(nextSitting(sitting, outcome ? outcome.winner : undefined, other(human)));
      if (next !== mode || moves.length > 0) setMatch((count) => count + 1);
      setMoves([]);
      setFlipped(false);
      setAnnouncement('بدأت لعبة جديدة.');
    },
    [human, mode, moves.length, outcome, sitting],
  );

  const choose = (next: number): void => {
    if (outcome) void startOver();
    setSitting((now) => chooseRival(now, next));
    setAnnouncement(`${outcome ? 'بدأت لعبة جديدة. ' : ''}مقابلك ${castName(RIVALS[next])}.`);
  };

  const takeBack = (): void => {
    let next = moves.slice(0, -1);
    // Against the computer, back to the reader's own turn.
    while (mode === 'computer' && next.length > 0 && replay(next).chess.turn() !== human) next = next.slice(0, -1);
    setMoves(next);
    playSound('undo');
    setAnnouncement('رجعت النقلة الأخيرة.');
    if (mode === 'computer') say([{ seat: 1, moment: 'takenBack', chance: 0.7 }]);
  };

  const flip = useCallback(() => setFlipped((was) => !was), []);
  return {
    match,
    history,
    fen: chess.fen(),
    turn,
    check: chess.inCheck(),
    outcome,
    sitting,
    face,
    start,
    orientation,
    flip,
    ended: outcome !== null && seen === moves,
    canMove,
    // The reader's own first move: the first of the game, or the second.
    canUndo: !outcome && moves.length >= (mode === 'computer' && human === 'b' ? 2 : 1),
    // Said over the board first, then beside the result.
    line: mode === 'computer' ? (line ?? lastWord) : null,
    lastWord,
    record,
    announcement,
    move: (uci) => canMove && advance(uci),
    takeBack,
    choose,
    startOver,
  };
}
