import type { Chance } from '../microbus/chance';
import { House } from './house';
import { LIMIT, THINGS, THING_IDS, type ThingId } from './things';

/** The same numbers from the same start. */
export function seeded(seed: number): Chance {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const left = (house: House, id: ThingId): number => (1 - house.things[id].work) * THINGS[id].seconds;

/** What a usual person does next: first what burns, then whoever is stuck, then the next thing that fits. */
export function nextHand(house: House): (() => void) | null {
  const { things } = house;
  if (house.breaker === 'down') return () => house.lever();
  if (house.breaker === 'hot') return null;
  if (things.iron.on && things.iron.done) return () => house.tap('iron');
  if (house.surge) {
    const risky = THING_IDS.find((id) => THINGS[id].delicate && things[id].on);
    return risky ? () => house.tap(risky) : null;
  }
  if (house.stuck) return () => house.tap('lift');
  if (house.trembling) return null;
  if (house.cable && !house.cable.on && house.amps + 2 <= LIMIT) return () => house.greet();
  if (things.pump.on && !house.water) return () => house.tap('pump');
  const fits = house.open
    .filter((id) => !things[id].on && house.amps + THINGS[id].amps <= LIMIT && (id !== 'pump' || house.water) && (id !== 'lift' || house.power))
    .sort((a, b) => left(house, b) * THINGS[b].amps - left(house, a) * THINGS[a].amps);
  if (fits.length > 0) return () => house.tap(fits[0]);
  const spare = house.night.battery && house.charge < 0.4 && !things.battery.on && house.amps + THINGS.battery.amps <= LIMIT;
  return spare ? () => house.tap('battery') : null;
}

/** Plays until the candles are out, or for so many nights. Each move takes `slow` seconds. */
export function playedBy(slow: number, level: number, seed: number, most = 60): House {
  const house = new House({ random: seeded(seed), level });
  let rest = slow;
  for (let i = 0; i < 400_000 && house.stage !== 'over' && house.number < most; i++) {
    if (house.stage === 'card') house.begin();
    house.tick(0.05);
    house.take();
    rest -= 0.05;
    if (rest > 0 || house.stage !== 'night') continue;
    const hand = nextHand(house);
    if (!hand) continue;
    hand();
    // Somebody who pulls a lift pulls fast.
    rest = house.stuck ? Math.min(slow, 0.35) : slow;
  }
  return house;
}
