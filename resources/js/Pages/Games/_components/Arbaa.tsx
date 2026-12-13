import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, RotateCcw, Share2, Undo2, Users } from 'lucide-react';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { shareOrCopy } from '@/Lib/webShare';
import { cn } from '@/Lib/utils';
import HeaderButton from './HeaderButton';
import HeaderPortal from './HeaderPortal';
import {
  COLS,
  ROWS,
  chooseMove,
  decodeMoves,
  encodeMoves,
  isOver,
  landingRow,
  newGame,
  play,
  undo,
  type ArbaaState,
  type Level,
  type Player,
} from '../_lib/arbaa';

type Mode = 'friend' | 'computer';

const LEVELS: { id: Level; label: string }[] = [
  { id: 'easy', label: 'سهل' },
  { id: 'medium', label: 'متوسط' },
  { id: 'hard', label: 'صعب' },
];

const PLAYER_NAME: Record<Player, string> = { 1: 'الأول', 2: 'الثاني' };

/** How long the computer "thinks" before it drops, so its move is seen landing. */
const COMPUTER_DELAY_MS = 450;

/** The link to this game with its moves, or the bare page for a new game. */
function gameUrl(state: ArbaaState): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (state.moves.length) url.searchParams.set('m', encodeMoves(state.moves));
  return url.toString();
}

/** Keep the address bar on the current position without adding history entries. */
function syncAddressBar(state: ArbaaState | null) {
  const url = new URL(window.location.href);
  if (state && state.moves.length) url.searchParams.set('m', encodeMoves(state.moves));
  else url.searchParams.delete('m');
  if (url.toString() !== window.location.href) {
    window.history.replaceState(window.history.state, '', url.toString());
  }
}

/** The cell the last disc landed in, or -1 before the first move. */
function lastDropIndex(state: ArbaaState): number {
  const col = state.moves[state.moves.length - 1];
  if (col === undefined) return -1;
  for (let row = 0; row < ROWS; row++) {
    if (state.board[row * COLS + col]) return row * COLS + col;
  }
  return -1;
}

function Disc({ player, className, style }: { player: Player; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden
      style={style}
      className={cn(
        'sz-arbaa-disc block h-full w-full rounded-full',
        player === 1 ? 'sz-arbaa-disc--one' : 'sz-arbaa-disc--two',
        className,
      )}
    />
  );
}

export function ArbaaRules() {
  return (
    <>
      <p>
        لاعبان يتناوبان على إسقاط الأقراص في لوحة من 7 أعمدة و6 صفوف. يسقط القرص إلى أدنى خانة فارغة في
        العمود الذي تختاره.
      </p>
      <p>
        يفوز أول من يصفّ أربعة أقراص من لونه متتالية: أفقياً أو عمودياً أو قطرياً. إذا امتلأت اللوحة دون
        أربعة متتالية فالنتيجة تعادل.
      </p>
      <p className="font-bold">طرق اللعب</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>
          <span className="font-bold">مع صديق:</span> على الجهاز نفسه بالتناوب، أو عن بُعد: اضغط «مشاركة» وأرسل
          الرابط لصديقك، فيفتحه ويلعب حركته ثم يرسل لك الرابط الجديد.
        </li>
        <li>
          <span className="font-bold">ضد الحاسوب:</span> بثلاثة مستويات، ويتبادل الطرفان البدء في كل لعبة جديدة.
        </li>
      </ul>
      <p className="font-bold">لوحة المفاتيح</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>الأسهم لاختيار العمود، وEnter أو المسافة لإسقاط القرص.</li>
        <li>الأرقام من 1 إلى 7 تُسقط القرص في العمود المرقّم مباشرة.</li>
      </ul>
      <p>
        الأعمدة مرقّمة من اليمين، والرابط يحمل أرقام الأعمدة بالترتيب (مثل <span dir="ltr">?m=4453</span>)،
        فيمكنكم تبادل الحركات كأرقام أيضاً.
      </p>
    </>
  );
}

export default function Arbaa() {
  const [mode, setMode] = useState<Mode>('friend');
  const [level, setLevel] = useState<Level>('medium');
  /** The side the person plays against the computer; swaps every new game. */
  const [human, setHuman] = useState<Player>(1);
  const [game, setGame] = useState<ArbaaState>(newGame);
  const [cursor, setCursor] = useState(3);
  const [hover, setHover] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const columnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const over = isOver(game);
  const computerTurn = mode === 'computer' && !over && game.turn !== human;
  const lastIndex = lastDropIndex(game);
  const winning = useMemo(() => new Set(game.line), [game.line]);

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
    setGame(loaded);
    if (loaded.moves.length) {
      notify.info(
        isOver(loaded)
          ? 'فُتحت اللعبة من الرابط، وهي منتهية.'
          : `فُتحت اللعبة من الرابط. الدور للاعب ${PLAYER_NAME[loaded.turn]}.`,
      );
    }
  }, []);

  // In friend mode the address bar always holds the current position, so the
  // link is shareable from the browser too. Computer games are not links.
  useEffect(() => {
    syncAddressBar(mode === 'friend' ? game : null);
  }, [game, mode]);

  const describeMove = useCallback(
    (next: ArbaaState, col: number, mover: Player) => {
      const who =
        mode === 'computer' ? (mover === human ? 'أسقطتَ' : 'أسقط الحاسوب') : `أسقط اللاعب ${PLAYER_NAME[mover]}`;
      let text = `${who} قرصاً في العمود ${col + 1}.`;
      if (next.winner) {
        text +=
          mode === 'computer'
            ? next.winner === human
              ? ' فزت!'
              : ' فاز الحاسوب.'
            : ` فاز اللاعب ${PLAYER_NAME[next.winner]}!`;
      } else if (next.draw) {
        text += ' تعادل: امتلأت اللوحة.';
      }
      return text;
    },
    [human, mode],
  );

  const drop = useCallback(
    (col: number) => {
      if (computerTurn) return;
      const next = play(game, col);
      if (!next) return;
      setGame(next);
      setCursor(col);
      setAnnouncement(describeMove(next, col, game.turn));
    },
    [computerTurn, describeMove, game],
  );

  // The computer's turn: a short pause, then its move. A new game, an undo or a
  // mode switch changes `game`, which cancels the pending move.
  useEffect(() => {
    if (!computerTurn) return;
    const timer = window.setTimeout(() => {
      const col = chooseMove(game, level);
      const next = play(game, col);
      if (!next) return;
      setGame(next);
      setAnnouncement(describeMove(next, col, game.turn));
    }, COMPUTER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [computerTurn, describeMove, game, level]);

  const startOver = useCallback(
    async (nextMode: Mode = mode, ask = true) => {
      const inProgress = game.moves.length > 0 && !isOver(game);
      if (ask && inProgress) {
        const confirmed = await confirmDialog({
          title: 'بدء لعبة جديدة؟',
          description: 'ستضيع اللعبة الحالية.',
          confirmText: 'لعبة جديدة',
          cancelText: 'متابعة اللعبة',
          destructive: true,
        });
        if (!confirmed) return;
      }
      // Against the computer the first move alternates between games.
      if (nextMode === 'computer' && mode === 'computer' && game.moves.length > 0) {
        setHuman((side) => (side === 1 ? 2 : 1));
      } else if (nextMode !== mode) {
        setHuman(1);
      }
      setMode(nextMode);
      setGame(newGame());
      setCursor(3);
      setAnnouncement('بدأت لعبة جديدة.');
    },
    [game, mode],
  );

  const takeBack = useCallback(() => {
    if (!game.moves.length) return;
    let state = undo(game);
    // Against the computer, step back to the person's own turn.
    if (mode === 'computer') {
      while (state.moves.length && state.turn !== human) state = undo(state);
    }
    setGame(state);
    setAnnouncement('تراجعتَ عن آخر حركة.');
  }, [game, human, mode]);

  const share = useCallback(async () => {
    const url = gameUrl(game);
    const text = over
      ? 'لعبة «الأربعة تربح» على المساحة السورية. شاهد النتيجة:'
      : game.moves.length
        ? `دورك في «الأربعة تربح» على المساحة السورية (اللاعب ${PLAYER_NAME[game.turn]}). افتح الرابط والعب حركتك:`
        : 'تحدَّني في «الأربعة تربح» على المساحة السورية:';
    await shareOrCopy({ title: 'الأربعة تربح', text, url }, { successMessage: 'نُسخ رابط اللعبة' });
  }, [game, over]);

  // Roving focus across the seven columns. The board reads right to left, so
  // the right arrow moves to the lower-numbered column.
  const onBoardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = Math.max(0, cursor - 1);
    else if (event.key === 'ArrowLeft') next = Math.min(COLS - 1, cursor + 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = COLS - 1;
    else if (/^[1-7]$/.test(event.key)) {
      event.preventDefault();
      const col = Number(event.key) - 1;
      setCursor(col);
      columnRefs.current[col]?.focus();
      drop(col);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setCursor(next);
    columnRefs.current[next]?.focus();
  };

  let status: React.ReactNode;
  let statusPlayer: Player | null = null;
  if (game.winner) {
    statusPlayer = game.winner;
    status =
      mode === 'computer'
        ? game.winner === human
          ? 'فزت! أحسنت.'
          : 'فاز الحاسوب هذه المرة.'
        : `فاز اللاعب ${PLAYER_NAME[game.winner]}!`;
  } else if (game.draw) {
    status = 'تعادل: امتلأت اللوحة.';
  } else if (mode === 'computer') {
    statusPlayer = game.turn;
    status = computerTurn ? 'الحاسوب يفكّر…' : 'دورك';
  } else {
    statusPlayer = game.turn;
    status = `دور اللاعب ${PLAYER_NAME[game.turn]}`;
  }

  const previewCol = over || computerTurn ? null : (hover ?? null);

  return (
    <div className="mx-auto flex w-full max-w-[34rem] flex-col gap-4">
      <HeaderPortal>
        <HeaderButton icon={Undo2} onClick={takeBack} disabled={!game.moves.length} title="التراجع عن آخر حركة">
          <span className="max-sm:sr-only">تراجع</span>
        </HeaderButton>
        <HeaderButton icon={RotateCcw} onClick={() => void startOver()} title="لعبة جديدة">
          <span className="max-sm:sr-only">لعبة جديدة</span>
        </HeaderButton>
        {mode === 'friend' && (
          <HeaderButton icon={Share2} onClick={() => void share()} title="مشاركة رابط اللعبة مع صديق">
            <span className="max-sm:sr-only">مشاركة</span>
          </HeaderButton>
        )}
      </HeaderPortal>

      {/* Mode and level. A switch starts a new game, after asking when one is under way. */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="طريقة اللعب" className="flex gap-1 rounded-xl border border-border bg-card p-1">
          {(
            [
              { id: 'friend', label: 'مع صديق', icon: Users },
              { id: 'computer', label: 'ضد الحاسوب', icon: Cpu },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => mode !== id && void startOver(id)}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                mode === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>

        {mode === 'computer' && (
          <div role="group" aria-label="مستوى الحاسوب" className="flex gap-1 rounded-xl border border-border bg-card p-1">
            {LEVELS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={level === id}
                onClick={() => setLevel(id)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  level === id ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Whose turn, or how it ended. */}
      <div className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2">
        {statusPlayer && (
          <span className="h-6 w-6 shrink-0">
            <Disc player={statusPlayer} />
          </span>
        )}
        <p className="flex-1 text-sm font-bold">{status}</p>
        {mode === 'computer' && !over && (
          <p className="text-xs text-muted-foreground">
            أنت <span className="font-bold">{human === 1 ? 'تبدأ' : 'الثاني'}</span>
          </p>
        )}
        {over && (
          <button
            type="button"
            onClick={() => void startOver(mode, false)}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            العب مجدداً
          </button>
        )}
      </div>

      {/* Screen readers hear each move and the result. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <div>
        {/* The disc about to drop, above the column under the pointer. */}
        <div className="grid grid-cols-7 gap-[var(--sz-arbaa-gap)] px-[var(--sz-arbaa-gap)] sz-arbaa-vars" aria-hidden>
          {Array.from({ length: COLS }, (_, col) => (
            <span key={col} className="aspect-square p-[12%]">
              {previewCol === col && landingRow(game.board, col) !== -1 && (
                <Disc player={game.turn} className="opacity-50" />
              )}
            </span>
          ))}
        </div>

        <div
          role="group"
          aria-label="لوحة اللعب: سبعة أعمدة مرقّمة من اليمين"
          onKeyDown={onBoardKeyDown}
          onPointerLeave={() => setHover(null)}
          className="sz-arbaa-vars sz-arbaa-board grid grid-cols-7 gap-[var(--sz-arbaa-gap)] rounded-2xl p-[var(--sz-arbaa-gap)]"
        >
          {Array.from({ length: COLS }, (_, col) => {
            const free = landingRow(game.board, col) + 1;
            const playable = !over && !computerTurn && free > 0;
            return (
              <button
                key={col}
                ref={(node) => {
                  columnRefs.current[col] = node;
                }}
                type="button"
                tabIndex={cursor === col ? 0 : -1}
                aria-disabled={!playable}
                aria-label={`العمود ${col + 1}${free === 0 ? '، ممتلئ' : `، ${free} خانات فارغة`}`}
                onClick={() => drop(col)}
                onFocus={() => setCursor(col)}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setHover(col)}
                className={cn(
                  'flex flex-col gap-[var(--sz-arbaa-gap)] rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                  playable ? 'cursor-pointer hover:bg-foreground/5' : 'cursor-default',
                )}
              >
                {Array.from({ length: ROWS }, (_, row) => {
                  const index = row * COLS + col;
                  const cell = game.board[index];
                  return (
                    <span key={row} className="sz-arbaa-hole relative aspect-square rounded-full">
                      {cell !== 0 && (
                        <Disc
                          // Re-keyed by move count, so only the newest disc animates its fall.
                          key={index === lastIndex ? `drop-${game.moves.length}` : 'still'}
                          player={cell}
                          className={cn(
                            index === lastIndex && 'sz-arbaa-drop',
                            winning.has(index) && 'sz-arbaa-win',
                          )}
                          style={{ '--sz-arbaa-fall': row + 1 } as React.CSSProperties}
                        />
                      )}
                    </span>
                  );
                })}
              </button>
            );
          })}
        </div>

        {/* Column numbers, for talking moves over ("العمود 4") and for the link. */}
        <div className="sz-arbaa-vars grid grid-cols-7 gap-[var(--sz-arbaa-gap)] px-[var(--sz-arbaa-gap)] pt-1.5" aria-hidden>
          {Array.from({ length: COLS }, (_, col) => (
            <span
              key={col}
              className={cn(
                'text-center text-xs font-bold tabular-nums',
                cursor === col ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {col + 1}
            </span>
          ))}
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {mode === 'friend'
          ? 'العبا بالتناوب على هذا الجهاز، أو اضغط «مشاركة» وأرسل الرابط لصديقك ليلعب حركته.'
          : 'تُسقط القرص بالنقر على العمود، أو بالأسهم وEnter، أو بالأرقام 1–7.'}
        {game.moves.length > 0 && (
          <>
            {' '}
            الحركات: <span dir="ltr" className="font-mono tabular-nums">{encodeMoves(game.moves)}</span>
          </>
        )}
      </p>
    </div>
  );
}
