import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/Lib/notify';
import { shareOrCopy } from '@/Lib/webShare';
import { useComputerMove } from '../_components/useComputerMove';
import { SWEET_NAME, chooseMove, decodeMoves, encodeMoves, isOver, landingRow, newGame, other, play, undo, type ArbaaState, type Player } from './arbaa';
import { arbaaTalk } from './arbaaTalk';
import { castName, toName, toThe } from './cast';
import { RIVALS, chooseRival, newSitting, nextSitting, outcomeFor, withResult, type DuelMode, type Sitting } from './duelMatch';
import { dropMoment, playSound } from './gameSounds';
import { useBanter, useImpatience, type LastWord } from './useBanter';
import { useMatchRecord, type MatchRecord } from './useMatchRecord';
import { useStart, type Start } from './useStart';

/** The four stand out this long before the result covers the board. */
const LOOK_MS = 1_900;

/** The link to this game with its moves, or the bare page for a new game. */
function gameUrl(state: ArbaaState): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (state.moves.length) url.searchParams.set('m', encodeMoves(state.moves));
  return url.toString();
}

/** Keep the address bar on the position two friends share, without adding history entries. */
function syncAddressBar(state: ArbaaState | null): void {
  const url = new URL(window.location.href);
  if (state?.moves.length) url.searchParams.set('m', encodeMoves(state.moves));
  else url.searchParams.delete('m');
  if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, '', url.toString());
}

/** What a screen reader hears after a sweet has landed. */
function describeMove(next: ArbaaState, { mode, human, rival }: Sitting<Player>): string {
  const col = next.moves[next.moves.length - 1] + 1;
  const mover: Player = next.turn === 1 ? 2 : 1;
  const name = castName(RIVALS[rival]);
  const mine = mode === 'computer' && mover === human;
  const whose = mode === 'friend' ? `دور ${SWEET_NAME[mover]}` : mine ? 'دورك' : `دور ${name}`;
  const end = next.draw ? ' تعادل، امتلأت العلبة.' : !next.winner ? '' : mine ? ' فزت!' : ` الفوز ${mode === 'friend' ? toThe(SWEET_NAME[mover]) : toName(name)}.`;
  return `${whose}: العمود ${col}.${end}`;
}

export interface ArbaaTable {
  game: ArbaaState;
  sitting: Sitting<Player>;
  /** The portrait across the board, against the computer. */
  face: number;
  start: Start;
  over: boolean;
  /** The result may cover the board. */
  ended: boolean;
  canMove: boolean;
  canUndo: boolean;
  /** What the rival says, in the air. */
  line: (LastWord & { ms: number }) | null;
  lastWord: LastWord | null;
  record: MatchRecord;
  announcement: string;
  drop: (col: number) => void;
  takeBack: () => void;
  /** Play against this one of the three. */
  choose: (rival: number) => void;
  /** Another game, or the same page played another way. */
  startOver: (mode?: DuelMode) => void;
  share: () => Promise<void>;
}

/** «الأربعة تربح» on this device: against one of the three computer players, or between two friends. */
export function useArbaa(): ArbaaTable {
  const [game, setGame] = useState<ArbaaState>(newGame);
  const [sitting, setSitting] = useState<Sitting<Player>>(() => newSitting<Player>(1));
  const start = useStart('arbaa');
  const [announcement, setAnnouncement] = useState('');
  const [record, finish] = useMatchRecord('arbaa');
  const { mode, human, rival } = sitting;
  const face = RIVALS[rival];
  const { line, lastWord, say } = useBanter([0, face]);

  const over = isOver(game);
  const computerTurn = mode === 'computer' && !over && game.turn !== human;
  const canMove = !over && !computerTurn;

  /** The game whose result may cover the board. */
  const [seen, setSeen] = useState<ArbaaState | null>(null);
  useEffect(() => {
    if (!isOver(game)) return;
    const timer = window.setTimeout(() => setSeen(game), LOOK_MS);
    return () => window.clearTimeout(timer);
  }, [game]);

  // A shared link (`?m=4453`) opens that position for two players. Read once on
  // mount: the server renders a new game, and the browser replaces it here.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('m');
    if (value === null) return;
    const loaded = decodeMoves(value);
    if (!loaded) {
      syncAddressBar(null);
      notify.error('الرابط لا يصف لعبة صحيحة، فبدأت لعبة جديدة.');
      return;
    }
    setSitting(newSitting<Player>(1, 'friend'));
    setGame(loaded);
  }, []);

  // Between friends the address bar always holds the position, so the link can
  // be sent from the browser too. A game against the computer is not a link.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) syncAddressBar(mode === 'friend' ? game : null);
    opened.current = true;
  }, [game, mode]);

  /** Whoever sits down across says hello, and again at every new game, when the reader changes sides. */
  useEffect(() => {
    if (mode === 'computer') say(arbaaTalk(null, newGame(), human));
  }, [mode, human, rival, say]);
  useImpatience(mode === 'computer' && canMove && !start.held, say, [1]);

  const advance = (col: number): void => {
    const next = play(game, col);
    if (!next) return;
    playSound('drop', dropMoment(landingRow(game.board, col), col));
    setGame(next);
    setAnnouncement(describeMove(next, sitting));
    if (mode === 'computer') say(arbaaTalk(game, next, human), isOver(next));
    if (!isOver(next)) return;
    setSitting((now) => withResult(now, next.winner, 1));
    if (mode === 'computer') finish(outcomeFor(next.winner, human));
  };

  // The computer drops after a breath, once the reader's own sweet has landed.
  useComputerMove(computerTurn && !start.held ? game : null, () => advance(chooseMove(game, start.level)));

  const startOver = useCallback(
    (next: DuelMode = mode): void => {
      if (next !== mode) setSitting(newSitting<Player>(1, next));
      // A tin nobody has touched yet is the same game.
      else if (game.moves.length > 0) setSitting(nextSitting(sitting, isOver(game) ? game.winner : undefined, other(human)));
      if (game.moves.length > 0) playSound('empty');
      setGame(newGame());
      setAnnouncement('بدأت لعبة جديدة.');
    },
    [game, human, mode, sitting],
  );

  const choose = (next: number): void => {
    if (over) startOver();
    setSitting((now) => chooseRival(now, next));
    setAnnouncement(`${over ? 'بدأت لعبة جديدة. ' : ''}مقابلك ${castName(RIVALS[next])}.`);
  };

  const takeBack = (): void => {
    let state = undo(game);
    // Against the computer, back to the reader's own turn.
    while (mode === 'computer' && state.moves.length > 0 && state.turn !== human) state = undo(state);
    setGame(state);
    playSound('undo');
    setAnnouncement('رجعت الحركة الأخيرة.');
  };

  const share = async (): Promise<void> => {
    const text = over
      ? 'لعبة «الأربعة تربح» على المساحة السورية، وهي النتيجة:'
      : game.moves.length
        ? `الدور عندك في «الأربعة تربح» على المساحة السورية (${SWEET_NAME[game.turn]}):`
        : 'تعال نلعب «الأربعة تربح» على المساحة السورية:';
    await shareOrCopy({ title: 'الأربعة تربح', text, url: gameUrl(game) }, { successMessage: 'نُسخ رابط اللعبة' });
  };

  return {
    game,
    sitting,
    face,
    start,
    over,
    ended: over && seen === game,
    canMove,
    // The reader's first sweet: the first move of the game, or the second.
    canUndo: !over && game.moves.length >= (mode === 'computer' ? human : 1),
    // Said over the board first, then beside the result.
    line: mode === 'computer' ? (line ?? lastWord) : null,
    lastWord,
    record,
    announcement,
    drop: (col) => canMove && advance(col),
    takeBack,
    choose,
    startOver,
    share,
  };
}
