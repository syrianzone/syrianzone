import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TARGET, TRAYS, canMove, highestTile, move, newBoard, restore, snapshot, spawn, type AbsorbedTile, type Direction, type Tile } from './engine2048';
import { playSound } from './gameSounds';
import { slotAt, type Level } from './levels';
import { SEALED } from './palette2048';
import { clearSave, readRecord, readSave, recordResult, writeSave } from './scores';
import { useStart, type Start } from './useStart';

export interface Run {
  /** What it is played in. */
  level: Level;
  tiles: Tile[];
  score: number;
  /** 2048 is made, and the game goes on. */
  past: boolean;
}

export type Stage = 'playing' | 'made' | 'stuck';

/** A move that lands before the next one starts (`--slide` in soap.css). */
const MOVE_GAP_MS = 105;
/** An eaten bar stays until the new one covers it: its slide, and the squash after it. */
const GHOST_MS = 200;
/** The last move is seen before the end is told. */
const END_MS = 1_000;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Unique in this page, which is all a key needs. */
let lastId = 0;
const nextId = (): number => ++lastId;

export function stageOf({ level, tiles, past }: Run): Stage {
  if (!past && highestTile(tiles) >= TARGET) return 'made';
  return canMove(tiles, TRAYS[level]) ? 'playing' : 'stuck';
}

/** The five bars on the shelf: up to 2048 at first, then always one more to make. */
export function shelf(highest: number): number[] {
  const top = highest >= TARGET ? highest * 2 : TARGET;
  return [16, 8, 4, 2, 1].map((share) => top / share);
}

/** A saved game, or null when it is not one that can go on at this level. */
export function readRun(saved: unknown, level: Level = 'medium'): Run | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const { v, tiles, score, keepPlaying } = saved as { v?: unknown; tiles?: unknown; score?: unknown; keepPlaying?: unknown };
  if (v !== 1 || typeof score !== 'number' || !Number.isFinite(score) || score < 0) return null;
  // A tray saved before there were levels is one of the middle level.
  if (((saved as { level?: unknown }).level ?? 'medium') !== level) return null;
  const board = restore(tiles, nextId, TRAYS[level]);
  if (!board || !canMove(board, TRAYS[level])) return null;
  return { level, tiles: board, score: Math.floor(score), past: keepPlaying === true };
}

/** Without what the last move did, so nothing of it is played again. */
const settled = (tiles: Tile[]): Tile[] => tiles.map((tile) => ({ ...tile, fresh: false, merged: false, moved: false }));

export interface SoapTable {
  begins: Start;
  /** Null until the page is open: bars laid on the server could not match the ones here. */
  run: Run | null;
  stage: Stage;
  /** The end is being told. */
  ended: boolean;
  /** Changes with every new game. */
  match: number;
  highest: number;
  best: number;
  newBest: boolean;
  /** Eaten bars, on their way into the ones that ate them. */
  ghosts: AbsorbedTile[];
  gain: { value: number; key: number } | null;
  /** The last push, and whether anything moved. */
  push: { dir: Direction; moved: boolean; key: number } | null;
  /** The bar that is the highest so far, just made. */
  sealed: number | null;
  announcement: string;
  canUndo: boolean;
  request: (dir: Direction) => void;
  undo: () => void;
  start: () => void;
  goOn: () => void;
}

/** A game of 2048 on this device: the tray, one step back, the best score, and moves no faster than the eye. */
export function use2048(): SoapTable {
  const begins = useStart('2048');
  const { level } = begins;
  /** The level is known: only then is there a tray to lay. */
  const known = begins.open || !begins.held;
  const [run, setRun] = useState<Run | null>(null);
  const [before, setBefore] = useState<Run | null>(null);
  const [match, setMatch] = useState(0);
  const [best, setBest] = useState(0);
  const [bestAtStart, setBestAtStart] = useState(0);
  const [ghosts, setGhosts] = useState<AbsorbedTile[]>([]);
  const [gain, setGain] = useState<SoapTable['gain']>(null);
  const [push, setPush] = useState<SoapTable['push']>(null);
  const [sealed, setSealed] = useState<number | null>(null);
  const [ended, setEnded] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  /** The tray as the handlers see it, so two moves in one frame cannot both use the old one. */
  const current = useRef<Run | null>(null);
  const lastMoveAt = useRef(0);
  const queued = useRef<{ dir: Direction; timer: number } | null>(null);

  /** The tray without a trace of the last move; one that still waits belongs to the old tray. */
  const lay = useCallback((next: Run) => {
    if (queued.current) window.clearTimeout(queued.current.timer);
    queued.current = null;
    current.current = next;
    setRun(next);
    setBefore(null);
    setGhosts([]);
    setGain(null);
    setSealed(null);
    setAnnouncement('');
  }, []);

  const start = useCallback(() => {
    const record = readRecord(slotAt('2048', level));
    setBest(record);
    setBestAtStart(record);
    setMatch((count) => count + 1);
    lay({ level, tiles: newBoard(nextId, Math.random, TRAYS[level]), score: 0, past: false });
  }, [lay, level]);

  // Not with the tray: only now are the sounds those of 2048, and the page before it is done with its own.
  useEffect(() => {
    if (match > 0) playSound('open');
  }, [match]);

  // Before the first paint, so a saved tray does not flash in after an empty one.
  useIsoLayoutEffect(() => {
    if (!known) return;
    const record = readRecord(slotAt('2048', level));
    setBest(record);
    const saved = readRun(readSave(slotAt('2048', level)), level);
    if (!saved) return start();
    // The record of a game that goes on may be its own.
    setBestAtStart(record > saved.score ? record : 0);
    lay(saved);
  }, [known, level, lay, start]);

  const stage = run ? stageOf(run) : 'playing';

  useEffect(() => {
    if (!run) return;
    const slot = slotAt('2048', run.level);
    if (stage === 'stuck') clearSave(slot);
    else writeSave(slot, { v: 1, level: run.level, tiles: snapshot(run.tiles), score: run.score, keepPlaying: run.past });
    if (run.score > 0) setBest(recordResult(slot, run.score, 'higher').record);
  }, [run, stage]);

  useEffect(() => {
    if (stage === 'playing') return setEnded(false);
    const timer = window.setTimeout(() => setEnded(true), END_MS);
    return () => window.clearTimeout(timer);
  }, [stage]);

  useEffect(() => {
    if (ghosts.length === 0) return;
    const timer = window.setTimeout(() => setGhosts([]), GHOST_MS);
    return () => window.clearTimeout(timer);
  }, [ghosts]);

  const play = useCallback((dir: Direction) => {
    const now = current.current;
    if (!now || stageOf(now) !== 'playing') return;
    const tray = TRAYS[now.level];
    const { tiles, absorbed, moved, gained } = move(now.tiles, dir, tray);
    setPush((last) => ({ dir, moved, key: (last?.key ?? 0) + 1 }));
    if (!moved) {
      playSound('pass');
      return;
    }
    const next = { ...now, tiles: spawn(tiles, nextId, Math.random, tray), score: now.score + gained };
    current.current = next;
    setRun(next);
    setBefore(now);
    setGhosts(absorbed);

    const [top] = tiles.filter((tile) => tile.merged).sort((a, b) => b.value - a.value);
    if (!top) {
      setSealed(null);
      playSound('slide');
      return;
    }
    const highest = top.value >= SEALED && top.value > highestTile(now.tiles);
    setSealed(highest ? top.id : null);
    setGain((last) => ({ value: gained, key: (last?.key ?? 0) + 1 }));
    setAnnouncement(highest ? `صار عندك ${top.value}، النقاط ${next.score}` : `النقاط ${next.score}`);
    playSound(highest ? 'stamp' : 'merge', { value: Math.log2(top.value) - 2, force: absorbed.length > 1 ? 1 : 0, pan: top.col / (tray.size - 1) - 0.5 });
  }, []);

  // One move waits for the last slide to land, and a newer one takes its place:
  // the tray always does what was asked for last, and never blurs.
  const request = useCallback(
    (dir: Direction) => {
      const go = (): void => {
        const asked = queued.current?.dir ?? dir;
        queued.current = null;
        lastMoveAt.current = performance.now();
        play(asked);
      };
      if (queued.current) {
        queued.current.dir = dir;
        return;
      }
      const wait = lastMoveAt.current + MOVE_GAP_MS - performance.now();
      if (wait <= 0) go();
      else queued.current = { dir, timer: window.setTimeout(go, wait) };
    },
    [play],
  );
  useEffect(() => () => window.clearTimeout(queued.current?.timer), []);

  const undo = useCallback(() => {
    if (!before) return;
    lay({ ...before, tiles: settled(before.tiles) });
    setAnnouncement(`رجعت النقلة، النقاط ${before.score}`);
    playSound('undo');
  }, [before, lay]);

  const goOn = useCallback(() => {
    if (current.current) lay({ ...current.current, tiles: settled(current.current.tiles), past: true });
  }, [lay]);

  const score = run?.score ?? 0;
  return {
    begins,
    run,
    stage,
    ended,
    match,
    highest: run ? highestTile(run.tiles) : 0,
    best,
    newBest: score > bestAtStart,
    ghosts,
    gain,
    push,
    sealed,
    announcement,
    canUndo: before !== null,
    request,
    undo,
    start,
    goOn,
  };
}
