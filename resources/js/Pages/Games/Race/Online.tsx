import React from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Bot, Eye, LogIn, Play, Share2, Trophy, UserMinus, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { Button } from '@/Components/ui/button';
import { cardLeaderboardPath, cardLobbyPath, cardTablePath } from '@/Domain/cards/api';
import type { CardTable, RaceGameSlug } from '@/Domain/cards/types';
import { googleLoginHref } from '@/Lib/authRedirect';
import { confirmDialog } from '@/Lib/confirm';
import { shareOrCopy } from '@/Lib/webShare';
import GameShell from '../_components/GameShell';
import HeaderButton from '../_components/HeaderButton';
import HeaderPortal from '../_components/HeaderPortal';
import { BarsisRules } from '../_components/Barsis';
import { LudoRules } from '../_components/Ludo';
import { Delta, actionClass } from '../_components/arbaa/parts';
import { CardHandleLink } from '../_components/cards/parts';
import { RACE_COLORS } from '../_components/race/colors';
import RacePlay from '../_components/race/RacePlay';
import { armOf } from '../_lib/barsis';
import { GAME_TITLE, endText, statusText, totalsText } from '../_lib/cardOnline';
import { colorOf } from '../_lib/ludo';
import { describeRaceChange, tableNames, type RaceState } from '../_lib/raceText';
import { useOnlineTable } from '../_lib/useOnlineTable';

/**
 * /games/{ludo,barsis}/play/{code}: one online table. Before the start, the
 * seats with sit buttons and the creator's start; then the board, driven by
 * the server: the viewer rolls and moves on its turn, the computer plays the
 * empty seats and anyone who ran out of time.
 */
export default function Online({ table: initial }: { table: CardTable }) {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  const { table, api, busy, announcement, syncError, hasHandle, timeLeft, act } = useOnlineTable(initial, user, describeRaceChange);
  const game = table.game as RaceGameSlug;
  const code = table.code;
  const me = table.my_seat;
  const creator = me !== null && me === table.creator_seat;
  const rules = game === 'barsis' ? <BarsisRules /> : <LudoRules />;
  const players = table.seats.length;
  const colorOfSeat = (seat: number) => (game === 'barsis' ? armOf(players, seat) : colorOf(players, seat));

  const share = async () => {
    const url = new URL(cardTablePath(game, code), window.location.origin).toString();
    const text =
      table.status === 'waiting'
        ? `تعال العب ${GAME_TITLE[game]} معي أونلاين على المساحة السورية، في مقعد فاضي:`
        : `طاولة ${GAME_TITLE[game]} أونلاين على المساحة السورية`;
    await shareOrCopy({ title: GAME_TITLE[game], text, url }, { successMessage: table.status === 'waiting' ? 'نُسخ رابط الدعوة' : 'نُسخ رابط الطاولة' });
  };

  const cancel = async () => {
    const confirmed = await confirmDialog({
      title: 'إلغاء الطاولة؟',
      description: 'لن يتمكن أحد من الجلوس إليها بعد إلغائها.',
      confirmText: 'إلغاء الطاولة',
      cancelText: 'إبقاؤها',
      destructive: true,
    });
    if (confirmed) await act(() => api.cancel(code), 'تعذّر إلغاء الطاولة.', 'أُلغيت الطاولة.');
  };

  const start = async () => {
    const empty = table.seats.filter((s) => !s.player).length;
    if (empty > 0) {
      const confirmed = await confirmDialog({
        title: 'ابدأ اللعب الآن؟',
        description: `يلعب الحاسوب في ${empty === 1 ? 'المقعد الفارغ' : `المقاعد الفارغة (${empty})`}، ولا يجلس أحد بعد البدء.`,
        confirmText: 'ابدأ',
        cancelText: 'انتظر اللاعبين',
      });
      if (!confirmed) return;
    }
    await act(() => api.start(code), 'تعذّر بدء اللعب.');
  };

  const headerActions = (
    <HeaderPortal>
      <HeaderButton icon={Share2} onClick={() => void share()} title={table.status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط الطاولة'}>
        {table.status === 'waiting' ? 'رابط الدعوة' : 'مشاركة'}
      </HeaderButton>
      <Link
        href={cardLeaderboardPath(game)}
        className="flex shrink-0 items-center gap-1.5 rounded-xl border border-input bg-background px-3 py-2 text-xs font-bold text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <Trophy className="h-4 w-4" aria-hidden />
        المتصدرون
      </Link>
    </HeaderPortal>
  );

  const errorLine = syncError && (
    <p role="status" className="text-center text-xs text-destructive">
      تعذّر تحديث الطاولة، نعيد المحاولة تلقائياً…
    </p>
  );

  if (table.status === 'waiting' || table.status === 'cancelled' || !table.state) {
    return (
      <MainLayout>
        <GameShell slug={game} width="default" rules={rules} trail={[{ label: 'طاولة أونلاين' }]} subtitle="طاولة أونلاين">
          {headerActions}
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            <p className="sr-only" aria-live="polite">
              {announcement}
            </p>
            {table.status !== 'waiting' ? (
              <div className="rounded-2xl border border-border bg-card p-4 text-sm">
                <p className="font-bold">{endText(table)}</p>
                <Link href={cardLobbyPath(game)} className={actionClass('primary', 'mt-3')}>
                  طاولة جديدة
                </Link>
              </div>
            ) : (
              <>
                <p className="text-sm font-bold">{statusText(table)}</p>
                <ul className="grid gap-2 sm:grid-cols-2" aria-label="مقاعد الطاولة">
                  {table.seats.map((entry) => (
                    <li key={entry.seat} className="flex min-h-16 items-center gap-2 rounded-2xl border border-border bg-card p-3 text-sm">
                      <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: RACE_COLORS[colorOfSeat(entry.seat)] }} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        {entry.player ? (
                          <>
                            <CardHandleLink game={game} player={entry.player} />
                            <span className="block text-xs text-muted-foreground">
                              Elo <span dir="ltr">{entry.player.rating}</span>
                              {entry.seat === me && ' · أنت'}
                              {entry.seat === table.creator_seat && ' · صاحب الطاولة'}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">مقعد فارغ</span>
                        )}
                        {table.teams && <span className="block text-[10px] font-bold text-muted-foreground">{entry.seat % 2 === 0 ? 'الفريق الأول' : 'الفريق الثاني'}</span>}
                      </div>
                      {!entry.player && !!user && hasHandle === true && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void act(() => api.join(code, entry.seat), 'تعذّر الجلوس.', me === null ? 'جلست إلى الطاولة.' : undefined)}
                          className={actionClass(me === null ? 'primary' : 'quiet', 'min-h-9 px-3 text-xs')}
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden />
                          {me === null ? 'اجلس هنا' : 'انتقل إلى هنا'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {!user ? (
                  <a href={googleLoginHref(cardTablePath(game, code))} className={actionClass('primary')}>
                    <LogIn className="h-4 w-4" aria-hidden />
                    سجّل الدخول لتجلس إلى الطاولة
                  </a>
                ) : hasHandle === false ? (
                  <Link href={cardLobbyPath(game)} className={actionClass('primary')}>
                    اختر اسماً مستعاراً أولاً
                  </Link>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {creator && (
                    <>
                      <button type="button" onClick={() => void start()} disabled={busy} className={actionClass('primary', 'flex-1')}>
                        <Play className="h-4 w-4" aria-hidden />
                        ابدأ اللعب
                      </button>
                      <button type="button" onClick={() => void cancel()} disabled={busy} className={actionClass('quiet')}>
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
                  <button type="button" onClick={() => void share()} className={actionClass(creator ? 'quiet' : 'primary')}>
                    <Share2 className="h-4 w-4" aria-hidden />
                    انسخ رابط الدعوة
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {table.teams ? 'المتقابلان شريكان (المقعدان 1 و3 ضد 2 و4). ' : ''}أرسل رابط هذه الصفحة لمن تريد أن يلعب معك. تبدأ اللعبة حين
                  تمتلئ المقاعد، أو حين يبدأها صاحب الطاولة فيلعب الحاسوب في المقاعد الفارغة.
                </p>
              </>
            )}
            {errorLine}
          </div>
        </GameShell>
      </MainLayout>
    );
  }

  const state = table.state as RaceState;
  const names = tableNames(table);
  const away = me !== null && table.status === 'active' && table.seats[me].away;
  const legal = table.legal;
  const change = me === null ? null : (table.rating_changes?.[me] ?? null);

  let footer: React.ReactNode;
  if (table.status !== 'active') {
    footer = (
      <div className="w-full rounded-2xl border border-primary/30 bg-primary/5 p-4 text-center">
        <p className="text-lg font-black text-primary">{endText(table)}</p>
        {table.result && <p className="mt-1 text-xs text-muted-foreground">التقدّم: {totalsText(table)}</p>}
        {table.rated && change !== null && (
          <p className="mt-1 text-xs text-muted-foreground">
            تغيّر تصنيفك: <Delta value={change} />
          </p>
        )}
        {!table.rated && table.end_reason === 'complete' && <p className="mt-1 text-xs text-muted-foreground">طاولة غير محتسبة في التصنيف.</p>}
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Link href={cardLobbyPath(game)} className={actionClass('primary')}>
            طاولة جديدة
          </Link>
          <Link href={cardLeaderboardPath(game)} className={actionClass('quiet')}>
            المتصدرون
          </Link>
        </div>
      </div>
    );
  } else if (away) {
    footer = (
      <div role="status" className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-primary bg-primary/5 px-4 py-3 text-sm">
        <Bot className="h-5 w-5 text-primary" aria-hidden />
        <span className="font-bold">انتهى وقتك، والحاسوب يلعب عنك.</span>
        <Button size="sm" onClick={() => void act(() => api.reclaim(code), 'تعذّر استعادة مقعدك.')} disabled={busy}>
          رجعت، أكمل اللعب
        </Button>
      </div>
    );
  } else if (table.turn !== me) {
    footer = <p className="text-sm text-muted-foreground">{statusText(table)}</p>;
  }

  return (
    <MainLayout>
      <GameShell slug={game} width="default" rules={rules} trail={[{ label: 'طاولة أونلاين' }]}>
        {headerActions}
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          <RacePlay
            state={state}
            seats={table.seats.map((s) => ({ name: s.seat === me ? `${names[s.seat]} (أنت)` : names[s.seat], bot: s.bot, away: s.away }))}
            mySeat={me}
            turn={table.status === 'active' ? table.turn : null}
            canRoll={!!legal?.roll}
            moves={legal?.moves ?? []}
            busy={busy}
            timeLeft={timeLeft}
            teams={table.teams}
            onRoll={() => void act(() => api.act(code, table.step, { type: 'roll' }), 'تعذّر رمي النرد.')}
            onMove={(move) => void act(() => api.act(code, table.step, { type: 'move', piece: move.piece, index: move.index }), 'تعذّر تحريك القطعة.')}
            footer={footer}
          />
          {me === null && (
            <p className="flex items-center justify-center gap-2 pb-1 text-xs text-muted-foreground">
              <Eye className="h-3.5 w-3.5" aria-hidden />
              تشاهد الطاولة.
              {!user && (
                <a href={googleLoginHref(cardTablePath(game, code))} className="font-bold text-primary underline-offset-4 hover:underline">
                  سجّل الدخول
                </a>
              )}
            </p>
          )}
          {errorLine}
        </div>
      </GameShell>
    </MainLayout>
  );
}
