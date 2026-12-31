import React from 'react';
import { NEIGHBOUR } from '../../_lib/kahraba/neighbours';
import type { View } from '../../_lib/kahraba/scene';
import type { PersonId } from '../../_lib/kahraba/talk';
import { CABLE, THINGS, wordFor, type RoomId, type ThingId } from '../../_lib/kahraba/things';
import { cn } from '@/Lib/utils';
import { Amps, Bolt } from './Amps';
import { Art } from './Art';
import { Person } from './family';
import { Bulb, Candle, Wall } from './walls';

/** What is in each room, from the right. */
const ROOMS: readonly { room: RoomId; who: PersonId; things: readonly ThingId[] }[] = [
  { room: 'salon', who: 'grandma', things: ['tv', 'phones'] },
  { room: 'bed', who: 'sister', things: ['iron', 'dryer'] },
  { room: 'kitchen', who: 'mother', things: ['kettle', 'fridge'] },
  { room: 'bath', who: 'father', things: ['washer', 'heater'] },
  { room: 'stairs', who: 'neighbour', things: ['lift', 'battery'] },
  { room: 'balcony', who: 'brother', things: ['pump'] },
];

/** The name of a thing, what it draws and how it is. */
function labelOf(id: ThingId, { on, done, gone, runs }: View['things'][ThingId], stuck: boolean): string {
  const { name, amps } = THINGS[id];
  const how = gone ? 'burnt' : done ? (on ? 'forgotten' : 'done') : on ? (runs ? 'runs' : 'waits') : 'off';
  const words = stuck ? 'علقان، شدّوا الحبل' : id === 'lift' && gone ? 'بقي علقان' : wordFor(id, how);
  return [name, ...(amps > 0 ? [`${amps} أمبير`] : []), words].join('، ');
}

interface PlugProps {
  id: ThingId;
  view: View;
}

/** One thing: a button while the family needs it, and part of the room when nobody does. */
function Plug({ id, view }: PlugProps): React.ReactElement {
  const thing = view.things[id];
  const { needed, on, runs, done, gone } = thing;
  const useful = id === 'battery' ? view.battery : needed;
  const stuck = id === 'lift' && view.stuck !== null;
  const names = cn('sz-kah__thing', `sz-kah__thing--${id}`, on && 'sz-kah__thing--on', runs && 'sz-kah__thing--runs', done && 'sz-kah__thing--done', gone && 'sz-kah__thing--gone', stuck && 'sz-kah__thing--stuck', done && on && 'sz-kah__thing--over');
  const art = <Art id={id} riding={useful && !done && !gone} />;
  if (!useful) {
    return (
      <span className={names} data-place={id}>
        {art}
      </span>
    );
  }
  return (
    <button type="button" data-place={id} disabled={(done && !on && id !== 'battery') || gone} aria-pressed={on} aria-label={labelOf(id, thing, stuck)} className={names}>
      {art}
      <span className="sz-kah__tag">
        <i />
        {stuck ? <b>{view.stuck}</b> : <Amps id={id} />}
      </span>
    </button>
  );
}

/** The neighbour's door: shut until he knocks. */
function Door({ view }: { view: View }): React.ReactElement {
  const { cable, guest, people } = view;
  const name = `جار من ${NEIGHBOUR[guest].city}`;
  const here = cable !== null || people.neighbour.says !== null;
  const inside = (
    <>
      <span className="sz-kah__doorway">{here && <Person who="neighbour" from={guest} mood={cable === 'asks' ? 'happy' : people.neighbour.mood} />}</span>
      <span className="sz-kah__leaf" />
    </>
  );
  const names = cn('sz-kah__door', here && 'sz-kah__door--open', cable === 'on' && 'sz-kah__door--on');
  if (!cable) return <span className={names}>{inside}</span>;
  return (
    <button type="button" data-place="cable" aria-pressed={cable === 'on'} aria-label={cable === 'on' ? `${name}، وصلتو شغّالة` : `${name} بدّو وصلة كهربا، ${CABLE.amps} أمبير`} className={names}>
      {inside}
      <span className="sz-kah__tag">
        <i />
        <b>
          <Bolt />
          {CABLE.amps}
        </b>
      </span>
    </button>
  );
}

const Said = ({ text }: { text: string }): React.ReactElement => (
  <p key={text} aria-hidden="true" className="sz-kah__said">
    {text}
  </p>
);

interface RoomProps extends Omit<(typeof ROOMS)[number], 'room'> {
  room: RoomId;
  view: View;
}

function Room({ room, who, things, view }: RoomProps): React.ReactElement {
  const { people } = view;
  const says = people[who].says ?? (room === 'stairs' ? people.aunt.says : null);
  const soapy = room === 'bath' && view.things.heater.needed && !view.things.heater.done;
  return (
    <section className={`sz-kah__room sz-kah__room--${room}`}>
      <Wall room={room} />
      <span className="sz-kah__light" />
      <Bulb />
      {room === 'stairs' ? (
        <Door view={view} />
      ) : (
        <span className={cn('sz-kah__who', people[who].mood === 'happy' && 'sz-kah__who--jumps')}>
          <Person who={who} mood={people[who].mood} soapy={soapy} />
        </span>
      )}
      {things.map((id) => (
        <Plug key={id} id={id} view={view} />
      ))}
      <span className="sz-kah__dark" />
      <span className="sz-kah__strip" />
      {(room === 'salon' || room === 'kitchen') && (
        <span className="sz-kah__candle">
          <Candle />
        </span>
      )}
      {says && <Said text={says} />}
    </section>
  );
}

/** The flat, cut open. */
export const Rooms = ({ view }: { view: View }): React.ReactElement => (
  <div className="sz-kah__house" data-focus-group="rooms" inert={view.stage === 'card'}>
    {ROOMS.map((room) => (
      <Room key={room.room} {...room} view={view} />
    ))}
  </div>
);
