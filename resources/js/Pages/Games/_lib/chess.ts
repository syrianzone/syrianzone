// «شطرنج»: the rules side of the chess pages, on top of chess.js. No React.
//
// Moves travel as UCI strings (`e2e4`, `e7e8q`), the same spelling the server
// stores. The online referee is app/Support/Chess/ChessRules.php; both read
// tests/fixtures/chess-parity.json (chess.parity.test.ts), so the board here
// and the server agree on every legal move and every ending.

import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';

export type Colour = 'w' | 'b';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type EndReason = 'checkmate' | 'stalemate' | 'insufficient' | 'threefold' | 'fifty';

export interface Outcome {
  /** The side that won, or null for a draw. */
  winner: Colour | null;
  reason: EndReason;
}

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export const COLOUR_NAME: Record<Colour, string> = { w: 'الأبيض', b: 'الأسود' };

export const PIECE_NAME: Record<PieceSymbol, string> = {
  k: 'الملك',
  q: 'الوزير',
  r: 'القلعة',
  b: 'الفيل',
  n: 'الحصان',
  p: 'البيدق',
};

export function other(colour: Colour): Colour {
  return colour === 'w' ? 'b' : 'w';
}

export function uciOf(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

/** Every legal move here, as sorted UCI strings. */
export function legalUci(chess: Chess): string[] {
  return chess
    .moves({ verbose: true })
    .map(uciOf)
    .sort();
}

/**
 * Play a UCI move. Returns the move, or null when it is malformed or illegal
 * (a promotion must name its piece). The match is exact, so chess.js never
 * guesses a promotion piece.
 */
export function playUci(chess: Chess, uci: string): Move | null {
  if (!UCI_PATTERN.test(uci)) return null;
  let move: Move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  // chess.js ignores a promotion piece on a move that does not promote.
  if (uciOf(move) !== uci) {
    chess.undo();
    return null;
  }
  return move;
}

/**
 * How the board ended the game, in the server's order: checkmate, stalemate,
 * insufficient material, threefold repetition, fifty moves. Null while it
 * goes on.
 */
export function outcomeOf(chess: Chess): Outcome | null {
  if (chess.moves().length === 0) {
    return chess.inCheck() ? { winner: other(chess.turn()), reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
  }
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'threefold' };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty' };
  return null;
}

export interface Replay {
  chess: Chess;
  /** The moves that were played, in order. */
  history: Move[];
  /** The index of the first move that could not be played, or null. */
  illegalAt: number | null;
  outcome: Outcome | null;
}

/**
 * Replay UCI moves from `fen` (the initial position by default). Stops at the
 * first illegal move, or at a move played after the game ended.
 */
export function replay(moves: readonly string[], fen: string = INITIAL_FEN): Replay {
  const chess = new Chess(fen);
  const history: Move[] = [];
  let outcome = outcomeOf(chess);
  for (let i = 0; i < moves.length; i++) {
    const move = outcome ? null : playUci(chess, moves[i]);
    if (!move) return { chess, history, illegalAt: i, outcome };
    history.push(move);
    outcome = outcomeOf(chess);
  }
  return { chess, history, illegalAt: null, outcome };
}

/** The legal moves of the piece on `square` (empty for an empty or enemy square). */
export function movesFrom(chess: Chess, square: Square): Move[] {
  return chess.moves({ square, verbose: true });
}

/** Whether the piece on `from` promotes by going to `to`. */
export function isPromotion(chess: Chess, from: Square, to: Square): boolean {
  return movesFrom(chess, from).some((move) => move.to === to && move.promotion !== undefined);
}

/** The square of `colour`'s king, for the check highlight. */
export function kingSquare(chess: Chess, colour: Colour): Square | null {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === colour) return cell.square;
    }
  }
  return null;
}

/** The moves as numbered SAN pairs: `[{ number: 1, white: 'e4', black: 'e5' }, …]`. */
export function movePairs(history: readonly Pick<Move, 'san'>[]): { number: number; white: string; black: string | null }[] {
  const pairs: { number: number; white: string; black: string | null }[] = [];
  for (let i = 0; i < history.length; i += 2) {
    pairs.push({ number: i / 2 + 1, white: history[i].san, black: history[i + 1]?.san ?? null });
  }
  return pairs;
}

/** The Arabic sentence for how the board ended a game. */
export function outcomeText(outcome: Outcome): string {
  switch (outcome.reason) {
    case 'checkmate':
      return `كش مات! فاز ${COLOUR_NAME[outcome.winner ?? 'w']}.`;
    case 'stalemate':
      return 'تعادل: لا حركة قانونية والملك غير مهدَّد (جمود).';
    case 'insufficient':
      return 'تعادل: لم يبقَ ما يكفي من القطع لكش مات.';
    case 'threefold':
      return 'تعادل: تكرّر الوضع نفسه ثلاث مرات.';
    case 'fifty':
      return 'تعادل: خمسون نقلة لكل طرف دون أكل أو تحريك بيدق.';
  }
}

/** A spoken description of a move for the live region: "الأبيض: الحصان من g1 إلى f3." */
export function describeMove(move: Move): string {
  let text = `${COLOUR_NAME[move.color]}: ${PIECE_NAME[move.piece]} من ${move.from} إلى ${move.to}`;
  if (move.captured) text += `، يأكل ${PIECE_NAME[move.captured]}`;
  if (move.promotion) text += `، ويترقّى إلى ${PIECE_NAME[move.promotion]}`;
  if (move.san.startsWith('O-O-O')) text = `${COLOUR_NAME[move.color]}: تبييت طويل`;
  else if (move.san.startsWith('O-O')) text = `${COLOUR_NAME[move.color]}: تبييت قصير`;
  if (move.san.endsWith('#')) text += '. كش مات';
  else if (move.san.endsWith('+')) text += '. كش';
  return `${text}.`;
}
