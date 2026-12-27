import { useCallback, useEffect, useRef, useState } from 'react';
import { castName } from '../cast';
import { RIVALS, outcomeFor } from '../duelMatch';
import { playSound } from '../gameSounds';
import { oneOf } from '../microbus/chance';
import { useMatchRecord, type MatchRecord } from '../useMatchRecord';
import { adviceFor, type Advice } from './advice';
import { OFF, caughtBy, type Move, type Side } from './board';
import { callOf, throwDice } from './dice';
import { NEW_HERE, leftAt, readKept, resumed, writeKept, type Kept, type Watchers } from './kept';
import { canUndo, isFinished, newMatch, nextGame, offered, passed, played, thrown, tossed, undone, type Match } from './match';
import { LEVELS, moveName, turnName } from './names';
import { chosenTurn } from './players';
import { remarksOn, type Remark } from './remarks';
import { WATCHER_NAMES } from './talk';
import { useTalk, type Said } from './useTalk';

/** The café from its door, how to play, the board, and the bill. */
export type Screen = 'door' | 'how' | 'table' | 'bill';

/** Milliseconds at the middle pace. */
const MS = { dice: 1_150, tossed: 1_500, pickUp: 700, think: 450, step: 520, stuck: 2_300, pass: 500, takeBack: 1_600, won: 2_400, patience: 22_000 };

const newWatchers = (): Watchers => ({ knower: oneOf([0, 1] as const), heeded: [0, 0] });

/** The sound of a checker set down, by what it does there. */
function soundOf({ board, turn }: Match, { to, die }: Move): void {
  const pan = turn === 0 ? 0.2 : -0.2;
  const caught = caughtBy(board, turn, to);
  if (caught) playSound(caught === 'held' ? 'latch' : 'knock', { pan });
  else if (to === OFF) playSound('off', { value: board.at[turn][OFF] + 1, pan });
  else playSound('checker', { force: die / 6, pan });
}

export interface TawlaTable {
  screen: Screen;
  kept: Kept;
  keep: (part: Partial<Kept>) => void;
  match: Match;
  watchers: Watchers;
  /** The portrait across the board; null between two friends. */
  face: number | null;
  names: readonly [string, string];
  said: Said | null;
  advice: Advice | null;
  /** The dice have stopped rolling. */
  settled: boolean;
  /** What whoever is at this device may play now. */
  moves: readonly Move[];
  /** Whoever is at this device is to throw. */
  mayThrow: boolean;
  mayUndo: boolean;
  /** The game is over, and there has been time to see how. */
  closed: boolean;
  record: MatchRecord;
  announcement: string;
  /** From the door to the board, with a new match or the one that waits. */
  sit: (goOn: boolean) => void;
  understood: () => void;
  throwNow: () => void;
  play: (moves: readonly Move[]) => void;
  takeBack: () => void;
  ask: () => void;
  heed: (who: Side) => void;
  nextOne: () => void;
  leave: () => void;
}

/** «طاولة الزهر» on this device: the café, the match, and how long everything in it takes. */
export function useTawla(): TawlaTable {
  const [screen, setScreen] = useState<Screen>('door');
  const [kept, setKept] = useState<Kept>(NEW_HERE);
  const [match, setMatch] = useState<Match>(() => newMatch(NEW_HERE.kind));
  const [watchers, setWatchers] = useState<Watchers>({ knower: 0, heeded: [0, 0] });
  /** Moves that play by themselves, one after the other. */
  const [queue, setQueue] = useState<readonly Move[]>([]);
  const [advice, setAdvice] = useState<Advice | null>(null);
  /** The last throw that has stopped rolling, and the last game that may be cleared away. */
  const [stopped, setStopped] = useState(0);
  const [cleared, setCleared] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [record, finish] = useMatchRecord('tawla');

  const friends = kept.mode === 'friend';
  const face = friends ? null : RIVALS[kept.rival];
  const names: readonly [string, string] = face === null ? ['الأبيض', 'الأسود'] : ['أنت', castName(face)];
  const { said, say } = useTalk(face);
  const pace = friends ? 1 : LEVELS[kept.level].pace;
  const { phase, turn, throws, games } = match;
  const theirs = !friends && turn === 1;
  const settled = stopped === throws;
  const mine = screen === 'table' && settled && !theirs && queue.length === 0;

  useEffect(() => setKept(readKept()), []);

  const keep = useCallback((part: Partial<Kept>) => {
    setKept((now) => {
      const next = { ...now, ...part };
      writeKept(next);
      return next;
    });
  }, []);

  // A match is kept at every throw and at the end of every game, for whoever closes the page and comes back.
  useEffect(() => {
    const { phase: now } = match;
    if (screen === 'table' && (now === 'start' || now === 'throw' || now === 'over')) keep({ waiting: leftAt(match, watchers) });
  }, [screen, match, watchers, keep]);

  /** The match goes on, and the café has its say. */
  const go = useCallback(
    (next: Match, more: readonly Remark[] = []) => {
      setAdvice(null);
      setMatch(next);
      say([...more, ...remarksOn(match, next, watchers.knower)]);
    },
    [match, say, watchers.knower],
  );

  const throwNow = useCallback(() => {
    const dice = throwDice();
    playSound('bones', { pan: turn === 0 ? 0.4 : -0.4 });
    if (phase === 'start') {
      setMatch(tossed(match, dice));
      const [first, second] = dice;
      setAnnouncement(first === second ? `${first} و${second}: تعادل، كمان مرة.` : `${first} و${second}: البداية ${first > second ? names[0] : names[1]}.`);
      return;
    }
    const next = thrown(match, dice);
    go(next);
    setAnnouncement(`${names[turn]}: ${callOf(dice)}، ${dice[0]} و${dice[1]}.${next.phase === 'stuck' ? ' ما في مطرح!' : ''}`);
  }, [go, match, names, phase, turn]);

  const playOne = useCallback(
    (move: Move) => {
      soundOf(match, move);
      const next = played(match, move);
      go(next);
      const { won } = next;
      setAnnouncement(`${names[turn]}: ${moveName(move, turn, friends ? turn : 0)}.${won ? ` الدور ${names[won.by]}${won.points === 2 ? '، مارس' : ''}.` : ''}`);
      if (!won) return;
      playSound(friends || won.by === 0 ? 'win' : 'loss');
      if (!friends && isFinished(next)) finish(outcomeFor<Side>(won.by, 0));
    },
    [finish, friends, go, match, names, turn],
  );

  // Whatever happens by itself, each a moment after the last.
  useEffect(() => {
    if (screen !== 'table') return;
    const beat = ((): { ms: number; run: () => void } | null => {
      if (!settled) return { ms: MS.dice, run: () => setStopped(throws) };
      if (phase === 'over') return cleared === games ? null : { ms: MS.won, run: () => setCleared(games) };
      if (phase === 'stuck') return { ms: MS.stuck * pace, run: () => go(passed(match)) };
      if (phase === 'played') return { ms: (theirs ? MS.pass : MS.takeBack) * pace, run: () => go(passed(match)) };
      if (queue.length > 0) return { ms: MS.step * pace, run: () => (setQueue(queue.slice(1)), playOne(queue[0])) };
      if (!theirs) return null;
      if (phase === 'throw') return { ms: (match.toss ? MS.tossed : MS.pickUp) * pace, run: throwNow };
      if (phase === 'move') return { ms: MS.think * pace, run: () => setQueue(chosenTurn(match.board, 1, match.left, kept.level)?.moves ?? []) };
      return null;
    })();
    if (!beat) return;
    const timer = window.setTimeout(beat.run, beat.ms);
    return () => window.clearTimeout(timer);
  }, [cleared, games, go, kept.level, match, pace, phase, playOne, queue, screen, settled, theirs, throwNow, throws]);

  // Somebody across gets tired of waiting, once a turn.
  const waited = mine && !friends && (phase === 'throw' || phase === 'move') ? throws + (phase === 'move' ? 0.5 : 0) : null;
  const latest = useRef(say);
  useEffect(() => {
    latest.current = say;
  });
  useEffect(() => {
    if (waited === null) return;
    const timer = window.setTimeout(() => latest.current([{ words: { who: 'rival', moment: 'waiting' }, chance: 1 }]), MS.patience);
    return () => window.clearTimeout(timer);
  }, [waited]);

  const begin = (next: Match, who: Watchers): void => {
    setMatch(next);
    setWatchers(who);
    setQueue([]);
    setAdvice(null);
    setStopped(next.throws);
    setCleared(next.games);
    setScreen('table');
    playSound('open');
    if (!friends) say([{ words: { who: 'rival', moment: 'hello' }, chance: 1 }]);
  };

  const play = (moves: readonly Move[]): void => {
    if (moves.length === 0) return;
    setQueue(moves.slice(1));
    playOne(moves[0]);
  };

  return {
    screen,
    kept,
    keep,
    match,
    watchers,
    face,
    names,
    said,
    advice,
    settled,
    moves: mine ? offered(match) : [],
    mayThrow: mine && (phase === 'throw' || phase === 'start'),
    mayUndo: mine && canUndo(match),
    closed: phase === 'over' && cleared === games,
    record,
    announcement,
    sit: (goOn) => {
      if (goOn && kept.waiting) {
        keep({ kind: kept.waiting.kind });
        begin(resumed(kept.waiting), kept.waiting);
      } else if (kept.taught) begin(newMatch(kept.kind), newWatchers());
      else {
        playSound('page');
        setScreen('how');
      }
    },
    understood: () => {
      keep({ taught: true });
      begin(newMatch(kept.kind), newWatchers());
    },
    throwNow: () => mine && throwNow(),
    play,
    takeBack: () => {
      playSound('undo');
      go(undone(match));
      setAnnouncement('رجعت الحركة الأخيرة.');
    },
    ask: () => {
      const next = advice ? null : adviceFor(match.board, turn, match.left, watchers.knower);
      setAdvice(next);
      if (!next) return;
      playSound('page');
      setAnnouncement(WATCHER_NAMES.map((name, i) => `${name}: ${turnName(next[i].moves, turn)}.`).join(' '));
      const who = oneOf([0, 1] as const);
      say([{ words: { who, moment: next[0] === next[1] ? 'agree' : 'advice' }, chance: 1 }]);
    },
    heed: (who) => {
      if (!advice) return;
      const { moves } = advice[who];
      if (advice[0] !== advice[1]) {
        setWatchers((now) => ({ ...now, heeded: who === 0 ? [now.heeded[0] + 1, now.heeded[1]] : [now.heeded[0], now.heeded[1] + 1] }));
        say([{ words: oneOf([{ who, moment: 'heeded' }, { who: who === 0 ? 1 : 0, moment: 'slighted' }] as const), chance: 1 }]);
      }
      play(moves);
    },
    nextOne: () => {
      if (isFinished(match)) {
        setScreen('bill');
        const { knower } = watchers;
        say([{ words: { who: knower, moment: 'revealed' }, chance: 1 }]);
      } else {
        playSound('open');
        setMatch(nextGame(match));
      }
    },
    leave: () => {
      setScreen('door');
      setQueue([]);
      setAdvice(null);
    },
  };
}
