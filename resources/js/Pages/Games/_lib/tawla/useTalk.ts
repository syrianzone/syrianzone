import { useCallback, useEffect, useRef, useState } from 'react';
import { mumbled } from '../gameSounds';
import { readHeard, writeHeard } from '../scores';
import type { Heard } from '../voices';
import { pickRemark, type Remark } from './remarks';
import { lineFor, type Speaker } from './talk';

export interface Said {
  who: Speaker;
  text: string;
  /** Changes with every line. */
  key: number;
  ms: number;
}

/** Between two lines, unless something certain happened. */
const QUIET_MS = 5_000;
const linesMs = (text: string): number => Math.max(2_400, 1_300 + text.length * 75);

/** The throats of the two watchers, after the four players'. */
const VOICE = { 0: 4, 1: 5 } as const;

/** Lets the café talk: one line in the air at a time, and none twice in a match. `rival` is the portrait across, or null when a friend sits there and talks for themselves. */
export function useTalk(rival: number | null): { said: Said | null; say: (remarks: readonly Remark[]) => void } {
  const [said, setSaid] = useState<Said | null>(null);
  const quietUntil = useRef(0);
  const heard = useRef<Heard | null>(null);

  const say = useCallback(
    (remarks: readonly Remark[]) => {
      const now = Date.now();
      const here = rival === null ? remarks.filter(({ words }) => words.who !== 'rival') : remarks;
      const remark = pickRemark(now < quietUntil.current ? here.filter(({ chance }) => chance === 1) : here);
      if (!remark) return;
      heard.current ??= readHeard();
      const text = lineFor(remark.words, rival ?? 0, heard.current, now);
      if (!text) return;
      quietUntil.current = now + QUIET_MS;
      heard.current = { ...heard.current, [text]: now };
      writeHeard(heard.current);
      setSaid({ who: remark.words.who, text, key: now, ms: linesMs(text) });
    },
    [rival],
  );

  useEffect(() => {
    if (!said) return;
    mumbled(said.who === 'rival' ? (rival ?? 0) : VOICE[said.who], said.text, said.who === 'rival' ? 0 : said.who === 0 ? 0.5 : -0.5);
    const timer = window.setTimeout(() => setSaid(null), said.ms);
    return () => window.clearTimeout(timer);
  }, [said, rival]);

  return { said, say };
}
