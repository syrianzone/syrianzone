import React, { useCallback, useEffect, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { Cpu, Globe, RotateCcw, Share2, Undo2, Users } from 'lucide-react';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { shareOrCopy } from '@/Lib/webShare';
import { cn } from '@/Lib/utils';
import HeaderButton from './HeaderButton';
import HeaderPortal from './HeaderPortal';
import ArbaaBoard, { Disc } from './arbaa/ArbaaBoard';
import OnlineLobby from './arbaa/OnlineLobby';
import {
  chooseMove,
  decodeMoves,
  encodeMoves,
  isOver,
  newGame,
  play,
  undo,
  type ArbaaState,
  type Level,
  type Player,
} from '../_lib/arbaa';
import { humanMayMove } from '../_lib/computerTurn';
import ComputerThinking from './ComputerThinking';
import { useComputerMove } from './useComputerMove';

type Mode = 'friend' | 'computer' | 'online';

const LEVELS: { id: Level; label: string }[] = [
  { id: 'easy', label: 'سهل' },
  { id: 'medium', label: 'متوسط' },
  { id: 'hard', label: 'صعب' },
];

const PLAYER_NAME: Record<Player, string> = { 1: 'الأول', 2: 'الثاني' };

/** The link to this game with its moves, or the bare page for a new game. */
function gameUrl(state: ArbaaState): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (state.moves.length) url.searchParams.set('m', encodeMoves(state.moves));
  return url.toString();
}

/**
 * Keep the address bar on the current position (or on the online lobby)
 * without adding history entries.
 */
function syncAddressBar(state: ArbaaState | null, online = false) {
  const url = new URL(window.location.href);
  if (state && state.moves.length) url.searchParams.set('m', encodeMoves(state.moves));
  else url.searchParams.delete('m');
  if (online) url.searchParams.set('mode', 'online');
  else url.searchParams.delete('mode');
  if (url.toString() !== window.location.href) {
    window.history.replaceState(window.history.state, '', url.toString());
  }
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
        <li>
          <span className="font-bold">أونلاين:</span> سجّل الدخول واختر اسماً مستعاراً، ثم أنشئ مباراة سريعة
          (دقيقتان للحركة) أو يومية (يوم للحركة) أو انضم إلى مباراة مفتوحة. من ينفد وقته يخسر، والمباريات
          المكتملة تُحتسب في تصنيف اللاعبين.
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

/** `?mode=online` opens the lobby; read from the Inertia URL so SSR agrees. */
function initialMode(pageUrl: string): Mode {
  const query = pageUrl.split('?')[1] ?? '';
  return new URLSearchParams(query).get('mode') === 'online' ? 'online' : 'friend';
}

export default function Arbaa() {
  const { url: pageUrl } = usePage();
  const [mode, setMode] = useState<Mode>(() => initialMode(pageUrl));
  const [level, setLevel] = useState<Level>('medium');
  /** The side the person plays against the computer; swaps every new game. */
  const [human, setHuman] = useState<Player>(1);
  const [game, setGame] = useState<ArbaaState>(newGame);
  const [announcement, setAnnouncement] = useState('');

  const over = isOver(game);
  const computerTurn = mode === 'computer' && !over && game.turn !== human;
  const canMove = humanMayMove({ over, computerTurn });

  // A shared link (`?m=4453`) opens that position for two players. Read once on
  // mount: the server renders a new game, and the browser replaces it here.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('m');
    if (value === null || initialMode(window.location.search) === 'online') return;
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
    syncAddressBar(mode === 'friend' ? game : null, mode === 'online');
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
      if (!canMove) return;
      const next = play(game, col);
      if (!next) return;
      setGame(next);
      setAnnouncement(describeMove(next, col, game.turn));
    },
    [canMove, describeMove, game],
  );

  // The computer's turn: a random 500–1500 ms pause (so the person sees their
  // own disc land and then the reply), then its drop. A new game, an undo or a
  // mode or side switch gives a new `game` (or ends the turn), which cancels
  // the pending move; so does leaving the page.
  useComputerMove(computerTurn ? game : null, () => {
    const col = chooseMove(game, level);
    const next = play(game, col);
    if (!next) return;
    setGame(next);
    setAnnouncement(describeMove(next, col, game.turn));
  });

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
      setAnnouncement(nextMode === 'online' ? '' : 'بدأت لعبة جديدة.');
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
    status = computerTurn ? <ComputerThinking /> : 'دورك';
  } else {
    statusPlayer = game.turn;
    status = `دور اللاعب ${PLAYER_NAME[game.turn]}`;
  }

  return (
    <div className="mx-auto flex w-full max-w-[34rem] flex-col gap-4">
      {mode !== 'online' && (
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
      )}

      {/* Mode and level. A switch starts a new game, after asking when one is under way. */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="طريقة اللعب" className="flex gap-1 rounded-xl border border-border bg-card p-1">
          {(
            [
              { id: 'friend', label: 'مع صديق', icon: Users },
              { id: 'computer', label: 'ضد الحاسوب', icon: Cpu },
              { id: 'online', label: 'أونلاين', icon: Globe },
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

      {mode === 'online' ? (
        <OnlineLobby />
      ) : (
        <>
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

          <ArbaaBoard state={game} playable={canMove} onDrop={drop} />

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
        </>
      )}
    </div>
  );
}
