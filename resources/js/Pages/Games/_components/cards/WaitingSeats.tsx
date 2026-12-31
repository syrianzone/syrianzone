import React from 'react';
import { Plus } from 'lucide-react';
import type { CardTable } from '@/Domain/cards/types';
import type { Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { screenPosition, unitOf } from '../../_lib/cardOnline';
import { raceView } from '../../_lib/raceView';
import RacePiece from '../race/RacePiece';
import { SEAT_POSITIONS } from '../table/TableParts';
import { CardHandleLink } from './parts';
import './waiting.css';

const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
/** Read from the far side of the table to the viewer's own. */
const ORDER = [2, 1, 3, 0];

/** How a seat relates to the viewer: partner, right, left, or nothing for a spectator. */
function relation(table: CardTable, seat: number, position: number): string | null {
  if (table.my_seat === null) return null;
  if (seat === table.my_seat) return 'أنت';
  if (position === 2) return table.teams ? 'شريكك' : 'قبالك';
  return position === 1 ? 'يمينك' : 'يسارك';
}

interface WaitingSeatsProps {
  table: CardTable;
  busy: boolean;
  canSit: boolean;
  onSit: (seat: number) => void;
}

/** A waiting table: its seats around it, partners in one colour, each empty one a button to sit down. */
export default function WaitingSeats({ table, busy, canSit, onSit }: WaitingSeatsProps): React.ReactElement {
  const me = table.my_seat;
  const race = table.game === 'ludo' || table.game === 'barsis' ? { game: table.game, view: raceView(table.game, table.seats.length, me ?? 0) } : null;
  const places = table.seats
    .map(({ seat }) => ({ seat, position: race ? race.view.corner(seat) : screenPosition(seat, me) }))
    .toSorted((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position));

  const seatPlace = ({ seat, position }: { seat: number; position: number }) => {
    const { player } = table.seats[seat];
    const rel = relation(table, seat, position);
    const team = table.teams ? (seat % 2 === 0 ? 'الفريق الأول' : 'الفريق الثاني') : null;
    const about = [rel, seat === table.creator_seat ? 'صاحب الطاولة' : null, team].filter(Boolean).join('، ');
    const ours = table.teams ? unitOf(table, seat) === unitOf(table, me ?? 0) : seat === me;
    const piece = race && (
      <span className="sz-wait__piece">
        <RacePiece game={race.game} look={race.view.look(seat)} />
      </span>
    );
    return (
      <div key={seat} className={cn('sz-wait__seat', `sz-wait__seat--${SEAT_POSITIONS[position]}`, ours && 'sz-wait__seat--ours')} dir="rtl">
        {player ? (
          <>
            <span className="sz-wait__chip" aria-hidden="true">
              {player.handle.charAt(0).toUpperCase()}
              {piece}
            </span>
            <span className="max-w-full truncate" dir="auto">
              <CardHandleLink game={table.game} player={player} />
            </span>
            <span className="sr-only">{about}</span>
          </>
        ) : canSit ? (
          <button type="button" disabled={busy} onClick={() => onSit(seat)} className="sz-wait__sit">
            <span className="sz-wait__chip sz-wait__chip--empty">
              <Plus aria-hidden />
              {piece}
            </span>
            {me === null ? 'اجلس هنا' : 'انتقل هنا'}
            <span className="sr-only">{about}</span>
          </button>
        ) : (
          <>
            <span className="sz-wait__chip sz-wait__chip--empty" aria-hidden="true">
              {piece}
            </span>
            مقعد فارغ
            <span className="sr-only">{about}</span>
          </>
        )}
      </div>
    );
  };
  return (
    <div className="sz-wait" dir="ltr" aria-label="مقاعد الطاولة" role="group">
      <div className={cn('sz-wait__table', race && 'sz-wait__table--race')} aria-hidden="true">
        {race
          ? places.map(({ seat }) => <RacePiece key={seat} game={race.game} look={race.view.look(seat)} />)
          : SUITS.map((suit) => <SuitMark key={suit} suit={suit} />)}
      </div>
      {places.map(seatPlace)}
    </div>
  );
}
