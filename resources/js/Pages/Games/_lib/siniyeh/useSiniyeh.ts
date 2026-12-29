import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { damascusDay } from '../daily';
import { mumbled, playSound } from '../gameSounds';
import type { Level } from '../levels';
import { readRecord, readSave, recordResult, writeSave } from '../scores';
import { useStart, type Start } from '../useStart';
import { drop, newRun, phaseOf, type Dropped, type Mode, type Plan, type Run } from './game';
import { readKept, recordKey, writeKept, type Kept } from './kept';
import type { Order } from './orders';
import { planOf } from './today';
import { SIDE, type Kind } from './tray';
import { asksText, boxesText, cheerFor, customerOf, lineOf, tookText } from './words';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The last piece is seen before the end is told. */
const END_MS = 1_100;
/** A customer is glad for this long, and then the next one stands there. */
const GLAD_MS = 2_300;

/** The shutter is up and everybody has come in (`--from` in shop.css). */
const OPEN_MS = 2_200;

/** One of the two places at the counter. */
export interface Seat {
  order: Order;
  /** They have their box and are on their way out. */
  glad: boolean;
}

/** What the last piece did, for the eye: it is drawn once and forgotten. */
export interface Effect {
  key: number;
  dropped: Dropped;
  streak: number;
  cheer: string | null;
}

export interface SiniyehTable {
  start: Start;
  mode: Mode;
  /** Null until the page is open: pieces dealt on the server could not match the ones here. */
  run: Run | null;
  phase: 'playing' | 'stuck' | 'done';
  /** The end is being told. */
  ended: boolean;
  /** Changes with every new tray. */
  match: number;
  /** The opening of this tray is over. */
  opened: boolean;
  best: number;
  newBest: boolean;
  seats: readonly Seat[];
  effect: Effect | null;
  announcement: string;
  canUndo: boolean;
  /** Put a piece of the shelf down; false where it does not fit. */
  put: (slot: number, at: number) => boolean;
  undo: () => void;
  /** An empty tray, played the same way or another. */
  fresh: (level?: Level) => void;
  setMode: (mode: Mode) => void;
}

/** The places of those who have left go to customers who are not on the screen yet. */
const seated = (seats: readonly Seat[], orders: readonly Order[], left: readonly number[]): Seat[] => {
  const waiting = orders.filter(({ id }) => !seats.some((seat) => seat.order.id === id));
  return seats.flatMap((seat) => {
    if (!left.includes(seat.order.id)) return [seat];
    const next = waiting.shift();
    return next ? [{ order: next, glad: false }] : [];
  });
};

function told(dropped: Dropped, run: Run): string {
  const parts = [
    dropped.lines.length > 0 ? `اكتمل ${boxesText(dropped.lines.length)}` : 'نزلت القطعة',
    ...dropped.given.map(({ order }) => tookText(order.who)),
    dropped.swept ? 'فضيت الصينية' : '',
    `النقاط ${run.score}`,
    dropped.dealt ? 'إجت تلات قطع جديدة' : '',
    ...run.orders.filter(({ id }) => id >= run.served + run.orders.length - dropped.given.length).map(({ who, want }) => asksText(who, want)),
  ];
  return parts.filter(Boolean).join('، ');
}

/** «صينية الحلو» on this device: the tray, the shelf, who waits, one step back and what is kept. */
export function useSiniyeh(): SiniyehTable {
  const start = useStart('siniyeh');
  const [kept, setKept] = useState<Kept | null>(null);
  const [before, setBefore] = useState<Run | null>(null);
  const [match, setMatch] = useState(0);
  const [best, setBest] = useState(0);
  const [bestAtStart, setBestAtStart] = useState(0);
  const [seats, setSeats] = useState<readonly Seat[]>([]);
  const [effect, setEffect] = useState<Effect | null>(null);
  const [ended, setEnded] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const plan = useRef<Plan | null>(null);

  const mode = kept?.mode ?? 'shop';
  const run = kept?.runs[mode] ?? null;
  const planFor = (now: Kept): Plan | undefined => (now.mode === 'today' ? (plan.current ??= planOf(now.day)) : undefined);

  /** A tray on the table: one that waited, or a new one. */
  const lay = useCallback((from: Kept, level: Level, begin: boolean) => {
    const day = damascusDay();
    const { today: _yesterday, ...others } = from.runs;
    if (from.day !== day) plan.current = null;
    const now: Kept = from.day === day ? from : { ...from, day, best: 0, runs: others };
    const waiting = begin ? undefined : now.runs[now.mode];
    const next = waiting ?? newRun(now.mode, now.mode === 'today' ? 'medium' : level, Math.floor(Math.random() * 2_147_483_647), planFor(now));
    const record = now.mode === 'today' ? now.best : readRecord(recordKey(now.mode, next.level));
    setKept({ ...now, runs: { ...now.runs, [now.mode]: next } });
    setBest(record);
    // The record of a tray that goes on may be its own.
    setBestAtStart(record > next.score ? record : 0);
    setBefore(null);
    setEffect(null);
    setSeats(next.orders.map((order) => ({ order, glad: false })));
    setMatch((count) => count + 1);
    setAnnouncement('');
  }, []);

  const { held, level, setLevel } = start;
  // Before the first paint, so a tray that waited does not flash in after an empty one.
  useIsoLayoutEffect(() => {
    const today = damascusDay();
    const now = readKept(readSave('siniyeh'), today);
    const asked = new URLSearchParams(window.location.search).has('today');
    lay(asked ? { ...now, mode: 'today' } : now, 'medium', false);
  }, [lay]);

  // The level of this device is known a moment later; a tray nobody has touched takes it.
  useEffect(() => {
    if (kept && run && mode !== 'today' && run.score === 0 && run.level !== level) lay(kept, level, true);
  }, [kept, run, mode, level, lay]);

  useEffect(() => {
    if (match > 1 || (match === 1 && !held)) playSound('open');
  }, [match, held]);

  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => setOpened(match), OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [match, held]);

  const phase = run ? phaseOf(run) : 'playing';

  useEffect(() => {
    if (!kept) return;
    // A tray that is over does not wait for anybody.
    const { [kept.mode]: last, ...others } = kept.runs;
    const over = last !== undefined && phaseOf(last) !== 'playing';
    writeSave('siniyeh', writeKept(over ? { ...kept, runs: others } : kept));
  }, [kept]);

  useEffect(() => {
    if (!run || run.score === 0) return;
    if (run.mode !== 'today') return setBest(recordResult(recordKey(run.mode, run.level), run.score, 'higher').record);
    setBest((last) => Math.max(last, run.score));
    setKept((now) => (now && run.score > now.best ? { ...now, best: run.score } : now));
  }, [run]);

  useEffect(() => {
    if (phase === 'playing') return setEnded(false);
    const timer = window.setTimeout(() => setEnded(true), END_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Whoever has their box makes room for the next one, however fast the pieces come.
  const orders = useRef<readonly Order[]>([]);
  useEffect(() => {
    orders.current = run?.orders ?? [];
  }, [run]);
  const goodbyes = useRef<number[]>([]);
  const stay = useCallback((): void => {
    goodbyes.current.forEach((timer) => window.clearTimeout(timer));
    goodbyes.current = [];
  }, []);
  useEffect(() => stay, [match, stay]);
  const sayGoodbye = (who: number, served: readonly number[]): void => {
    goodbyes.current = [
      window.setTimeout(() => mumbled(who, lineOf(customerOf(who).thanks, who), 0), 420),
      ...goodbyes.current,
      window.setTimeout(() => {
        setSeats((now) => seated(now, orders.current, served));
        playSound('door');
      }, GLAD_MS),
    ];
  };

  const put = (slot: number, at: number): boolean => {
    if (!kept || !run || held || phase !== 'playing') return false;
    const result = drop(run, slot, at, { plan: planFor(kept), seen: seats.filter(({ glad }) => !glad).map(({ order }) => order.id) });
    if (!result) {
      playSound('pass');
      return false;
    }
    const { run: next, dropped } = result;
    setKept({ ...kept, runs: { ...kept.runs, [mode]: next } });
    setBefore(run);
    setEffect((last) => ({ key: (last?.key ?? 0) + 1, dropped, streak: next.streak, cheer: dropped.swept ? 'صينية متل المراية!' : dropped.lines.length > 0 ? cheerFor(next.streak) : null }));
    setAnnouncement(told(dropped, next));

    const pan = ((at % SIDE) - 3.5) / 5;
    playSound('lay', { value: dropped.cells.length, pan });
    if (dropped.lines.length > 0) playSound('cut', { value: next.streak, force: dropped.lines.length > 1 ? 1 : 0, pan });
    if (dropped.given.length > 0) {
      playSound('sold', { value: dropped.given.length });
      setSeats((now) => now.map((seat) => (dropped.given.some(({ order }) => order.id === seat.order.id) ? { ...seat, glad: true } : seat)));
      sayGoodbye(dropped.given[0].order.who, dropped.given.map(({ order }) => order.id));
    }
    return true;
  };

  const undo = (): void => {
    if (!kept || !before) return;
    stay();
    setKept({ ...kept, runs: { ...kept.runs, [mode]: before } });
    setBefore(null);
    setEffect(null);
    setSeats(before.orders.map((order) => ({ order, glad: false })));
    setAnnouncement(`رجعت القطعة، النقاط ${before.score}`);
    playSound('undo');
  };

  return {
    start,
    mode,
    run,
    phase,
    ended,
    match,
    opened: opened === match,
    best,
    newBest: (run?.score ?? 0) > bestAtStart,
    seats,
    effect,
    announcement,
    // The tray of the day is the same for everybody, so nothing is taken back on it.
    canUndo: before !== null && mode !== 'today',
    put,
    undo,
    fresh: (next = run?.level ?? level) => {
      if (!kept) return;
      if (next !== level && mode !== 'today') setLevel(next);
      lay(kept, next, true);
    },
    setMode: (next) => {
      if (kept && next !== mode) lay({ ...kept, mode: next }, level, false);
    },
  };
}

/** What a full line looks like as it leaves: every cell with when it goes. */
export const leavingOf = ({ gone, lines }: Dropped): { cell: number; kind: Kind; after: number }[] =>
  gone.map(({ cell, kind }) => {
    const [row, col] = [Math.floor(cell / SIDE), cell % SIDE];
    return { cell, kind, after: lines.includes(row) ? col : row };
  });
