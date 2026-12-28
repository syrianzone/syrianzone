import { useCallback, useEffect, useRef, useState } from 'react';
import { playWords } from './gameSounds';
import { readHeard, writeHeard } from './scores';
import { FULL_TABLE, pickLine, type Heard, type Line, type Talk } from './voices';

/** The table is quiet at least this long between two lines, unless something certain happened. */
const QUIET_MS = 7_000;

/** How long a line stands by whoever said it: long enough to read. */
const lineMs = (text: string): number => Math.max(2_600, 1_400 + text.length * 80);

/** A line in the air, with a key that changes every time and how long it stands. */
interface Spoken extends Line {
  /** Whose words they are: somebody else may be called to the seat while they stand. */
  who: number;
  key: number;
  ms: number;
  /** Said about the end of the match, not during play. */
  last: boolean;
}

/** What a seat needs to draw the line beside whoever said it. */
export type Says = Pick<Spoken, 'text' | 'key' | 'ms'>;

/** The line with whose it is and how they take it, for the end of a match. */
export type LastWord = Pick<Spoken, 'seat' | 'text' | 'key' | 'sour'>;

interface Banter {
  /** Said during play. */
  line: Spoken | null;
  /** Said about the end of the match. */
  lastWord: Spoken | null;
  /** Offer moments to talk about, the most telling first; `last` once the match is over, which ends any other talk. */
  say: (talks: readonly Talk[], last?: boolean) => void;
}

const spoken = (line: Line, last: boolean, cast: readonly number[]): Spoken => ({ ...line, who: cast[line.seat], key: Date.now(), ms: lineMs(line.text), last });

/** The line, as long as whoever said it still sits there. */
export const saidHere = <T extends Pick<Spoken, 'seat' | 'who'>>(line: T | null, cast: readonly number[]): T | null => (line && cast[line.seat] === line.who ? line : null);

/** Lets the computer players talk: one line at a time, not at every card, and none twice in a match. `cast` says who has each seat. */
export function useBanter(cast: readonly number[] = FULL_TABLE): Banter {
  const [line, setLine] = useState<Spoken | null>(null);
  const quietUntil = useRef(0);
  const heard = useRef<Heard | null>(null);
  const table = useRef(cast);
  useEffect(() => {
    table.current = cast;
  });

  const say = useCallback((talks: readonly Talk[], last = false) => {
    const now = Date.now();
    const before = heard.current ?? readHeard();
    const next = pickLine(now < quietUntil.current ? talks.filter((talk) => talk.chance === 1) : talks, before, now, table.current);
    if (!next) {
      if (last) setLine(null);
      return;
    }
    quietUntil.current = now + QUIET_MS;
    heard.current = { ...before, [next.text]: now };
    writeHeard(heard.current);
    setLine(spoken(next, last, table.current));
  }, []);

  useEffect(() => {
    if (!line) return;
    // The end of a match has its own tune.
    if (!line.last) playWords(table.current[line.seat], line.text, line.seat);
    const timer = window.setTimeout(() => setLine(line.answer ? spoken(line.answer, line.last, table.current) : null), line.ms);
    return () => window.clearTimeout(timer);
  }, [line]);

  const here = saidHere(line, cast);
  return { line: here?.last ? null : here, lastWord: here?.last ? here : null, say };
}

/** How long the reader may think before somebody says something. */
const PATIENCE_MS = 16_000;

/** The two players beside the reader. */
const BESIDE = [1, 3];

/** Somebody at the table hurries the reader, once a turn. */
export function useImpatience(theirTurn: boolean, say: Banter['say'], seats: readonly number[] = BESIDE, patience = PATIENCE_MS): void {
  const waiting = useRef(seats);
  useEffect(() => {
    waiting.current = seats;
  });
  useEffect(() => {
    if (!theirTurn) return;
    const timer = window.setTimeout(() => {
      const { current } = waiting;
      say([{ seat: current[Math.floor(Math.random() * current.length)], moment: 'waiting', chance: 1 }]);
    }, patience);
    return () => window.clearTimeout(timer);
  }, [theirTurn, say, patience]);
}
