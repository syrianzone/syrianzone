// Display preferences stay on this device, independent of the game and the site's theme.
export const BOARDS = [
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
  ['modern', 'عصرية'],
  ['wood', 'خشبية'],
  ['contrast', 'تباين عالٍ'],
  ['simple', 'مبسّطة'],
] as const;

export interface ChessAppearance {
  board: (typeof BOARDS)[number][0];
  pieces: (typeof PIECES)[number][0];
}

export const DEFAULT_APPEARANCE: ChessAppearance = { board: 'green', pieces: 'modern' };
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
