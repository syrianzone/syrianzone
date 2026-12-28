import React, { useEffect, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Eye, Flag, FlipVertical2, Handshake, LogIn, Share2, Trophy, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { CHESS_LEADERBOARD_PATH, CHESS_LOBBY_PATH, chessApi, chessGamePath } from '@/Domain/chess/api';
import type { ChessGame, ChessSide } from '@/Domain/chess/types';
import { googleLoginHref } from '@/Lib/authRedirect';
import { confirmDialog } from '@/Lib/confirm';
import { shareOrCopy } from '@/Lib/webShare';
import GameShell from '../_components/GameShell';
import HeaderButton from '../_components/HeaderButton';
import HeaderPortal from '../_components/HeaderPortal';
import ChessPiece from '../_components/chess/ChessPiece';
import ChessRules from '../_components/chess/ChessRules';
import ChessStage from '../_components/chess/ChessStage';
import LookMenu from '../_components/chess/LookMenu';
import MatchReactions from '../_components/chess/MatchReactions';
import Matchmaking from '../_components/chess/Matchmaking';
import MiniBoard from '../_components/chess/MiniBoard';
import { HandleLink, Rating, actionClass } from '../_components/chess/parts';
import DuelPlate from '../_components/duel/DuelPlate';
import WinBurst from '../_components/table/WinBurst';
import { COLOUR_NAME, other } from '../_lib/chess';
import { useChessAppearance } from '../_lib/chessAppearance';
import { PACE_LABEL, endText, formatClock, formatCountdown, formatDelta, isLive, nameOf, playerRef, ratingChangeFor, statusText } from '../_lib/chessOnline';
import { LOW_TIME_MS, useChessOnline, type ChessOnline } from '../_lib/useChessOnline';
import { useReview } from '../_lib/useReview';
import { useSoundOn } from '../_lib/useSoundOn';
import '../_components/table.css';
import '../_components/table/players.css';
import '../_components/match/match.css';

/** The last move and the fallen king are seen this long before the result covers the board. */
const LOOK_MS = 1_900;

async function share(game: ChessGame): Promise<void> {
  const waiting = game.status === 'waiting';
  const url = new URL(chessGamePath(game.code), window.location.origin).toString();
  const text = waiting
    ? `تعال نلعب شطرنج أونلاين على المساحة السورية (${PACE_LABEL[game.pace]}):`
    : `مباراة شطرنج: ${nameOf(game, 'w')} ضد ${nameOf(game, 'b')}`;
  await shareOrCopy({ title: 'شطرنج', text, url }, { successMessage: waiting ? 'نُسخ رابط الدعوة' : 'نُسخ رابط المباراة' });
}

async function resign({ game, act }: ChessOnline): Promise<void> {
  const early = game.moves.length < 2;
  const confirmed = await confirmDialog({
    title: early ? 'إلغاء المباراة؟' : 'الاستسلام؟',
    description: early
      ? 'لم يلعب الطرفان بعد، فتنتهي المباراة دون أن تُحتسب في التصنيف.'
      : 'ستخسر هذه المباراة وتُحتسب الخسارة في تصنيفك.',
    confirmText: early ? 'إلغاء المباراة' : 'استسلام',
    cancelText: 'متابعة اللعب',
    destructive: true,
  });
  if (confirmed) await act(() => chessApi.resign(game.code), 'تعذّر الاستسلام.');
}

const draw = ({ game, act }: ChessOnline, action: 'offer' | 'accept' | 'decline'): Promise<void> =>
  act(
    () => chessApi.draw(game.code, action),
    'تعذّر تنفيذ طلب التعادل.',
    { offer: 'أُرسل عرض التعادل.', accept: undefined, decline: 'رُفض عرض التعادل.' }[action],
  );

/** The search for an opponent, for whoever started it. */
function Search({ online }: { online: ChessOnline }): React.ReactElement {
  const { game, busy, waitingLeft, act } = online;
  const ended = waitingLeft === 0;
  return (
    <>
      <p aria-live="polite" className="text-lg font-extrabold">
        {ended ? 'انتهى وقت البحث' : 'جارٍ البحث عن خصم…'}
      </p>
      {!ended && (
        <span role="timer" dir="ltr" className="text-3xl font-bold tabular-nums">
          {formatCountdown(waitingLeft ?? 60_000)}
        </span>
      )}
      {ended ? (
        <Link href={CHESS_LOBBY_PATH} className={actionClass('primary', 'rounded-full')}>
          العودة إلى الردهة
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => void act(() => chessApi.cancel(game.code), 'تعذّر إيقاف البحث.', 'توقّف البحث.')}
          disabled={busy}
          className={actionClass('quiet', 'rounded-full')}
        >
          <X className="size-5" aria-hidden />
          إيقاف البحث
        </button>
      )}
    </>
  );
}

/** Over the board until somebody sits down: the search, or how to join it. */
function Invitation({ online, signedIn }: { online: ChessOnline; signedIn: boolean }): React.ReactElement | null {
  const { game, me, myHandle, meLoaded, busy, act } = online;
  if (!meLoaded) return null;
  return (
    <div className="sz-duel__ask">
      <p className="sz-duel__ask-kind">{`مباراة أونلاين ${PACE_LABEL[game.pace]}`}</p>
      {me !== null ? (
        <Search online={online} />
      ) : !signedIn ? (
        <>
          <p>سجّل الدخول لتنضم إلى هذه المباراة.</p>
          <a href={googleLoginHref(chessGamePath(game.code))} className={actionClass('primary', 'rounded-full')}>
            <LogIn className="size-5" aria-hidden />
            تسجيل الدخول
          </a>
        </>
      ) : !myHandle ? (
        <>
          <p>الانضمام باسم مستعار.</p>
          <Link href={CHESS_LOBBY_PATH} className={actionClass('primary', 'rounded-full')}>
            اختيار اسم مستعار
          </Link>
        </>
      ) : (
        <>
          <p>
            <bdi>{nameOf(game, game.creator)}</bdi> بانتظار خصم يلعب بـ{COLOUR_NAME[other(game.creator)]}.
          </p>
          <button
            type="button"
            onClick={() => void act(() => chessApi.join(game.code), 'تعذّر الانضمام إلى المباراة.')}
            disabled={busy}
            className={actionClass('primary', 'rounded-full')}
          >
            <UserPlus className="size-5" aria-hidden />
            انضم إلى المباراة
          </button>
        </>
      )}
    </div>
  );
}

/** The end of an online game, over the board. */
function Result({ online, orientation, hidden, onReview }: { online: ChessOnline; orientation: ChessSide; hidden: boolean; onReview: () => void }): React.ReactElement {
  const { game, shown, me, myHandle } = online;
  const change = me === null ? null : ratingChangeFor(game, me);
  return (
    <div className="sz-end__panel" hidden={hidden}>
      {game.winner !== null && game.winner === me && (
        <WinBurst marks={(['q', 'n', 'p'] as const).map((type) => <ChessPiece key={type} set="pearl" type={type} colour={me} />)} />
      )}
      <div className="sz-tbl__result">
        <p className="sz-tbl__result-title sz-tbl__result-title--long">{endText(game, me)}</p>
        <div className="sz-end__score">
          {game.moves.length > 0 && (
            <button type="button" onClick={onReview} className="sz-chess-review">
              <MiniBoard fen={shown.chess.fen()} orientation={orientation} />
              <span className="sz-chess-review__go">مراجعة النقلات</span>
            </button>
          )}
        </div>
        {change !== null && (
          <p>
            تصنيفك <bdi dir="ltr">{formatDelta(change)}</bdi>
          </p>
        )}
        {game.status === 'finished' && !game.rated && game.end_reason !== 'aborted' && <p>مباراة غير محتسبة في التصنيف</p>}
        <div className="sz-end__keys">
          {me !== null && myHandle && game.pace !== 'daily' ? (
            <Matchmaking handle={myHandle} retry={game.pace} />
          ) : (
            <Link href={CHESS_LOBBY_PATH} className="sz-tbl__go inline-flex items-center justify-center">
              مباراة جديدة
            </Link>
          )}
          <Link href={CHESS_LEADERBOARD_PATH} className="sz-end__share">
            المتصدرون
          </Link>
        </div>
      </div>
    </div>
  );
}

/** What the reader can do beside the moves: answer a draw, give up, react, or turn the board as a spectator. */
function Keys({ online, orientation, onFlip, onResult }: { online: ChessOnline; orientation: ChessSide; onFlip: () => void; onResult?: () => void }): React.ReactElement {
  const { game, me, meLoaded, busy } = online;
  if (onResult)
    return (
      <button type="button" onClick={onResult} className="sz-duel__key">
        <Trophy className="size-5" aria-hidden />
        النتيجة
      </button>
    );
  if (me === null)
    return (
      <>
        {meLoaded && game.status === 'active' && (
          <span className="flex items-center gap-1.5 text-sm font-bold">
            <Eye className="size-4" aria-hidden />
            مشاهدة
          </span>
        )}
        <button type="button" onClick={onFlip} className="sz-duel__key" aria-label="اقلب الرقعة">
          <FlipVertical2 className="size-5" aria-hidden />
        </button>
      </>
    );
  if (game.status !== 'active') return <MatchReactions game={game} me={me} orientation={orientation} />;
  if (game.draw_offer === other(me))
    return (
      <>
        <button type="button" onClick={() => void draw(online, 'accept')} disabled={busy} className="sz-duel__key sz-duel__key--lamp">
          قبول التعادل
        </button>
        <button type="button" onClick={() => void draw(online, 'decline')} disabled={busy} className="sz-duel__key">
          رفض
        </button>
      </>
    );
  return (
    <>
      <MatchReactions game={game} me={me} orientation={orientation} />
      {game.moves.length >= 2 && (
        <button type="button" onClick={() => void draw(online, 'offer')} disabled={busy || game.draw_offer === me} className="sz-duel__key" aria-label="عرض التعادل على الخصم">
          <Handshake className="size-5" aria-hidden />
        </button>
      )}
      <button type="button" onClick={() => void resign(online)} disabled={busy} className="sz-duel__key" aria-label={game.moves.length < 2 ? 'إلغاء المباراة' : 'استسلام'}>
        {game.moves.length < 2 ? <X className="size-5" aria-hidden /> : <Flag className="size-5" aria-hidden />}
      </button>
    </>
  );
}

/** One of the two players: who, their rating or what they wait for, and their clock. */
function Plate({ online, side, place }: { online: ChessOnline; side: ChessSide; place: 'near' | 'far' }): React.ReactElement {
  const { game, me, clocks, firstMove } = online;
  const [{ pieces }] = useChessAppearance();
  const ref = playerRef(game, side);
  const change = ratingChangeFor(game, side);
  const turn = game.status === 'active' && game.turn === side;
  const running = turn && game.clock.running === side;
  const left = clocks?.[side] ?? (side === 'w' ? game.clock.white_ms : game.clock.black_ms);
  const daily = game.pace === 'daily';
  const first = turn && firstMove !== null;
  return (
    <DuelPlate
      side={place}
      seat={side}
      name={side === me ? 'أنت' : ref ? <HandleLink player={ref} className="text-inherit" /> : 'بانتظار خصم…'}
      note={
        ref &&
        (game.draw_offer === side && game.status === 'active' ? (
          'يعرض التعادل'
        ) : first ? (
          <>
            للنقلة الأولى <bdi dir="ltr">{formatCountdown(firstMove)}</bdi>
          </>
        ) : (
          <>
            <span className="sr-only">التصنيف </span>
            <Rating value={ref.rating} /> {change !== null && <bdi dir="ltr">{formatDelta(change)}</bdi>}
          </>
        ))
      }
      mark={<ChessPiece set={pieces} type="k" colour={side} />}
      turn={turn}
      clock={daily ? (running ? formatCountdown(left) : null) : formatClock(left)}
      low={running && !daily && left < LOW_TIME_MS}
    />
  );
}

function OnlineGame({ game: initial }: { game: ChessGame }): React.ReactElement {
  const signedIn = !!usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user;
  const online = useChessOnline(initial, signedIn);
  const { game, shown, me, meLoaded, live, playable, announcement, syncError } = online;
  const [flipped, setFlipped] = useState(false);
  const orientation: ChessSide = me ?? (flipped ? 'b' : 'w');
  const review = useReview(shown.history.length);

  /** The result covers the board at once when the page opens on a finished game. */
  const [ended, setEnded] = useState(!isLive(initial));
  const [reviewing, setReviewing] = useState(false);
  const covered = ended && !reviewing;
  useEffect(() => {
    if (live) return;
    const timer = window.setTimeout(() => setEnded(true), LOOK_MS);
    return () => window.clearTimeout(timer);
  }, [live]);
  useSoundOn(ended && me !== null && game.winner !== null && game.winner !== me, 'loss');
  useSoundOn(ended && game.status === 'finished' && game.winner === null, 'draw');

  return (
    <MainLayout>
      <GameShell slug="chess" width="default" rules={<ChessRules />} fit world trail={[{ label: 'مباراة أونلاين' }]}>
        <HeaderPortal>
          <HeaderButton icon={Share2} onClick={() => void share(game)} title={game.status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط المباراة'}>
            {game.status === 'waiting' ? 'رابط الدعوة' : 'مشاركة'}
          </HeaderButton>
          <LookMenu />
        </HeaderPortal>
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
        <div className="sz-duel__table">
          <ChessStage
            orientation={orientation}
            history={shown.history}
            review={review}
            movable={playable ? me : null}
            onMove={(uci) => void online.move(uci)}
            label={`رقعة الشطرنج: ${statusText(game, me)}${playable ? `، تلعب بـ${COLOUR_NAME[game.turn]}` : ''}`}
            inert={covered}
            plate={(side, place) => <Plate online={online} side={side} place={place} />}
            keys={<Keys online={online} orientation={orientation} onFlip={() => setFlipped((was) => !was)} onResult={ended && reviewing ? () => setReviewing(false) : undefined} />}
          >
            {game.status === 'waiting' && <Invitation online={online} signedIn={signedIn} />}
          </ChessStage>
          {ended && <Result online={online} orientation={orientation} hidden={reviewing} onReview={() => setReviewing(true)} />}
        </div>
        {syncError && (
          <p role="status" className="shrink-0 pb-3 text-center text-sm font-bold">
            تعذّر تحديث المباراة، نعيد المحاولة تلقائياً…
          </p>
        )}
      </GameShell>
    </MainLayout>
  );
}

/** /games/chess/play/{code}: one online game, for its two players and whoever watches. A new search can go straight from one game to another, and nothing of the first may stay. */
export default function Online({ game }: { game: ChessGame }): React.ReactElement {
  return <OnlineGame key={game.code} game={game} />;
}
