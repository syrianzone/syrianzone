import React, { useEffect, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Eye, Flag, LogIn, Share2, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { ARBAA_LEADERBOARD_PATH, ARBAA_LOBBY_PATH, arbaaApi, arbaaGamePath } from '@/Domain/arbaa/api';
import type { ArbaaGame } from '@/Domain/arbaa/types';
import { googleLoginHref } from '@/Lib/authRedirect';
import { confirmDialog } from '@/Lib/confirm';
import { shareOrCopy } from '@/Lib/webShare';
import GameShell from '../_components/GameShell';
import HeaderButton from '../_components/HeaderButton';
import HeaderPortal from '../_components/HeaderPortal';
import ArbaaBoard from '../_components/arbaa/ArbaaBoard';
import ArbaaRules from '../_components/arbaa/ArbaaRules';
import { Disc } from '../_components/arbaa/Disc';
import MiniTin from '../_components/arbaa/MiniTin';
import { HandleLink, Rating, actionClass } from '../_components/arbaa/parts';
import DuelPlate from '../_components/duel/DuelPlate';
import WinBurst from '../_components/table/WinBurst';
import { landingRow, type Player } from '../_lib/arbaa';
import { PACE_LABEL, endText, formatCountdown, formatDelta, isLive, nameOf, playerRef, ratingChangeFor, winningCells } from '../_lib/arbaaOnline';
import { useArbaaOnline, type ArbaaOnline } from '../_lib/useArbaaOnline';
import { dropMoment } from '../_lib/gameSounds';
import { useSoundOn } from '../_lib/useSoundOn';
import '../_components/table.css';
import '../_components/table/players.css';
import '../_components/match/match.css';

/** The four stand out this long before the result covers the board. */
const LOOK_MS = 1_900;

async function share(game: ArbaaGame): Promise<void> {
  const waiting = game.status === 'waiting';
  const url = new URL(arbaaGamePath(game.code), window.location.origin).toString();
  const text = waiting
    ? `تعال نلعب «الأربعة تربح» أونلاين على المساحة السورية (${PACE_LABEL[game.pace]}):`
    : `مباراة «الأربعة تربح»: ${nameOf(game, 1)} ضد ${nameOf(game, 2)}`;
  await shareOrCopy({ title: 'الأربعة تربح', text, url }, { successMessage: waiting ? 'نُسخ رابط الدعوة' : 'نُسخ رابط المباراة' });
}

async function resign({ game, act }: ArbaaOnline): Promise<void> {
  const confirmed = await confirmDialog({
    title: 'الاستسلام؟',
    description:
      game.moves.length < 2
        ? 'لم يلعب الطرفان بعد، فتنتهي المباراة دون أن تُحتسب في التصنيف.'
        : 'ستخسر هذه المباراة وتُحتسب الخسارة في تصنيفك.',
    confirmText: 'استسلام',
    cancelText: 'متابعة اللعب',
    destructive: true,
  });
  if (confirmed) await act(() => arbaaApi.resign(game.code), 'تعذّر الاستسلام.');
}

async function cancel({ game, act }: ArbaaOnline): Promise<void> {
  const confirmed = await confirmDialog({
    title: 'إلغاء الدعوة؟',
    description: 'لن يتمكن أحد من الانضمام إلى هذه المباراة بعد إلغائها.',
    confirmText: 'إلغاء المباراة',
    cancelText: 'إبقاؤها',
    destructive: true,
  });
  if (confirmed) await act(() => arbaaApi.cancel(game.code), 'تعذّر إلغاء المباراة.', 'أُلغيت المباراة.');
}

/** Over an empty tin, until somebody sits down: how to join, or how to bring somebody. */
function Invitation({ online, signedIn }: { online: ArbaaOnline; signedIn: boolean }): React.ReactElement | null {
  const { game, me, myHandle, meLoaded, busy, left, act } = online;
  if (!meLoaded) return null;
  return (
    <div className="sz-duel__ask">
      <p className="sz-duel__ask-kind">{`مباراة أونلاين ${PACE_LABEL[game.pace]}`}</p>
      {me !== null ? (
        <>
          <p>بانتظار خصم ينضم…</p>
          <button type="button" onClick={() => void share(game)} className={actionClass('primary', 'rounded-full')}>
            <Share2 className="size-5" aria-hidden />
            أرسل الدعوة
          </button>
        </>
      ) : !signedIn ? (
        <>
          <p>سجّل الدخول لتنضم إلى هذه المباراة.</p>
          <a href={googleLoginHref(arbaaGamePath(game.code))} className={actionClass('primary', 'rounded-full')}>
            <LogIn className="size-5" aria-hidden />
            تسجيل الدخول
          </a>
        </>
      ) : !myHandle ? (
        <>
          <p>الانضمام باسم مستعار.</p>
          <Link href={ARBAA_LOBBY_PATH} className={actionClass('primary', 'rounded-full')}>
            اختيار اسم مستعار
          </Link>
        </>
      ) : (
        <>
          <p>
            <bdi>{nameOf(game, 1)}</bdi> بانتظار خصم.
          </p>
          <button
            type="button"
            onClick={() => void act(() => arbaaApi.join(game.code), 'تعذّر الانضمام إلى المباراة.')}
            disabled={busy}
            className={actionClass('primary', 'rounded-full')}
          >
            <UserPlus className="size-5" aria-hidden />
            انضم إلى المباراة
          </button>
        </>
      )}
      {left !== null && (
        <p className="text-sm">
          تنتهي الدعوة بعد <bdi dir="ltr" className="tabular-nums">{formatCountdown(left)}</bdi>
        </p>
      )}
    </div>
  );
}

/** The end of an online game, over the board. */
function Result({ online }: { online: ArbaaOnline }): React.ReactElement {
  const { game, shown, me } = online;
  const change = me === null ? null : ratingChangeFor(game, me);
  return (
    <div className="sz-end__panel">
      {game.winner !== null && game.winner === me && <WinBurst marks={[<Disc key={0} player={me} />]} />}
      <div className="sz-tbl__result">
        <p className="sz-tbl__result-title sz-tbl__result-title--long">{endText(game, me)}</p>
        <div className="sz-end__score">{game.moves.length > 0 && <MiniTin state={shown} />}</div>
        {change !== null && (
          <p>
            تصنيفك <bdi dir="ltr">{formatDelta(change)}</bdi>
          </p>
        )}
        {game.status === 'finished' && !game.rated && game.end_reason !== 'aborted' && <p>مباراة غير محتسبة في التصنيف</p>}
        <div className="sz-end__keys">
          <Link href={ARBAA_LOBBY_PATH} className="sz-tbl__go inline-flex items-center justify-center">
            مباراة جديدة
          </Link>
          <Link href={ARBAA_LEADERBOARD_PATH} className="sz-end__share">
            المتصدرون
          </Link>
        </div>
      </div>
    </div>
  );
}

/** /games/arbaa/play/{code}: one online game, for its two players and whoever watches. */
export default function Online({ game: initial }: { game: ArbaaGame }): React.ReactElement {
  const signedIn = !!usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user;
  const online = useArbaaOnline(initial, signedIn);
  const { game, shown, me, meLoaded, live, left, playable, busy, announcement, syncError, drop } = online;
  const active = game.status === 'active';
  const near: Player = me ?? 1;
  const far: Player = near === 1 ? 2 : 1;

  /** The result covers the board at once when the page opens on a finished game. */
  const [ended, setEnded] = useState(!isLive(initial));
  useEffect(() => {
    if (live) return;
    const timer = window.setTimeout(() => setEnded(true), LOOK_MS);
    return () => window.clearTimeout(timer);
  }, [live]);

  const last = shown.moves[shown.moves.length - 1];
  useSoundOn(shown.moves.length, 'drop', last === undefined ? undefined : dropMoment(landingRow(shown.board, last) + 1, last));
  useSoundOn(active && me === game.turn, 'turn');
  useSoundOn(ended && me !== null && game.winner !== null && game.winner !== me, 'loss');

  const plate = (side: Player): React.ReactElement => {
    const ref = playerRef(game, side);
    const change = ratingChangeFor(game, side);
    return (
      <DuelPlate
        side={side === near ? 'near' : 'far'}
        name={side === me ? 'أنت' : ref ? <HandleLink player={ref} className="text-inherit" /> : 'بانتظار خصم…'}
        note={
          ref && (
            <>
              <span className="sr-only">التصنيف </span>
              <Rating value={ref.rating} /> {change !== null && <bdi dir="ltr">{formatDelta(change)}</bdi>}
            </>
          )
        }
        mark={<Disc player={side} />}
        turn={active && game.turn === side}
        fuse={left === null ? undefined : left / (game.turn_seconds * 1000)}
        clock={left === null || !active || game.turn !== side ? null : formatCountdown(left)}
      />
    );
  };

  return (
    <MainLayout>
      <GameShell slug="arbaa" width="default" rules={<ArbaaRules />} fit world trail={[{ label: 'مباراة أونلاين' }]}>
        <HeaderPortal>
          {me !== null && active && (
            <HeaderButton icon={Flag} onClick={() => void resign(online)} disabled={busy} title="الاستسلام وإنهاء المباراة">
              استسلام
            </HeaderButton>
          )}
          {me === 1 && game.status === 'waiting' && (
            <HeaderButton icon={X} onClick={() => void cancel(online)} disabled={busy} title="إلغاء الدعوة">
              إلغاء
            </HeaderButton>
          )}
          <HeaderButton icon={Share2} onClick={() => void share(game)} title={game.status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط المباراة'}>
            {game.status === 'waiting' ? 'رابط الدعوة' : 'مشاركة'}
          </HeaderButton>
        </HeaderPortal>
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
        <div className="sz-duel__table">
          <div className="sz-duel__stage sz-arbaa" inert={ended}>
            {plate(far)}
            <div className="sz-duel__board">
              <div className="relative">
                <ArbaaBoard
                  state={shown}
                  playable={playable}
                  onDrop={(col) => void drop(col)}
                  winning={winningCells(game, shown)}
                  label={playable ? 'لوحة اللعب: دورك، سبعة أعمدة مرقّمة من اليمين' : undefined}
                />
                {game.status === 'waiting' && <Invitation online={online} signedIn={signedIn} />}
              </div>
            </div>
            {plate(near)}
            <div className="sz-duel__keys">
              {meLoaded && me === null && active && (
                <span className="flex items-center gap-2 text-sm font-bold">
                  <Eye className="size-4" aria-hidden />
                  مشاهدة
                </span>
              )}
            </div>
          </div>
          {ended && <Result online={online} />}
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
