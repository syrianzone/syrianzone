import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { Bot, LogIn, RefreshCw, Trophy, Users } from 'lucide-react';
import { cardLeaderboardPath, cardLobbyPath, cardTablePath, cardsApi } from '@/Domain/cards/api';
import type { CardGameSlug, CardMe, CardPlayer, CardTableSummary } from '@/Domain/cards/types';
import { apiErrorMessage } from '@/Lib/api';
import { googleLoginHref } from '@/Lib/authRedirect';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { GAME_TITLE, seatName } from '../../_lib/cardOnline';
import { HandleForm, Panel } from '../arbaa/OnlineLobby';
import { Rating, actionClass } from '../arbaa/parts';
import { CardHandleLink, TableRow } from './parts';

/** How often the open-tables list refreshes while the lobby is on screen. */
const LOBBY_REFRESH_MS = 15_000;

function LeaderboardLink({ game }: { game: CardGameSlug }) {
  return (
    <Link href={cardLeaderboardPath(game)} className={actionClass('quiet')}>
      <Trophy className="h-4 w-4" aria-hidden />
      المتصدرون
    </Link>
  );
}

/** Tables waiting for players; anyone can watch, signed-in players with a handle can sit. */
function OpenTables({ game, myHandle, canJoin }: { game: CardGameSlug; myHandle: string | null; canJoin: boolean }) {
  const api = useMemo(() => cardsApi(game), [game]);
  const [tables, setTables] = useState<CardTableSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setTables(await api.openTables({ signal }));
        setError(null);
      } catch (err) {
        if (signal?.aborted) return;
        setError(apiErrorMessage(err, 'تعذّر تحميل الطاولات المفتوحة.'));
      }
    },
    [api],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const timer = window.setInterval(() => {
      if (!document.hidden) void load(controller.signal);
    }, LOBBY_REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [load]);

  const join = async (table: CardTableSummary) => {
    setJoining(table.code);
    try {
      const joined = await api.join(table.code);
      router.visit(cardTablePath(game, joined.code));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر الجلوس إلى الطاولة.'));
      setJoining(null);
      void load();
    }
  };

  const key = myHandle?.toLocaleLowerCase();
  return (
    <Panel
      title="طاولات تنتظر لاعبين"
      action={
        <button
          type="button"
          onClick={() => void load()}
          aria-label="تحديث قائمة الطاولات المفتوحة"
          title="تحديث"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
        </button>
      }
    >
      {error ? (
        <p role="alert" className="px-4 py-4 text-sm text-destructive">
          {error}
        </p>
      ) : tables === null ? (
        <p className="px-4 py-4 text-sm text-muted-foreground" role="status">
          جاري التحميل…
        </p>
      ) : tables.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          لا طاولات مفتوحة الآن. افتح طاولة وأرسل رابطها لأصحابك، أو العب مع الحاسوب في المقاعد الفارغة.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {tables.map((table) => {
            const mine = !!key && table.seats.some((s) => s.player?.handle.toLocaleLowerCase() === key);
            const full = table.seats.every((s) => s.player);
            return (
              <TableRow
                key={table.code}
                table={table}
                action={
                  mine || !canJoin || full ? (
                    <Link href={cardTablePath(game, table.code)} className={actionClass()}>
                      {mine ? 'طاولتك' : 'شاهد'}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void join(table)}
                      disabled={joining !== null}
                      aria-label={`اجلس إلى طاولة ${table.creator_seat === null ? '' : seatName(table, table.creator_seat)}`}
                      className={actionClass('primary')}
                    >
                      {joining === table.code ? 'جارٍ الجلوس…' : 'اجلس'}
                    </button>
                  )
                }
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function GuestPanel({ game }: { game: CardGameSlug }) {
  return (
    <>
      <div className="rounded-2xl border border-border bg-card p-5 text-sm leading-relaxed">
        <h2 className="text-xl font-extrabold">العب {GAME_TITLE[game]} أونلاين</h2>
        <p className="mt-1 text-muted-foreground">
          افتح طاولة وادعُ أصحابك برابط، أو اجلس إلى طاولة مفتوحة. المقاعد الفارغة يلعبها الحاسوب. تلعب باسم مستعار وتبدأ
          بتصنيف <span dir="ltr">Elo 1200</span>، ولا يظهر اسمك الحقيقي أو بريدك للاعبين.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={googleLoginHref(cardLobbyPath(game))} className={actionClass('primary', 'flex-1')}>
            <LogIn className="size-5" aria-hidden />
            سجّل الدخول للعب أونلاين
          </a>
          <LeaderboardLink game={game} />
        </div>
      </div>
      <OpenTables game={game} myHandle={null} canJoin={false} />
    </>
  );
}

function Record({ game, player }: { game: CardGameSlug; player: CardPlayer }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <p className="min-w-0 flex-1">
        تلعب باسم <CardHandleLink game={game} player={player} />
      </p>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <div className="flex gap-1">
          <dt>التصنيف (Elo)</dt>
          <dd className="font-bold text-foreground">
            <Rating value={player.rating} />
          </dd>
        </div>
        {player.rank !== null && (
          <div className="flex gap-1">
            <dt>المرتبة</dt>
            <dd className="font-bold text-foreground">
              <Rating value={player.rank} />
            </dd>
          </div>
        )}
        <div className="flex gap-1">
          <dt>فوز/خسارة/تعادل</dt>
          <dd dir="ltr" className="font-bold tabular-nums text-foreground">
            {player.wins}/{player.losses}/{player.draws}
          </dd>
        </div>
      </dl>
    </div>
  );
}

const CREATE_NOTE: Record<CardGameSlug, string> = {
  tarneeb: 'أربعة لاعبين في فريقين، والشريك مقابلك. ادعُ من تريد برابط الطاولة، وابدأ متى شئت: من لم يحضر يلعب عنه الحاسوب.',
  trix: 'أربعة لاعبين وعشرون طلباً. ادعُ من تريد برابط الطاولة، وابدأ متى شئت: من لم يحضر يلعب عنه الحاسوب.',
  ludo: 'من لاعبين إلى أربعة، والنرد يرميه الخادم. ادعُ من تريد برابط الطاولة، وابدأ متى شئت: المقاعد الفارغة يلعبها الحاسوب.',
  barsis: 'لاعبان متقابلان أو أربعة في فريقين، والودع يرميه الخادم. ادعُ من تريد برابط الطاولة، وابدأ متى شئت: المقاعد الفارغة يلعبها الحاسوب.',
};

/** A row of pressed/unpressed choices. */
function Choice<T>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id={id} className="font-bold">
        {label}
      </span>
      <div role="group" aria-labelledby={id} className="flex gap-1 rounded-xl border border-border bg-background p-1">
        {options.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-9 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              value === option.value ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-accent',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function CreateTable({ game }: { game: CardGameSlug }) {
  const api = useMemo(() => cardsApi(game), [game]);
  const [creating, setCreating] = useState(false);
  const [teams, setTeams] = useState(false);
  const [players, setPlayers] = useState(game === 'barsis' ? 2 : 4);

  const create = async () => {
    setCreating(true);
    try {
      const table = await api.create(game === 'trix' ? { teams } : game === 'ludo' || game === 'barsis' ? { players } : {});
      router.visit(cardTablePath(game, table.code));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر فتح الطاولة.'));
      setCreating(false);
    }
  };

  return (
    <Panel title="طاولة جديدة">
      <div className="flex flex-col gap-3 p-4 text-sm">
        <p className="text-muted-foreground">{CREATE_NOTE[game]}</p>
        {game === 'trix' && (
          <Choice
            id="trix-mode-label"
            label="طريقة اللعب"
            value={teams}
            onChange={setTeams}
            options={[
              { value: false, label: 'يهودية (كل لاعب لنفسه)' },
              { value: true, label: 'فريقين' },
            ]}
          />
        )}
        {(game === 'ludo' || game === 'barsis') && (
          <Choice
            id={`${game}-players-label`}
            label="عدد المقاعد"
            value={players}
            onChange={setPlayers}
            options={(game === 'ludo' ? [2, 3, 4] : [2, 4]).map((n) => ({ value: n, label: game === 'barsis' && n === 4 ? '4 (فريقان)' : String(n) }))}
          />
        )}
        <button type="button" onClick={() => void create()} disabled={creating} className={actionClass('primary', 'min-h-12')}>
          <Users className="h-4 w-4" aria-hidden />
          {creating ? 'جارٍ فتح الطاولة…' : 'افتح طاولة'}
        </button>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Bot className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {game === 'ludo' ? 'تُحتسب اللعبة في التصنيف حين يجلس لاعبان على الأقل.' : 'تُحتسب اللعبة في التصنيف حين يجلس لاعبان على الأقل في فريقين مختلفين.'}
        </p>
      </div>
    </Panel>
  );
}

function MyTables({ game, tables }: { game: CardGameSlug; tables: CardTableSummary[] }) {
  return (
    <Panel title="طاولاتي">
      {tables.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">لا طاولات جارية لك الآن.</p>
      ) : (
        <ul className="divide-y divide-border">
          {tables.map((table) => (
            <TableRow
              key={table.code}
              table={table}
              action={
                <Link href={cardTablePath(game, table.code)} className={actionClass('primary')}>
                  {table.status === 'waiting' ? 'افتح' : 'العب'}
                </Link>
              }
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PlayerLobby({ game }: { game: CardGameSlug }) {
  const api = useMemo(() => cardsApi(game), [game]);
  const [me, setMe] = useState<CardMe | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        setMe(await api.me({ signal }));
      } catch (err) {
        if (signal?.aborted) return;
        setError(apiErrorMessage(err, 'تعذّر تحميل حسابك في اللعبة.'));
      }
    },
    [api],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (error) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4">
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
        <button type="button" onClick={() => void load()} className={actionClass('quiet', 'mt-3')}>
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!me) {
    return (
      <p role="status" className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        جاري تحميل حسابك…
      </p>
    );
  }

  if (!me.player) {
    return (
      <>
        <HandleForm onSaved={() => void load()} />
        <p className="text-xs text-muted-foreground">الاسم المستعار واحد لكل ألعاب الموقع أونلاين.</p>
        <OpenTables game={game} myHandle={null} canJoin={false} />
      </>
    );
  }

  return (
    <>
      <Record game={game} player={me.player} />
      <CreateTable game={game} />
      <MyTables game={game} tables={me.tables} />
      <OpenTables game={game} myHandle={me.player.handle} canJoin />
      <div className="flex flex-wrap justify-center gap-2">
        <LeaderboardLink game={game} />
      </div>
    </>
  );
}

/** The online mode on /games/{tarneeb,trix,ludo,barsis}: sign-in, handle, new tables, open tables, my tables. */
export default function OnlineLobby({ game }: { game: CardGameSlug }) {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">{user ? <PlayerLobby game={game} /> : <GuestPanel game={game} />}</div>
  );
}
