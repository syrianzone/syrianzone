import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { Cpu, FlipVertical2, Globe, RotateCcw, Undo2, Users } from 'lucide-react';
import { confirmDialog } from '@/Lib/confirm';
import { cn } from '@/Lib/utils';
import HeaderButton from './HeaderButton';
import HeaderPortal from './HeaderPortal';
import ChessBoard from './chess/ChessBoard';
import MoveList from './chess/MoveList';
import OnlineLobby from './chess/OnlineLobby';
import { SideMark } from './chess/parts';
import { COLOUR_NAME, describeMove, other, outcomeText, replay, type Colour } from '../_lib/chess';
import { chooseMove, type Level } from '../_lib/chessAi';
import { humanMayMove } from '../_lib/computerTurn';
import ComputerThinking from './ComputerThinking';
import { useComputerMove } from './useComputerMove';

type Mode = 'friend' | 'computer' | 'online';

const LEVELS: { id: Level; label: string }[] = [
  { id: 'easy', label: 'سهل' },
  { id: 'medium', label: 'متوسط' },
  { id: 'hard', label: 'صعب' },
];

export function ChessRules() {
  return (
    <>
      <p>
        لاعبان، الأبيض يبدأ. لكل قطعة حركتها: الملك خانة واحدة في أي اتجاه، والوزير أي عدد من الخانات أفقياً أو
        عمودياً أو قطرياً، والقلعة أفقياً أو عمودياً، والفيل قطرياً، والحصان على شكل حرف L ويقفز فوق القطع،
        والبيدق خانة إلى الأمام (أو خانتين من مكانه الأول) ويأكل قطرياً.
      </p>
      <p>
        <span className="font-bold">كش:</span> حين يُهدَّد الملك يجب إنقاذه في النقلة التالية.{' '}
        <span className="font-bold">كش مات:</span> لا نقلة تنقذ الملك، فيخسر صاحبه.
      </p>
      <p className="font-bold">نقلات خاصة</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>
          <span className="font-bold">التبييت:</span> ينتقل الملك خانتين نحو قلعة لم تتحرك، وتقفز القلعة إلى جانبه،
          بشرط ألا يكون الملك قد تحرك أو في كش، وألا يمر بخانة مهدَّدة.
        </li>
        <li>
          <span className="font-bold">الأخذ بالمرور:</span> إذا تقدّم بيدق خانتين ووقف بجانب بيدق خصم، يمكن للخصم
          أكله كأنه تقدّم خانة واحدة، في النقلة التالية مباشرة فقط.
        </li>
        <li>
          <span className="font-bold">الترقية:</span> البيدق الذي يبلغ الصف الأخير يصبح وزيراً أو قلعة أو فيلاً أو
          حصاناً، باختيارك.
        </li>
      </ul>
      <p className="font-bold">التعادل</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>الجمود: لا نقلة قانونية لمن عليه الدور وملكه غير مهدَّد.</li>
        <li>تكرار الوضع نفسه ثلاث مرات، أو خمسون نقلة لكل طرف دون أكل أو تحريك بيدق.</li>
        <li>نقص القطع: لم يبقَ ما يكفي لكش مات (ملك ضد ملك، أو ملك وحصان أو فيل ضد ملك).</li>
        <li>أونلاين: بعرض تعادل يقبله الخصم.</li>
      </ul>
      <p className="font-bold">طرق اللعب</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>
          <span className="font-bold">مع صديق:</span> على الجهاز نفسه بالتناوب، واقلب الرقعة متى شئت.
        </li>
        <li>
          <span className="font-bold">ضد الحاسوب:</span> بثلاثة مستويات، ويتبادل الطرفان اللون في كل لعبة جديدة.
        </li>
        <li>
          <span className="font-bold">أونلاين:</span> سجّل الدخول واختر اسماً مستعاراً، ثم أنشئ مباراة خاطفة (5 دقائق
          + 3 ثوانٍ لكل نقلة) أو سريعة (10 دقائق + 5 ثوانٍ) أو يومية (يوم لكل نقلة)، أو انضم إلى مباراة مفتوحة.
          تبدأ الساعة بعد النقلة الأولى لكل طرف، ومن ينفد وقته يخسر، إلا إذا لم يبقَ لخصمه ما يكفي لكش مات
          فتكون النتيجة تعادلاً. المباريات المكتملة تُحتسب في تصنيف اللاعبين (يبدأ كل لاعب من 1200).
        </li>
      </ul>
      <p className="font-bold">طريقة التحريك</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>المس القطعة ثم الخانة، أو اسحبها إلى الخانة. تظهر الخانات المسموحة بعد اختيار القطعة.</li>
        <li>بلوحة المفاتيح: الأسهم للتنقل بين الخانات، وEnter أو المسافة للاختيار والتحريك.</li>
      </ul>
    </>
  );
}

/** `?mode=online` opens the lobby; read from the Inertia URL so SSR agrees. */
function initialMode(pageUrl: string): Mode {
  const query = pageUrl.split('?')[1] ?? '';
  return new URLSearchParams(query).get('mode') === 'online' ? 'online' : 'friend';
}

/** Keep `?mode=online` in the address bar while the lobby shows, without adding history entries. */
function syncAddressBar(online: boolean) {
  const url = new URL(window.location.href);
  if (online) url.searchParams.set('mode', 'online');
  else url.searchParams.delete('mode');
  if (url.toString() !== window.location.href) {
    window.history.replaceState(window.history.state, '', url.toString());
  }
}

export default function ChessGame() {
  const { url: pageUrl } = usePage();
  const [mode, setMode] = useState<Mode>(() => initialMode(pageUrl));
  const [level, setLevel] = useState<Level>('medium');
  /** The colour the person plays against the computer; swaps every new game. */
  const [human, setHuman] = useState<Colour>('w');
  const [moves, setMoves] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  /** The ply count right after the computer's latest move, so only that move slides in. */
  const [computerPly, setComputerPly] = useState<number | null>(null);

  const game = useMemo(() => replay(moves), [moves]);
  const turn = game.chess.turn();
  const over = game.outcome !== null;
  const computerTurn = mode === 'computer' && !over && turn !== human;
  const canMove = humanMayMove({ over, computerTurn });
  const lastMove = game.history[game.history.length - 1] ?? null;

  useEffect(() => {
    syncAddressBar(mode === 'online');
  }, [mode]);

  const describe = useCallback(
    (next: string[]) => {
      const result = replay(next);
      const move = result.history[result.history.length - 1];
      if (!move) return '';
      let text = describeMove(move);
      if (result.outcome) text += ` ${outcomeText(result.outcome)}`;
      return text;
    },
    [],
  );

  const play = useCallback(
    (uci: string) => {
      if (!canMove) return;
      const next = [...moves, uci];
      if (replay(next).illegalAt !== null) return;
      setMoves(next);
      setAnnouncement(describe(next));
    },
    [canMove, describe, moves],
  );

  // The computer's turn: a random 500–1500 ms pause (so the person sees their
  // own move land and then the reply), then its move. A new game, an undo or a
  // mode or side switch gives a new `moves` array (or ends the turn), which
  // cancels the pending move; so does leaving the page.
  useComputerMove(computerTurn ? moves : null, () => {
    const uci = chooseMove(game.chess.fen(), level);
    if (!uci) return;
    const next = [...moves, uci];
    setMoves(next);
    setComputerPly(next.length);
    setAnnouncement(describe(next));
  });

  const startOver = useCallback(
    async (nextMode: Mode = mode, ask = true) => {
      if (ask && moves.length > 0 && !over) {
        const confirmed = await confirmDialog({
          title: 'بدء لعبة جديدة؟',
          description: 'ستضيع اللعبة الحالية.',
          confirmText: 'لعبة جديدة',
          cancelText: 'متابعة اللعبة',
          destructive: true,
        });
        if (!confirmed) return;
      }
      // Against the computer the colours alternate between games.
      if (nextMode === 'computer' && mode === 'computer' && moves.length > 0) {
        setHuman((side) => other(side));
      } else if (nextMode !== mode) {
        setHuman('w');
      }
      setMode(nextMode);
      setMoves([]);
      setComputerPly(null);
      setAnnouncement(nextMode === 'online' ? '' : 'بدأت لعبة جديدة.');
    },
    [mode, moves.length, over],
  );

  const takeBack = useCallback(() => {
    if (!moves.length) return;
    let next = moves.slice(0, -1);
    // Against the computer, step back to the person's own turn.
    if (mode === 'computer') {
      while (next.length && replay(next).chess.turn() !== human) next = next.slice(0, -1);
    }
    setMoves(next);
    setAnnouncement('تراجعتَ عن آخر نقلة.');
  }, [human, mode, moves]);

  const orientation: Colour = mode === 'computer' ? (flipped ? other(human) : human) : flipped ? 'b' : 'w';

  let status: React.ReactNode;
  if (game.outcome) {
    status =
      mode === 'computer' && game.outcome.winner
        ? game.outcome.winner === human
          ? 'كش مات! فزت، أحسنت.'
          : 'كش مات. فاز الحاسوب هذه المرة.'
        : outcomeText(game.outcome);
  } else if (mode === 'computer') {
    status = computerTurn ? <ComputerThinking /> : game.chess.inCheck() ? 'دورك، وملكك في كش!' : 'دورك';
  } else {
    status = `دور ${COLOUR_NAME[turn]}${game.chess.inCheck() ? '، والملك في كش!' : ''}`;
  }

  return (
    <div className="mx-auto flex w-full max-w-[36rem] flex-col gap-4">
      {mode !== 'online' && (
        <HeaderPortal>
          <HeaderButton icon={Undo2} onClick={takeBack} disabled={!moves.length} title="التراجع عن آخر نقلة">
            <span className="max-sm:sr-only">تراجع</span>
          </HeaderButton>
          <HeaderButton icon={FlipVertical2} onClick={() => setFlipped((f) => !f)} active={flipped} title="قلب الرقعة">
            <span className="max-sm:sr-only">قلب الرقعة</span>
          </HeaderButton>
          <HeaderButton icon={RotateCcw} onClick={() => void startOver()} title="لعبة جديدة">
            <span className="max-sm:sr-only">لعبة جديدة</span>
          </HeaderButton>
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
            <SideMark side={game.outcome?.winner ?? turn} className="h-6 w-6" />
            <p className="flex-1 text-sm font-bold">{status}</p>
            {mode === 'computer' && !over && (
              <p className="text-xs text-muted-foreground">
                تلعب بـ<span className="font-bold">{COLOUR_NAME[human]}</span>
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

          <ChessBoard
            fen={game.chess.fen()}
            orientation={orientation}
            movable={canMove ? turn : null}
            onMove={play}
            lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
            animateLastMove={mode === 'computer' && computerPly === moves.length}
            label={mode === 'computer' ? `رقعة الشطرنج: تلعب بـ${COLOUR_NAME[human]}` : 'رقعة الشطرنج'}
          />

          <MoveList sans={game.history.map((move) => move.san)} />

          <p className="text-center text-xs text-muted-foreground">
            {mode === 'friend'
              ? 'العبا بالتناوب على هذا الجهاز، واقلبا الرقعة إن شئتما. للعب عن بُعد اختر «أونلاين».'
              : 'المس القطعة ثم الخانة، أو اسحبها. الأسهم وEnter تعمل أيضاً.'}
          </p>
        </>
      )}
    </div>
  );
}
