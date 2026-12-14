import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Bot, Eye, LogIn, Play, Share2, Trophy, UserMinus, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { Button } from '@/Components/ui/button';
import { cardLeaderboardPath, cardLobbyPath, cardTablePath, cardsApi } from '@/Domain/cards/api';
import type { CardAction, CardPlay, CardStateBroadcast, CardTable, TarneebView, TrixView } from '@/Domain/cards/types';
import { RANK_LABEL, SUIT_LABEL, SUIT_NAME_AR, cardName, type Card, type Suit } from '@/Domain/games/cards';
import PlayingCard from '@/Domain/games/PlayingCard';
import { apiErrorMessage, apiErrorStatus } from '@/Lib/api';
import { googleLoginHref } from '@/Lib/authRedirect';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { shareOrCopy } from '@/Lib/webShare';
import { initEcho } from '@/echo';
import GameShell from '../_components/GameShell';
import HeaderButton from '../_components/HeaderButton';
import HeaderPortal from '../_components/HeaderPortal';
import { TarneebRules } from '../_components/Tarneeb';
import { TrixRules } from '../_components/Trix';
import { Delta, actionClass } from '../_components/arbaa/parts';
import { CardHandleLink } from '../_components/cards/parts';
import { readLargeCards } from '../_lib/cardDisplay';
import {
  CONTRACT_NAME,
  GAME_TITLE,
  cardOf,
  describeChange,
  endText,
  formatCountdown,
  isLive,
  isNewer,
  msUntil,
  screenPosition,
  seatAt,
  seatName,
  sortHand,
  statusText,
  totalsText,
  unitName,
  unitOf,
  unitsOf,
} from '../_lib/cardOnline';
import { tarneebScore, teamOf } from '../_lib/tarneeb';
import { CONTRACTS } from '../_lib/trix';
import { useCardDrag } from '../_lib/useCardDrag';
import '../_components/table.css';
import '../Trix/styles.css';
import './styles.css';

/** Poll interval without a live socket (or while the tab is hidden), and with one. */
const POLL_FAST_MS = 2_000;
const POLL_SLOW_MS = 15_000;
/** Screen positions: bottom, left, top, right. */
const POSITION_CLASS = ['sz-tbl__seat--south', 'sz-tbl__seat--west', 'sz-tbl__seat--north', 'sz-tbl__seat--east'];
const SLOT = ['s', 'w', 'n', 'e'];
const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

interface EchoLike {
  channel: (name: string) => { listen: (event: string, callback: (payload: CardStateBroadcast) => void) => unknown };
  leave: (name: string) => void;
  connector?: { pusher?: { connection?: { state?: string } } };
}

function socketConnected(): boolean {
  if (typeof window === 'undefined') return false;
  const echo = (window as unknown as { Echo?: EchoLike }).Echo;
  return echo?.connector?.pusher?.connection?.state === 'connected';
}

/** How a seat relates to the viewer: partner, left, right, or nothing for a spectator. */
function relation(table: CardTable, seat: number): string | null {
  const me = table.my_seat;
  if (me === null || seat === me) return seat === me ? 'أنت' : null;
  const position = screenPosition(seat, me);
  if (position === 2) return table.teams ? 'شريكك' : 'قبالك';
  return position === 1 ? 'يسارك' : 'يمينك';
}

export default function Online({ table: initial }: { table: CardTable }) {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  const [table, setTable] = useState<CardTable>(initial);
  const tableRef = useRef<CardTable>(initial);
  const skewRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [syncError, setSyncError] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [large, setLarge] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  /** Whether the signed-in viewer has a games handle (null until known). */
  const [hasHandle, setHasHandle] = useState<boolean | null>(null);
  const dueFetched = useRef<string | null>(null);

  const game = table.game;
  const api = useMemo(() => cardsApi(game), [game]);
  const code = table.code;

  const apply = useCallback((next: CardTable) => {
    const current = tableRef.current;
    if (!isNewer(current, next)) return;
    tableRef.current = next;
    skewRef.current = Date.parse(next.server_now) - Date.now() || 0;
    setTable(next);
    const text = describeChange(current, next);
    if (text) setAnnouncement(text);
  }, []);

  useEffect(() => {
    skewRef.current = Date.parse(initial.server_now) - Date.now() || 0;
    apply(initial);
  }, [apply, initial]);

  useEffect(() => {
    setLarge(readLargeCards());
  }, []);

  const refresh = useCallback(async () => {
    try {
      apply(await api.table(tableRef.current.code));
      setSyncError(false);
    } catch {
      setSyncError(true);
    }
  }, [api, apply]);

  // Whether the viewer can sit: a signed-in account with a games handle.
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    api
      .me({ signal: controller.signal })
      .then((me) => setHasHandle(me.player !== null))
      .catch(() => {
        if (!controller.signal.aborted) setHasHandle(false);
      });
    return () => controller.abort();
  }, [api, user]);

  // Realtime: the channel carries the version only; a newer one means fetch.
  useEffect(() => {
    let active = true;
    let echo: EchoLike | null = null;
    const channel = `cards.table.${code}`;
    initEcho()
      .then((instance: EchoLike | null) => {
        if (!active || !instance) return;
        echo = instance;
        instance.channel(channel).listen('.cards.state', (payload) => {
          if (payload && payload.version > tableRef.current.version) void refresh();
        });
      })
      .catch(() => {
        // No socket: the poll below keeps the table current.
      });
    return () => {
      active = false;
      echo?.leave(channel);
    };
  }, [code, refresh]);

  // Polling fallback: fast without a socket, slow with one; none once the table is over.
  const live = isLive(table);
  useEffect(() => {
    if (!live) return;
    let timer = 0;
    let stopped = false;
    const schedule = () => {
      const delay = socketConnected() || document.hidden ? POLL_SLOW_MS : POLL_FAST_MS;
      timer = window.setTimeout(async () => {
        await refresh();
        if (!stopped && isLive(tableRef.current)) schedule();
      }, delay);
    };
    const onVisible = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      void refresh().then(() => {
        if (!stopped && isLive(tableRef.current)) schedule();
      });
    };
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code, live, refresh]);

  // The table moves by itself (the computer, a timeout, the next deal) when it
  // is due; the server settles that on a read, so ask right then.
  const nextAt = live ? table.next_at : null;
  useEffect(() => {
    if (!nextAt) return;
    const key = `${table.version}:${nextAt}`;
    const wait = msUntil(nextAt, Date.now(), skewRef.current) ?? 0;
    const timer = window.setTimeout(() => {
      if (dueFetched.current === key) return;
      dueFetched.current = key;
      void refresh();
    }, wait + 120);
    return () => window.clearTimeout(timer);
  }, [nextAt, refresh, table.version]);

  // A countdown for the player on turn.
  const deadline = live ? table.deadline_at : null;
  useEffect(() => {
    setNow(Date.now());
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [deadline]);
  const timeLeft = now === null ? null : msUntil(deadline, now, skewRef.current);

  useEffect(() => setSelected(null), [table.step]);

  const act = async (run: () => Promise<CardTable>, failure: string, success?: string) => {
    setBusy(true);
    try {
      apply(await run());
      if (success) notify.success(success);
    } catch (err) {
      notify.error(apiErrorMessage(err, failure));
      if (apiErrorStatus(err) === 409) void refresh();
    } finally {
      setBusy(false);
    }
  };

  const send = (action: CardAction) => act(() => api.act(code, table.step, action), 'تعذّر تنفيذ الحركة.');

  const hand = useMemo(() => sortHand(game, table.hand ?? []), [game, table.hand]);
  const legal = table.legal;
  const legalIds = new Set(busy ? [] : (legal?.cards ?? []));
  const play = (card: Card) => {
    if (!legalIds.has(card.id)) return;
    setSelected(null);
    void send({ type: 'play', card: card.id });
  };
  const playRef = useRef(play);
  playRef.current = play;
  const { drag, ghostRef, startDrag, isTouchPick } = useCardDrag<Card>({
    onDrop: (element, card) => {
      if (element?.closest('.sz-tbl')) playRef.current(card);
    },
  });
  const tapCard = (card: Card) => {
    if (!legalIds.has(card.id)) return;
    if (isTouchPick(selected === card.id)) {
      setSelected(card.id);
      return;
    }
    play(card);
  };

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
        confirmText: 'وزّع الورق',
        cancelText: 'انتظر اللاعبين',
      });
      if (!confirmed) return;
    }
    await act(() => api.start(code), 'تعذّر بدء اللعب.');
  };

  const me = table.my_seat;
  const creator = me !== null && me === table.creator_seat;
  const away = me !== null && table.status === 'active' && table.seats[me].away;
  const rules = game === 'tarneeb' ? <TarneebRules /> : <TrixRules />;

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

  if (table.status === 'waiting' || table.status === 'cancelled') {
    return (
      <MainLayout>
        <GameShell slug={game} width="default" rules={rules} trail={[{ label: 'طاولة أونلاين' }]} subtitle="طاولة أونلاين">
          {headerActions}
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            <p className="sr-only" aria-live="polite">
              {announcement}
            </p>
            {table.status === 'cancelled' ? (
              <div className="rounded-2xl border border-border bg-card p-4 text-sm">
                <p className="font-bold">{endText(table)}</p>
                <Link href={cardLobbyPath(game)} className={actionClass('primary', 'mt-3')}>
                  طاولة جديدة
                </Link>
              </div>
            ) : (
              <>
                <p className="text-sm font-bold">{statusText(table)}</p>
                <SeatPicker
                  table={table}
                  busy={busy}
                  canSit={!!user && hasHandle === true}
                  onSit={(seat) =>
                    void act(() => api.join(code, seat), 'تعذّر الجلوس.', me === null ? 'جلست إلى الطاولة.' : undefined)
                  }
                />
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
                  {table.teams ? 'المتقابلان شريكان. ' : ''}أرسل رابط هذه الصفحة لمن تريد أن يلعب معك. تبدأ اللعبة حين يجلس أربعة، أو حين
                  يبدأها صاحب الطاولة فيلعب الحاسوب في المقاعد الفارغة.
                  {table.rated ? '' : ' تُحتسب في التصنيف حين يجلس لاعبان على الأقل في فريقين مختلفين.'}
                </p>
              </>
            )}
            {syncError && (
              <p role="status" className="text-center text-xs text-destructive">
                تعذّر تحديث الطاولة، نعيد المحاولة تلقائياً…
              </p>
            )}
          </div>
        </GameShell>
      </MainLayout>
    );
  }

  const tarneeb = game === 'tarneeb' ? (table.state as TarneebView | null) : null;
  const trix = game === 'trix' ? (table.state as TrixView | null) : null;
  const sizes = tarneeb?.round.hand_sizes ?? trix?.hand_sizes ?? [0, 0, 0, 0];

  // The trick on the table, or the last one while the next has not begun.
  const current: CardPlay[] = tarneeb?.round.trick ?? trix?.deal?.trick ?? [];
  const last = tarneeb?.round.last_trick ?? trix?.deal?.last_trick ?? null;
  const showLast = current.length === 0 && last !== null;
  const shownTrick = showLast ? last.plays : current;
  const winnerSeat = showLast ? last.winner : null;
  const cardAt = (seat: number) => {
    const id = shownTrick.find((p) => p.seat === seat)?.card;
    return id ? cardOf(id) : undefined;
  };

  const seatNote = (seat: number): string => {
    if (tarneeb) {
      const round = tarneeb.round;
      if (round.phase === 'bidding' || round.phase === 'trump') {
        const mine = round.actions.filter((a) => a.seat === seat);
        const lastAction = mine[mine.length - 1];
        return lastAction ? ('pass' in lastAction ? 'مرّر' : `طلب ${lastAction.value}`) : '';
      }
      return seat === round.declarer ? `الطالب ${round.high_bid}` : '';
    }
    if (trix?.deal) {
      if (trix.deal.contract === 'trix') {
        const place = trix.deal.out.indexOf(seat);
        return place >= 0 ? `أنهى ${place + 1}` : '';
      }
      return `أكلات ${trix.deal.taken[seat]}`;
    }
    return seat === trix?.king ? 'الملك' : '';
  };

  const seatBox = (position: number) => {
    const seat = seatAt(position, me);
    const entry = table.seats[seat];
    const onTurn = table.status === 'active' && table.turn === seat;
    const rel = relation(table, seat);
    return (
      <div key={position} className={cn('sz-tbl__seat', POSITION_CLASS[position], onTurn && 'ring-2 ring-primary')}>
        <span className="sz-tbl__seat-name flex max-w-[7rem] items-center gap-1 truncate" dir="auto">
          {entry.bot && <Bot className="h-3 w-3 shrink-0" aria-hidden />}
          {entry.player ? entry.player.handle : 'الحاسوب'}
        </span>
        {rel && rel !== 'أنت' && <span className="text-[10px] text-muted-foreground">{rel}</span>}
        <div className={`sz-tbl__seat-hand sz-tbl__seat-hand--${position === 2 ? 'h' : game === 'tarneeb' ? 'v' : 'h'}`}>
          {Array.from({ length: sizes[seat] ?? 0 }, (_, i) => (
            <div key={i} className="sz-card sz-card--back" aria-hidden="true" />
          ))}
        </div>
        <span className="sz-tbl__seat-bid">
          {entry.away ? 'غائب' : seatNote(seat)}
          {onTurn && timeLeft !== null && !entry.bot && !entry.away && (
            <span dir="ltr" className="ms-1 font-mono tabular-nums text-muted-foreground">
              {formatCountdown(timeLeft)}
            </span>
          )}
        </span>
      </div>
    );
  };

  const myUnit = me === null ? null : unitOf(table, me);

  // The line above the table: scores and the running contract.
  let contractLine: React.ReactNode = ' ';
  let scoreLine: React.ReactNode = null;
  if (tarneeb) {
    const round = tarneeb.round;
    const [us, them] = myUnit === 1 ? [1, 0] : [0, 1];
    const label = (unit: number) => (myUnit === null ? (unit === 0 ? 'الفريق الأول' : 'الفريق الثاني') : unit === myUnit ? 'لنا' : 'لهم');
    scoreLine = (
      <>
        {label(us)} <b>{tarneeb.match.scores[us]}</b> · {label(them)} <b>{tarneeb.match.scores[them]}</b> · الهدف {tarneeb.match.target}
      </>
    );
    if (round.declarer !== null) {
      contractLine = (
        <>
          الطلب {round.high_bid} من {seatName(table, round.declarer)}
          {round.trump && <> · الحكم {SUIT_LABEL[round.trump]}</>} · طرانيب {label(us)} {round.tricks[us]} و{label(them)} {round.tricks[them]}
        </>
      );
    }
  } else if (trix) {
    scoreLine = unitsOf(table)
      .map((unit, i) => `${myUnit === i ? (table.teams ? 'فريقك' : 'أنت') : unitName(table, i)} ${unit.reduce((sum, seat) => sum + trix.scores[seat], 0)}`)
      .join(' · ');
    contractLine = (
      <>
        المملكة {Math.min(trix.kingdom + 1, 4)} · الملك {seatName(table, trix.king)}
        {trix.deal && <> · الطلب {CONTRACT_NAME[trix.deal.contract]}</>}
      </>
    );
  }

  const lastSummary = (() => {
    if (tarneeb?.last_round && (tarneeb.round.phase === 'bidding' || tarneeb.round.phase === 'trump') && tarneeb.round.actions.length < 4) {
      const r = tarneeb.last_round;
      if (r.redeal) return 'الدست السابق: الكل مرّر، فأُعيد التوزيع.';
      return `الدست السابق: ${seatName(table, r.declarer ?? 0)} طلب ${r.bid} وأكل فريقه ${r.tricks[teamOf(r.declarer ?? 0)]} · ${r.points.join(' / ')}`;
    }
    if (trix?.last_deal && trix.choosing) {
      const d = trix.last_deal;
      return `${CONTRACT_NAME[d.contract]}: ${d.points.map((p, seat) => `${seatName(table, seat)} ${p}`).join(' · ')}`;
    }
    return null;
  })();

  let actions: React.ReactNode;
  if (table.status !== 'active') {
    const change = me === null ? null : (table.rating_changes?.[me] ?? null);
    actions = (
      <div className="mx-auto max-w-md rounded-2xl border border-primary/30 bg-primary/5 p-4 text-center">
        <p className="text-lg font-black text-primary">{endText(table)}</p>
        {table.result && <p className="mt-1 text-xs text-muted-foreground">{totalsText(table)}</p>}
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
    actions = (
      <div role="status" className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-primary bg-primary/5 px-4 py-3 text-sm">
        <Bot className="h-5 w-5 text-primary" aria-hidden />
        <span className="font-bold">انتهى وقتك، والحاسوب يلعب عنك.</span>
        <Button size="sm" onClick={() => void act(() => api.reclaim(code), 'تعذّر استعادة مقعدك.')} disabled={busy}>
          رجعت، أكمل اللعب
        </Button>
      </div>
    );
  } else if (legal && (legal.bids.length > 0 || (legal.pass && tarneeb))) {
    actions = (
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">زايد:</span>
        {legal.bids.map((value) => (
          <button key={value} type="button" disabled={busy} onClick={() => void send({ type: 'bid', value })} className="sz-tbl__bid">
            {value}
          </button>
        ))}
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void send({ type: 'pass' })}>
          تمرير
        </Button>
        <Countdown ms={timeLeft} />
      </div>
    );
  } else if (legal?.trump) {
    actions = (
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">اختر الحكم:</span>
        {SUITS.map((suit) => (
          <button key={suit} type="button" aria-label={SUIT_NAME_AR[suit]} disabled={busy} onClick={() => void send({ type: 'trump', suit })} className="sz-tbl__suit">
            {SUIT_LABEL[suit]}
          </button>
        ))}
        <Countdown ms={timeLeft} />
      </div>
    );
  } else if (legal && legal.contracts.length > 0) {
    actions = (
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">أنت الملك، اختر الطلب:</span>
        {CONTRACTS.map((contract) => (
          <button
            key={contract}
            type="button"
            disabled={busy || !legal.contracts.includes(contract)}
            onClick={() => void send({ type: 'contract', contract })}
            className="sz-tbl__bid disabled:opacity-30"
          >
            {CONTRACT_NAME[contract]}
          </button>
        ))}
        <Countdown ms={timeLeft} />
      </div>
    );
  } else if (legal?.pass) {
    actions = (
      <span className="flex items-center gap-3 text-sm text-muted-foreground">
        لا ورقة تنزل
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ type: 'pass' })}>
          باس
        </Button>
        <Countdown ms={timeLeft} />
      </span>
    );
  } else if (tarneeb?.round.phase === 'complete') {
    const round = tarneeb.round;
    const points = round.declarer !== null && round.high_bid !== null ? tarneebScore(round.high_bid, teamOf(round.declarer), round.tricks) : null;
    const made = points !== null && round.declarer !== null && round.tricks[teamOf(round.declarer)] >= (round.high_bid ?? 0);
    actions = (
      <p className="mx-auto max-w-md rounded-2xl border border-border/60 bg-card/60 p-4 text-center text-sm font-bold">
        {round.declarer === null
          ? 'الكل مرّر، يُعاد التوزيع…'
          : `${seatName(table, round.declarer)} طلب ${round.high_bid} وأكل فريقه ${round.tricks[teamOf(round.declarer)]} · ${made ? 'نجح الطلب' : 'فشل الطلب'}${points ? ` · ${points.join(' / ')}` : ''}`}
      </p>
    );
  } else {
    actions = (
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        {busy ? 'جارٍ الإرسال…' : legal && legal.cards.length > 0 ? 'دورك، نزّل ورقة' : statusText(table)}
        {legal && legal.cards.length > 0 && <Countdown ms={timeLeft} />}
      </span>
    );
  }

  return (
    <MainLayout>
      <GameShell slug={game} width="default" rules={rules} fit trail={[{ label: 'طاولة أونلاين' }]}>
        {headerActions}
        <div className="flex h-full select-none flex-col">
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          <div className="mb-1 shrink-0 text-center text-xs font-bold text-muted-foreground">
            <p>{scoreLine}</p>
            <p className="min-h-[1.25rem]">{lastSummary ?? contractLine}</p>
          </div>

          <div className="sz-tbl" dir="ltr">
            {[2, 1, 3].map(seatBox)}
            <div className="sz-tbl__centre">
              <div className="sz-tbl__trick" role="group" aria-label="الطاولة">
                {trix?.deal?.contract === 'trix' ? (
                  <TrixLayout laid={trix.deal.laid} large={large} />
                ) : (
                  <>
                    {[2, 1].map((position) => (
                      <Slot key={position} position={SLOT[position]} name={seatName(table, seatAt(position, me))} card={cardAt(seatAt(position, me))} win={winnerSeat === seatAt(position, me)} large={large} />
                    ))}
                    <div className="sz-tbl__slot sz-tbl__slot--c">
                      {tarneeb?.round.trump ? (
                        <span className="sz-tbl__trump">
                          <span aria-hidden="true">{SUIT_LABEL[tarneeb.round.trump]}</span>
                          <span className="sr-only">الحكم {SUIT_NAME_AR[tarneeb.round.trump]}</span>
                        </span>
                      ) : null}
                    </div>
                    {[3, 0].map((position) => (
                      <Slot key={position} position={SLOT[position]} name={seatName(table, seatAt(position, me))} card={cardAt(seatAt(position, me))} win={winnerSeat === seatAt(position, me)} large={large} />
                    ))}
                  </>
                )}
              </div>
            </div>

            {me !== null ? (
              <div className="sz-tbl__hand">
                {hand.map((card) => (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    large={large}
                    interactive={legalIds.has(card.id)}
                    picked={selected === card.id}
                    className={legalIds.has(card.id) ? 'sz-tbl__playable' : ''}
                    onPointerDown={(e) => {
                      if (legalIds.has(card.id)) startDrag(e, card);
                    }}
                    onClick={() => tapCard(card)}
                  />
                ))}
              </div>
            ) : (
              seatBox(0)
            )}
          </div>

          <div className="sz-tbl__actions mt-2 shrink-0">{actions}</div>

          {me === null && (
            <p className="flex shrink-0 items-center justify-center gap-2 pb-1 text-xs text-muted-foreground">
              <Eye className="h-3.5 w-3.5" aria-hidden />
              تشاهد الطاولة، ولا ترى إلا الورق المكشوف.
              {!user && (
                <a href={googleLoginHref(cardTablePath(game, code))} className="font-bold text-primary underline-offset-4 hover:underline">
                  سجّل الدخول
                </a>
              )}
            </p>
          )}
          {syncError && (
            <p role="status" className="shrink-0 text-center text-xs text-destructive">
              تعذّر تحديث الطاولة، نعيد المحاولة تلقائياً…
            </p>
          )}

          {drag && (
            <div
              ref={ghostRef}
              className="sz-tbl__ghost"
              style={{ left: drag.x, top: drag.y, width: drag.w, '--sz-card-w': `${drag.w}px`, '--sz-card-h-ratio': 1.4286 } as React.CSSProperties}
            >
              <PlayingCard card={drag.payload} decorative large={large} />
            </div>
          )}
        </div>
      </GameShell>
    </MainLayout>
  );
}

function Countdown({ ms }: { ms: number | null }) {
  if (ms === null) return null;
  return (
    <span dir="ltr" className={cn('font-mono text-xs tabular-nums', ms < 10_000 ? 'font-bold text-destructive' : 'text-muted-foreground')} aria-label={`الوقت المتبقي ${formatCountdown(ms)}`}>
      {formatCountdown(ms)}
    </span>
  );
}

function Slot({ position, name, card, win, large }: { position: string; name: string; card?: Card; win: boolean; large: boolean }) {
  return (
    <div className={`sz-tbl__slot sz-tbl__slot--${position} ${win ? 'sz-tbl__slot--win' : ''}`}>
      {card && <PlayingCard card={card} decorative large={large} />}
      {card && <span className="sr-only">{`${name}: ${cardName(card)}${win ? '، الأعلى' : ''}`}</span>}
    </div>
  );
}

/** The التركس layout: four suit columns, ace on top, the Jack in the middle. */
function TrixLayout({ laid, large }: { laid: Partial<Record<Suit, number[]>>; large: boolean }) {
  return (
    <div className="sz-tbl__layout">
      {SUITS.map((suit) => {
        const powers = new Set(laid[suit] ?? []);
        const ranks = Array.from({ length: 13 }, (_, i) => i + 2)
          .filter((p) => powers.has(p))
          .map((p) => RANK_LABEL[p === 14 ? 1 : p]);
        return (
          <div key={suit} className="sz-tbl__run">
            <span className="sr-only">{`${SUIT_NAME_AR[suit]}: ${ranks.length > 0 ? ranks.join(' ') : 'لا شيء بعد'}`}</span>
            {powers.size === 0 && (
              <span className="sz-tbl__run-suit" aria-hidden="true">
                {SUIT_LABEL[suit]}
              </span>
            )}
            {Array.from({ length: 13 }, (_, i) => 14 - i)
              .filter((p) => powers.has(p))
              .map((p) => (
                <div key={p} className="sz-tbl__run-slot" style={{ top: `calc(${14 - p} * var(--sz-tbl-run-step))` }}>
                  <PlayingCard card={cardOf(`${suit}${p === 14 ? 1 : p}`)} large={large} decorative />
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}

/** The four seats of a waiting table, around the viewer, each with a sit button when empty. */
function SeatPicker({ table, busy, canSit, onSit }: { table: CardTable; busy: boolean; canSit: boolean; onSit: (seat: number) => void }) {
  const me = table.my_seat;
  const cell = (position: number) => {
    const seat = seatAt(position, me);
    const entry = table.seats[seat];
    const rel = relation(table, seat);
    return (
      <div className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-3 text-center text-sm">
        {entry.player ? (
          <>
            <CardHandleLink game={table.game} player={entry.player} />
            <span className="text-xs text-muted-foreground">
              Elo <span dir="ltr">{entry.player.rating}</span>
              {rel && ` · ${rel}`}
              {seat === table.creator_seat && ' · صاحب الطاولة'}
            </span>
          </>
        ) : (
          <>
            <span className="text-muted-foreground">مقعد فارغ{rel ? ` · ${rel}` : ''}</span>
            {canSit && (
              <button type="button" disabled={busy} onClick={() => onSit(seat)} className={actionClass(me === null ? 'primary' : 'quiet', 'min-h-9 px-3 text-xs')}>
                <UserPlus className="h-3.5 w-3.5" aria-hidden />
                {me === null ? 'اجلس هنا' : 'انتقل إلى هنا'}
              </button>
            )}
          </>
        )}
        {table.teams && <span className="text-[10px] font-bold text-muted-foreground">{seat % 2 === 0 ? 'الفريق الأول' : 'الفريق الثاني'}</span>}
      </div>
    );
  };
  return (
    <div className="grid grid-cols-3 gap-2" dir="ltr" aria-label="مقاعد الطاولة" role="group">
      <div />
      {cell(2)}
      <div />
      {cell(1)}
      <div className="flex items-center justify-center text-2xl text-muted-foreground" aria-hidden="true">
        ♠♥♦♣
      </div>
      {cell(3)}
      <div />
      {cell(0)}
      <div />
    </div>
  );
}
