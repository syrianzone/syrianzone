import { useSyncExternalStore } from 'react';

// Display preferences stay on this device, independent of the game and the site's theme.
export const BOARDS = [
  ['mosaic', 'موزاييك'],
  ['green', 'أخضر'],
  ['brown', 'بني'],
  ['blue', 'أزرق'],
  ['tournament', 'بطولات'],
  ['ice', 'جليدي'],
  ['walnut', 'جوز'],
  ['ebony', 'خشب داكن'],
  ['marble', 'رخام'],
  ['glass', 'زجاج'],
  ['bubblegum', 'وردي'],
] as const;

export const PIECES = [
  ['pearl', 'صدف'],
  ['modern', 'عصرية'],
  ['wood', 'خشبية'],
  ['contrast', 'تباين عالٍ'],
  ['simple', 'مبسّطة'],
] as const;

export interface ChessAppearance {
  board: (typeof BOARDS)[number][0];
  pieces: (typeof PIECES)[number][0];
}

export const DEFAULT_APPEARANCE: ChessAppearance = { board: 'mosaic', pieces: 'pearl' };
const KEY = 'sz-games-chess-appearance';

export function readAppearance(): ChessAppearance {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const value = JSON.parse(raw);
    return {
      board: BOARDS.find(([id]) => id === value?.board)?.[0] ?? DEFAULT_APPEARANCE.board,
      pieces: PIECES.find(([id]) => id === value?.pieces)?.[0] ?? DEFAULT_APPEARANCE.pieces,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearance(value: ChessAppearance): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // When storage is blocked the current page can still change its appearance.
  }
}

/** The look on this page: the board, the captured pieces and the menu all draw it. */
let shown: ChessAppearance | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** This device's look, and the way to change it everywhere on the page. The server draws the default one. */
export function useChessAppearance(): [ChessAppearance, (next: ChessAppearance) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => (shown ??= readAppearance()),
    () => DEFAULT_APPEARANCE,
  );
  return [value, setAppearance];
}

function setAppearance(next: ChessAppearance): void {
  shown = next;
  saveAppearance(next);
  listeners.forEach((listener) => listener());
}
