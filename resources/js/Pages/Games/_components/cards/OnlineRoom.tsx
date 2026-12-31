import React from 'react';
import { Link } from '@inertiajs/react';
import { LogIn, Play, Share2, Trophy, UserMinus, X } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { cardLeaderboardPath, cardLobbyPath, cardTablePath } from '@/Domain/cards/api';
import type { CardTable } from '@/Domain/cards/types';
import { googleLoginHref } from '@/Lib/authRedirect';
import { confirmDialog } from '@/Lib/confirm';
import { shareOrCopy } from '@/Lib/webShare';
import { GAME_TITLE, endText, statusText } from '../../_lib/cardOnline';
import type { OnlineTable } from '../../_lib/useOnlineTable';
import GameShell from '../GameShell';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';
import { actionClass } from '../arbaa/parts';
import WaitingSeats from './WaitingSeats';

async function share({ game, code, status }: CardTable): Promise<void> {
  const url = new URL(cardTablePath(game, code), window.location.origin).toString();
  const waiting = status === 'waiting';
  const text = waiting
    ? `تعال العب ${GAME_TITLE[game]} معي أونلاين على المساحة السورية، في مقعد فاضي:`
    : `طاولة ${GAME_TITLE[game]} أونلاين على المساحة السورية`;
  await shareOrCopy({ title: GAME_TITLE[game], text, url }, { successMessage: waiting ? 'نُسخ رابط الدعوة' : 'نُسخ رابط الطاولة' });
}

async function cancel({ act, api, table }: OnlineTable): Promise<void> {
  const confirmed = await confirmDialog({
    title: 'إلغاء الطاولة؟',
    description: 'لن يتمكن أحد من الجلوس إليها بعد إلغائها.',
    confirmText: 'إلغاء الطاولة',
    cancelText: 'إبقاؤها',
    destructive: true,
  });
  if (confirmed) await act(() => api.cancel(table.code), 'تعذّر إلغاء الطاولة.', 'أُلغيت الطاولة.');
}

async function start({ act, api, table }: OnlineTable, confirmText: string): Promise<void> {
  const empty = table.seats.filter((seat) => !seat.player).length;
  if (empty > 0) {
    const confirmed = await confirmDialog({
      title: 'ابدأ اللعب الآن؟',
      description: `يلعب الحاسوب في ${empty === 1 ? 'المقعد الفارغ' : `المقاعد الفارغة (${empty})`}، ولا يجلس أحد بعد البدء.`,
      confirmText,
      cancelText: 'انتظر اللاعبين',
    });
    if (!confirmed) return;
  }
  await act(() => api.start(table.code), 'تعذّر بدء اللعب.');
}

/** Before the start: who sits where, and what the viewer can do about it. */
function Waiting({ online, signedIn, startText }: Pick<OnlineRoomProps, 'online' | 'signedIn' | 'startText'>): React.ReactElement {
  const { table, api, busy, hasHandle, act } = online;
  const { game, code, my_seat: me } = table;
  const creator = me !== null && me === table.creator_seat;
  return (
    <>
      <p className="text-center font-bold">{statusText(table)}</p>
      <WaitingSeats
        table={table}
        busy={busy}
        canSit={signedIn && hasHandle === true}
        onSit={(seat) => void act(() => api.join(code, seat), 'تعذّر الجلوس.', me === null ? 'جلست إلى الطاولة.' : undefined)}
      />
      {!signedIn ? (
        <a href={googleLoginHref(cardTablePath(game, code))} className={actionClass('primary')}>
          <LogIn className="h-4 w-4" aria-hidden />
          سجّل الدخول لتجلس إلى الطاولة
        </a>
      ) : hasHandle === false ? (
        <Link href={cardLobbyPath(game)} className={actionClass('primary')}>
          اختر اسماً مستعاراً أولاً
        </Link>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2">
        {creator && (
          <>
            <button type="button" onClick={() => void start(online, startText)} disabled={busy} className={actionClass('primary', 'flex-1')}>
              <Play className="h-4 w-4" aria-hidden />
              ابدأ اللعب
            </button>
            <button type="button" onClick={() => void cancel(online)} disabled={busy} className={actionClass('quiet')}>
              <X className="h-4 w-4" aria-hidden />
              إلغاء الطاولة
            </button>
          </>
        )}
        {me !== null && !creator && (
          <button type="button" onClick={() => void act(() => api.leave(code), 'تعذّر مغادرة المقعد.')} disabled={busy} className={actionClass('quiet')}>
            <UserMinus className="h-4 w-4" aria-hidden />
            غادر المقعد
          </button>
        )}
        <button type="button" onClick={() => void share(table)} className={actionClass(creator ? 'quiet' : 'primary')}>
          <Share2 className="h-4 w-4" aria-hidden />
          انسخ رابط الدعوة
        </button>
      </div>
    </>
  );
}

interface OnlineRoomProps {
  online: OnlineTable;
  signedIn: boolean;
  rules: React.ReactNode;
  /** The button that starts with the computer in the empty seats. */
  startText: string;
  /** The table itself, once it has started. */
  children: React.ReactNode;
}

/** The page of one online table of any game: the seats until it starts, then the table. */
export default function OnlineRoom({ online, signedIn, rules, startText, children }: OnlineRoomProps): React.ReactElement {
  const { table, announcement, syncError } = online;
  const { game, status } = table;
  const started = status !== 'waiting' && status !== 'cancelled' && table.state !== null;
  return (
    <MainLayout>
      <GameShell slug={game} width="default" rules={rules} fit={started} scored={started} world trail={[{ label: 'طاولة أونلاين' }]}>
        <HeaderPortal>
          <HeaderButton icon={Share2} onClick={() => void share(table)} title={status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط الطاولة'}>
            {status === 'waiting' ? 'رابط الدعوة' : 'مشاركة'}
          </HeaderButton>
          <Link
            href={cardLeaderboardPath(game)}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-input bg-background px-3 py-2 text-xs font-bold text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <Trophy className="h-4 w-4" aria-hidden />
            <span>المتصدرون</span>
          </Link>
        </HeaderPortal>
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
        {started ? (
          children
        ) : (
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            {status === 'waiting' ? (
              <Waiting online={online} signedIn={signedIn} startText={startText} />
            ) : (
              <div className="rounded-2xl border border-border bg-card p-4 text-sm">
                <p className="font-bold">{endText(table)}</p>
                <Link href={cardLobbyPath(game)} className={actionClass('primary', 'mt-3')}>
                  طاولة جديدة
                </Link>
              </div>
            )}
            {syncError && (
              <p role="status" className="text-center text-xs text-destructive">
                تعذّر تحديث الطاولة، نعيد المحاولة تلقائياً…
              </p>
            )}
          </div>
        )}
      </GameShell>
    </MainLayout>
  );
}
