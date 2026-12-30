import { useCallback, useEffect, useRef, useState } from 'react';
import { SUITS, SUIT_NAME_AR, cardName, type Card } from '@/Domain/games/cards';
import { damascusDay, readDaily, recordDaily, dailyDeal } from './daily';
import { playSound } from './gameSounds';
import { slotAt, type Level } from './levels';
import { clearSave, readRecord, readSave, recordResult, writeSave } from './scores';
import { bestPlace, canDraw, hintFor, isSettled, isWon, liftable, takeStep, type Deal, type Destination, type Move, type Source, type Step } from './solitaire';
import { DEALS, anyDeal, dealNumbered } from './solitaireDeals';
import { useStart, type Start } from './useStart';

/** One deal and everything done with it. */
interface Run {
  level: Level;
  number: number;
  /** The day it belongs to, for the deal everyone gets that day. */
  day: string | null;
  steps: Step[];
  /** The board after each step, the first one as it was dealt. */
  boards: Deal[];
  seconds: number;
}

export type DealKind = 'any' | 'today';

const SEND_MS = 85;

const begin = (level: Level, number: number, day: string | null): Run => ({ level, number, day, steps: [], boards: [dealNumbered(number, level)], seconds: 0 });
/** Each kind of deal is kept by itself, so going from one to the other loses neither. The deal of the day has no level: it is the same for everybody. */
const slotOf = ({ level, day }: Pick<Run, 'level' | 'day'>) => (day ? 'solitare-today' : slotAt('solitare', level));
const boardOf = (run: Run): Deal => run.boards[run.boards.length - 1];

/** A saved deal, played again step by step; null when anything in it is not a move that could have been made. */
export function resume(saved: unknown, day: string | null, level: Level = 'medium'): Run | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const { number, steps, seconds } = saved as Partial<Run>;
  if (typeof number !== 'number' || !DEALS[level].includes(number) || !Array.isArray(steps) || typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  // Yesterday's deal is no longer today's.
  if ((saved as Partial<Run>).day !== day || ((saved as Partial<Run>).level ?? 'medium') !== level) return null;
  try {
    return steps.reduce<Run>(
      (run, step) => {
        const next = takeStep(boardOf(run), step);
        if (next === boardOf(run)) throw new Error('not a move');
        return { ...run, steps: [...run.steps, step], boards: [...run.boards, next] };
      },
      { ...begin(level, number, day), seconds },
    );
  } catch {
    return null;
  }
}

export interface SolitaireTable {
  begins: Start;
  /** Null until the page is open: a deal drawn on the server could not match the one here. */
  deal: Deal | null;
  /** Changes with every new deal, which is dealt out again. */
  match: number;
  kind: DealKind;
  moves: number;
  seconds: number;
  /** The shortest time on this device, 0 for none. */
  best: number;
  newBest: boolean;
  won: boolean;
  settled: boolean;
  sending: boolean;
  hint: Move | 'draw' | 'none' | null;
  /** A card that was tapped and has nowhere to go; `key` changes when it is tapped again. */
  stuck: { id: string; key: number } | null;
  announcement: string;
  canUndo: boolean;
  /** Days in a row with the deal of the day finished. */
  days: number;
  draw: () => void;
  move: (from: Source, to: Destination) => boolean;
  tap: (from: Source) => void;
  undo: () => void;
  showHint: () => void;
  send: () => void;
  /** Go on with a deal of this kind, or begin one. */
  start: (kind: DealKind) => void;
  /** Begin another deal in place of this one. */
  fresh: () => void;
  again: () => void;
}

/** What a step did, for whoever does not see it. */
function told(before: Deal, step: Step): string {
  if (step === 'send') return '';
  if (step === 'draw') {
    // The last of those drawn lies on top.
    const card = before.stock.at(-Math.min(before.by ?? 1, before.stock.length));
    return card ? `انسحبت ${cardName(card)}` : 'انقلب المخزون من جديد';
  }
  const [card] = liftable(before, step.from) ?? [];
  if (!card) return '';
  return `${cardName(card)} ${step.to.kind === 'foundation' ? `إلى شجرة ${SUIT_NAME_AR[SUITS[step.to.index]]}` : `إلى العمود ${step.to.column + 1}`}`;
}

function soundOf(before: Deal, step: Step, after: Deal): void {
  if (step === 'draw') playSound(before.stock.length > 0 ? 'card' : 'sweep');
  else if (step === 'send' || step.to.kind === 'foundation') {
    const index = after.foundations.findIndex((pile, i) => pile.length > before.foundations[i].length);
    playSound('fruit', { value: after.foundations[index]?.length ?? 0, pan: (index - 1.5) / 2 });
  } else playSound('card', { force: (liftable(before, step.from)?.length ?? 1) > 1 ? 0.5 : 0, pan: (step.to.column - 3) / 4 });
}

/** A game of Klondike on this device: the deal, the way back, the clock, and the deal of the day. */
export function useSolitaire(): SolitaireTable {
  const begins = useStart('solitare');
  const { level } = begins;
  /** The level is known: only then is there a deal to lay out. */
  const known = begins.open || !begins.held;
  const [run, setRun] = useState<Run | null>(null);
  const [match, setMatch] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [days, setDays] = useState(0);
  const [sending, setSending] = useState(false);
  const [hint, setHint] = useState<SolitaireTable['hint']>(null);
  const [stuck, setStuck] = useState<SolitaireTable['stuck']>(null);
  const [announcement, setAnnouncement] = useState('');
  /** The board as the handlers see it, so two taps in one frame cannot both use the old one. */
  const current = useRef<Run | null>(null);
  /** The card tapped last, and where it has been: tapped again, it tries another place. */
  const tapped = useRef<{ id: string; tried: Destination[] } | null>(null);

  const put = useCallback((next: Run) => {
    current.current = next;
    setRun(next);
    setHint(null);
    setStuck(null);
  }, []);

  const deal = useCallback(
    (next: Run) => {
      tapped.current = null;
      setSending(false);
      setNewBest(false);
      setBest(readRecord(slotAt('solitare', next.level)));
      setAnnouncement('');
      setMatch((count) => count + 1);
      put(next);
    },
    [put],
  );

  const fresh = useCallback(() => deal(begin(level, anyDeal(level, current.current?.number), null)), [deal, level]);
  const start = useCallback(
    (kind: DealKind) => {
      const day = kind === 'today' ? damascusDay() : null;
      const of: Pick<Run, 'level' | 'day'> = { level: day ? 'medium' : level, day };
      const saved = resume(readSave(slotOf(of)), day, of.level);
      if (saved) deal(saved);
      else if (day) deal(begin('medium', dailyDeal(day), day));
      else fresh();
    },
    [deal, fresh, level],
  );

  /** The page has laid out its first deal; after that only a change of level lays one out by itself. */
  const opened = useRef(false);
  useEffect(() => {
    if (!known) return;
    // The link on the games page opens the deal of the day.
    start(!opened.current && new URLSearchParams(window.location.search).has('today') ? 'today' : 'any');
    opened.current = true;
    setDays(readDaily().days);
  }, [known, start]);

  const board = run && boardOf(run);
  const won = !!board && isWon(board);
  const begun = !!run && run.steps.length > 0;

  // The clock starts with the first move, and stops while nobody is looking.
  useEffect(() => {
    if (!begun || won) return;
    const timer = window.setInterval(() => {
      if (document.hidden || !current.current) return;
      current.current = { ...current.current, seconds: current.current.seconds + 1 };
      setRun(current.current);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [begun, won, match]);

  useEffect(() => {
    if (!run) return;
    if (won || run.steps.length === 0) clearSave(slotOf(run));
    else writeSave(slotOf(run), { level: run.level, number: run.number, day: run.day, steps: run.steps, seconds: run.seconds });
  }, [run, won]);

  useEffect(() => {
    const done = current.current;
    if (!won || !done) return;
    const result = recordResult(slotAt('solitare', done.level), done.seconds, 'lower');
    setBest(result.record);
    setNewBest(result.improved);
    if (done.day) setDays(recordDaily(done.day, done.seconds).days);
  }, [won]);

  const take = useCallback(
    (step: Step): boolean => {
      const now = current.current;
      if (!now) return false;
      const before = boardOf(now);
      const after = takeStep(before, step);
      if (after === before) return false;
      put({ ...now, steps: [...now.steps, step], boards: [...now.boards, after] });
      soundOf(before, step, after);
      setAnnouncement(told(before, step));
      return true;
    },
    [put],
  );

  const move = useCallback(
    (from: Source, to: Destination): boolean => {
      tapped.current = null;
      return take({ from, to });
    },
    [take],
  );

  const tap = useCallback(
    (from: Source) => {
      const now = current.current;
      const card: Card | undefined = now ? liftable(boardOf(now), from)?.[0] : undefined;
      if (!now || !card) return;
      const tried: Destination[] = tapped.current?.id === card.id ? tapped.current.tried : from.kind === 'waste' ? [] : [from];
      const to = bestPlace(boardOf(now), from, tried);
      if (to && take({ from, to })) {
        tapped.current = { id: card.id, tried: [...tried, to] };
        return;
      }
      setStuck((last) => ({ id: card.id, key: (last?.key ?? 0) + 1 }));
      setAnnouncement(`${cardName(card)} ما إلها مكان الآن`);
      playSound('pass');
    },
    [take],
  );

  const undo = useCallback(() => {
    const now = current.current;
    if (!now || now.steps.length === 0) return;
    tapped.current = null;
    setSending(false);
    put({ ...now, steps: now.steps.slice(0, -1), boards: now.boards.slice(0, -1) });
    setAnnouncement('رجعت النقلة');
    playSound('undo');
  }, [put]);

  const showHint = useCallback(() => {
    if (!current.current) return;
    const found = hintFor(boardOf(current.current));
    setHint(found ?? 'none');
    if (found === null) setAnnouncement('ما في نقلة واضحة');
    else if (found === 'draw') setAnnouncement('اسحب من المخزون');
    else setAnnouncement(told(boardOf(current.current), found));
  }, []);

  // The rest go home one after the other.
  useEffect(() => {
    if (!sending || won) return;
    const timer = window.setInterval(() => take('send'), SEND_MS);
    return () => window.clearInterval(timer);
  }, [sending, won, take]);

  return {
    begins,
    deal: board,
    match,
    kind: run?.day ? 'today' : 'any',
    moves: run?.steps.length ?? 0,
    seconds: run?.seconds ?? 0,
    best,
    newBest,
    won,
    settled: !!board && !won && isSettled(board),
    sending,
    hint,
    stuck,
    announcement,
    canUndo: !!run && run.steps.length > 0 && !won,
    days,
    draw: useCallback(() => {
      tapped.current = null;
      if (current.current && canDraw(boardOf(current.current))) take('draw');
    }, [take]),
    move,
    tap,
    undo,
    showHint,
    send: useCallback(() => setSending(true), []),
    start,
    fresh,
    again: useCallback(() => {
      if (current.current) deal(begin(current.current.level, current.current.number, current.current.day));
    }, [deal]),
  };
}
