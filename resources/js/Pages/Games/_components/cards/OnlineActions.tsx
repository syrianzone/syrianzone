import React from 'react';
import { Link } from '@inertiajs/react';
import { cardLeaderboardPath, cardLobbyPath } from '@/Domain/cards/api';
import type { CardAction, CardTable, TarneebView, TrixView } from '@/Domain/cards/types';
import { CONTRACT_NAME, endText, formatCountdown, seatName, statusText, unitName, unitOf } from '../../_lib/cardOnline';
import { signedPoints } from '../../_lib/points';
import { TARNEEB_HAND, tarneebScore, teamOf } from '../../_lib/tarneeb';
import { useSoundOn } from '../../_lib/useSoundOn';
import Bidding from '../table/Bidding';
import ContractPicker from '../table/ContractPicker';
import { CONTRACTS } from '../../_lib/trix';
import DealScores from '../table/DealScores';
import { SettledDoubles } from '../table/Doubling';
import TrumpPicker from '../table/TrumpPicker';

/** The last seconds of a turn, when the clock lights up. */
const LATE_MS = 10_000;
/** The seconds heard one by one. */
const COUNTED = 5;

/** The time left to act, beside what there is to do. */
export function TurnClock({ ms }: { ms: number | null }): React.ReactElement | null {
  const left = ms === null ? 0 : Math.ceil(ms / 1000);
  useSoundOn(left === LATE_MS / 1000 || left <= COUNTED ? left : 0, 'tick', { value: Math.min(left, COUNTED) });
  if (ms === null) return null;
  return (
    <span
      dir="ltr"
      className={ms < LATE_MS ? 'sz-tbl__clock sz-tbl__clock--late' : 'sz-tbl__clock'}
      aria-label={`الوقت المتبقي ${formatCountdown(ms)}`}
    >
      {formatCountdown(ms)}
    </span>
  );
}

interface PanelProps {
  table: CardTable;
  busy: boolean;
  timeLeft: number | null;
  send: (action: CardAction) => void;
}

/** The auction and the trump, in the middle of a tarneeb table. */
export function AuctionPanel({ table, busy, timeLeft, send, round }: PanelProps & { round: TarneebView['round'] }): React.ReactElement {
  const legal = table.legal;
  if (round.phase === 'trump') {
    return legal?.trump ? (
      <TrumpPicker disabled={busy} clock={<TurnClock ms={timeLeft} />} onPick={(suit) => send({ type: 'trump', suit })} />
    ) : (
      <p>الطرنيب عند {seatName(table, round.declarer ?? 0)}…</p>
    );
  }
  const mine = legal?.pass ? legal.bids : null;
  return (
    <Bidding
      high={round.high_bid}
      options={mine}
      waiting={statusText(table)}
      disabled={busy}
      clock={<TurnClock ms={timeLeft} />}
      onBid={(value) => send({ type: 'bid', value })}
      onPass={() => send({ type: 'pass' })}
    />
  );
}

/** The king names a contract, or the others wait for it. */
export function KingPanel({ table, busy, timeLeft, send, king }: PanelProps & { king: number }): React.ReactElement {
  const contracts = table.legal?.contracts ?? [];
  if (contracts.length === 0) return <p className="text-lg">الطلب عند الملك {seatName(table, king)}…</p>;
  return (
    <>
      <p className="flex items-center gap-2 text-lg">
        أنت الملك، اختر الطلب
        <TurnClock ms={timeLeft} />
      </p>
      <ContractPicker contracts={CONTRACTS} available={contracts} disabled={busy} onPick={(contract) => send({ type: 'contract', contract })} />
    </>
  );
}

interface RoundResultProps {
  table: CardTable;
  round: TarneebView['round'];
  totals: readonly number[];
  /** The two sides in the band's order, with their names. */
  sides: { unit: number; label: string }[];
}

/** How a tarneeb round went, while the table waits to deal the next. */
export function RoundResult({ table, round, totals, sides }: RoundResultProps): React.ReactElement {
  const { declarer, high_bid: high } = round;
  if (declarer === null || high === null) {
    return (
      <div className="sz-tbl__result">
        <p className="sz-tbl__result-title">الكل باس</p>
        <p>إعادة التوزيع</p>
      </div>
    );
  }
  const took = round.tricks[teamOf(declarer)];
  const points = tarneebScore(high, teamOf(declarer), round.tricks);
  const mine = declarer === table.my_seat;
  return (
    <div className="sz-tbl__result">
      <p className="sz-tbl__result-title">{took >= high ? 'نجح الطلب' : 'فشل الطلب'}</p>
      <p>
        {mine ? 'طلبك' : <>طلب <bdi>{seatName(table, declarer)}</bdi></>} {high}، والأكلات {took}
        {took === TARNEEB_HAND && ' · كبوت!'}
      </p>
      <DealScores rows={sides.map(({ unit, label }) => ({ name: label, brought: points[unit], total: totals[unit] }))} />
    </div>
  );
}

interface DealResultProps {
  deal: NonNullable<TrixView['deal']>;
  doubles: React.ComponentProps<typeof SettledDoubles>['doubles'];
  rows: React.ComponentProps<typeof DealScores>['rows'];
}

/** What a تركس deal brought, while the table waits to deal the next. */
export function DealResult({ deal, doubles, rows }: DealResultProps): React.ReactElement {
  return (
    <div className="sz-tbl__result">
      <p className="sz-tbl__result-title">{CONTRACT_NAME[deal.contract]}</p>
      <SettledDoubles doubles={doubles} />
      <DealScores rows={rows} />
    </div>
  );
}

/** The end of the match: who won, the totals (or how the game itself shows them), and where to go from here. */
export function MatchResult({ table, children }: { table: CardTable; children?: React.ReactNode }): React.ReactElement {
  const me = table.my_seat;
  const change = me === null ? null : (table.rating_changes?.[me] ?? null);
  return (
    <div className="sz-tbl__result">
      <p className={table.result ? 'sz-tbl__result-title sz-tbl__result-title--long' : 'text-xl'}>{endText(table)}</p>
      {children}
      {table.result && !children && (
        <DealScores
          rows={table.result.totals.map((total, unit) => ({
            name: me !== null && !table.teams && unit === me ? 'أنت' : unitName(table, unit),
            brought: null,
            total,
          }))}
        />
      )}
      {table.rated && change !== null && (
        <p>
          تصنيفك <bdi dir="ltr">{signedPoints(change)}</bdi>
        </p>
      )}
      {!table.rated && table.end_reason === 'complete' && <p>طاولة غير محتسبة في التصنيف</p>}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link href={cardLobbyPath(table.game)} className="sz-tbl__go inline-flex items-center justify-center">
          طاولة جديدة
        </Link>
        <Link href={cardLeaderboardPath(table.game)} className="sz-tbl__bid sz-tbl__bid--quiet">
          المتصدرون
        </Link>
      </div>
    </div>
  );
}

/** Whether the match went to the viewer's side. */
export const viewerWon = (table: CardTable): boolean =>
  table.my_seat !== null && table.result?.winner === unitOf(table, table.my_seat);
