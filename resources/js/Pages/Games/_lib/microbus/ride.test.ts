import { describe, expect, it } from 'vitest';
import type { Chance } from './chance';
import { CITIES } from './cities';
import { LEVELS, paceOf, type Pace } from './levels';
import { FULL_TRAY, NOTES, makeable, sum, withNote, type Tray } from './money';
import { Ride, waits, type RideEvent, type Seat } from './ride';
import { WRITINGS } from './writings';

/** The same numbers from the same start. */
function seeded(seed: number): Chance {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type EventOf<T extends RideEvent['type']> = Extract<RideEvent, { type: T }>;

const PILES: Tray = { 10: 9, 25: 9, 50: 9, 100: 9, 200: 9, 500: 9 };
const worth = (tray: Tray): number => sum(NOTES.map((note) => note * tray[note]));
const heard = (ride: Ride, type: RideEvent['type']): boolean => ride.take().some((event) => event.type === type);

/** Rides on until something happens. */
function until<T extends RideEvent['type']>(ride: Ride, type: T): EventOf<T> {
  for (let i = 0; i < 4000; i++) {
    ride.tick(0.05);
    const event = ride.take().find((e): e is EventOf<T> => e.type === type);
    if (event) return event;
  }
  throw new Error(`no ${type}`);
}

/** A ride up to the first passenger who wants change. */
function asked(seed: number, level = 1): { ride: Ride; at: number; seat: Seat; change: number } {
  const ride = new Ride({ random: seeded(seed), level });
  const { at } = until(ride, 'ask');
  const seat = ride.seats[at];
  return { ride, at, seat, change: seat.payment!.change };
}

describe('giving change', () => {
  it('thanks for the right change', () => {
    const { ride, at, seat, change } = asked(3);
    const { people } = seat.payment!;
    makeable(change, ride.tray)!.forEach((note) => ride.pick(note));
    ride.tap(at);
    expect(ride.riders).toBe(people);
    expect(ride.lives).toBe(3);
    expect(ride.streak).toBe(1);
  });

  it('refuses too little and gives it back', () => {
    const { ride, at, seat } = asked(3);
    ride.pick(10);
    const before = worth(ride.tray) + ride.held;
    ride.tap(at);
    expect(seat.state).toBe('ask');
    expect(ride.held).toBe(0);
    expect(worth(ride.tray)).toBe(before);
    expect(ride.lives).toBe(3);
  });

  it('takes a life for too much', () => {
    const { ride, at, change } = asked(3);
    ride.pick(200);
    ride.tap(at);
    expect(ride.lives).toBe(2);
    expect(ride.pocket).toBe(200 - change);
  });

  it('costs nothing on the first line of the easy level', () => {
    const { ride, at, seat, change } = asked(3, 0);
    const before = worth(ride.tray);
    ride.pick(200);
    ride.tap(at);
    expect(seat.state).toBe('ask');
    expect(ride.lives).toBe(3);
    expect(ride.pocket).toBe(0);
    expect(worth(ride.tray)).toBe(before);
    expect(ride.take()).toContainEqual({ type: 'extra', at, by: 200 - change });
  });

  it('starts the party after five in a row', () => {
    const ride = new Ride({ random: seeded(7), level: 0 });
    for (let i = 0; i < 5; i++) {
      const { at } = until(ride, 'ask');
      ride.tray = PILES;
      makeable(ride.seats[at].payment!.change, PILES)!.forEach((note) => ride.pick(note));
      ride.tap(at);
    }
    expect(ride.party).toBe(true);
    expect(heard(ride, 'party')).toBe(true);
  });
});

describe('a ride', () => {
  it('ends when three passengers are left waiting', () => {
    const ride = new Ride({ random: seeded(5), level: 1 });
    for (let i = 0; i < 6000 && !ride.over; i++) ride.tick(0.05);
    expect(ride.over).toBe(true);
    expect(ride.lives).toBe(0);
  });

  it('never sits somebody in two seats', () => {
    for (let seed = 1; seed < 40; seed++) {
      const ride = new Ride({ random: seeded(seed) });
      ride.startLine(3);
      for (let i = 0; i < 200; i++) {
        ride.tick(0.1);
        const here = ride.seats.filter(({ state }) => state !== 'empty').map(({ who }) => who);
        expect(new Set(here).size).toBe(here.length);
      }
    }
  });

  it('starts in the chosen city and visits every other one before it comes back', () => {
    for (let from = 0; from < CITIES.length; from++) {
      const ride = new Ride({ random: seeded(from + 1), from });
      expect(ride.city).toBe(CITIES[from]);
      expect(new Set(CITIES.map((_, line) => ride.cityAt(line).id)).size).toBe(CITIES.length);
      expect(ride.cityAt(CITIES.length)).toBe(ride.cityAt(0));
    }
  });

  it('leaves nothing of the last line for the next', () => {
    const ride = new Ride({ random: seeded(6) });
    ride.startLine(2);
    ride.pace = { ...ride.pace, alone: false };
    ride.nextCar = 0;
    ride.traffic(0.1);
    ride.nextHen = 0;
    ride.loose(0.1);
    ride.pick(10);
    expect([ride.passer, ride.hen, ride.held]).toEqual([expect.anything(), expect.anything(), 10]);
    ride.arrive();
    expect([ride.passer, ride.hen, ride.stage, ride.held]).toEqual([null, null, 'stop', 0]);
    ride.take();
    ride.honk();
    ride.catchHen();
    ride.pick(10);
    expect(ride.take()).toEqual([]);
  });

  it('puts the open hand back in the tray at a bump', () => {
    const ride = new Ride({ random: seeded(5) });
    ride.startLine(5);
    ride.nextHen = 999;
    const before = worth(ride.tray);
    until(ride, 'bumpSoon');
    ride.pick(10);
    ride.pick(25);
    until(ride, 'bump');
    expect(ride.palm).toEqual([]);
    expect(worth(ride.tray)).toBe(before);
  });
});

describe('the horn', () => {
  it('gives everybody waiting more time when a painted car answers, once', () => {
    const { ride, seat } = asked(4);
    ride.nextCar = 0;
    until(ride, 'car');
    seat.left = seat.full * 0.4;
    ride.honk();
    expect(seat.left / seat.full).toBeCloseTo(0.7);
    expect(ride.caught).toHaveLength(1);
    const { left } = seat;
    ride.honk();
    expect(seat.left).toBe(left);
    expect(ride.caught).toHaveLength(1);
  });

  it('shows every writing before one comes back', () => {
    const ride = new Ride({ random: seeded(9) });
    const seen = WRITINGS.map(() => {
      ride.passer = null;
      ride.nextCar = 0;
      ride.traffic(0.1);
      return ride.passer!.writing;
    });
    expect(new Set(seen).size).toBe(WRITINGS.length);
  });

  const sleeper = (): Ride => {
    const ride = new Ride({ random: seeded(2) });
    ride.startLine(1);
    ride.seats[0] = { ...ride.seats[0], state: 'sleep', who: 1, left: 8, full: 8 };
    ride.take();
    return ride;
  };

  it('wakes a sleeper, also when the sleeper is touched', () => {
    for (const wake of [(ride: Ride) => ride.honk(), (ride: Ride) => ride.tap(0)]) {
      const ride = sleeper();
      wake(ride);
      expect(ride.seats[0].state).toBe('empty');
      expect(heard(ride, 'woke')).toBe(true);
    }
  });

  it('is missed by a sleeper nobody wakes', () => {
    const ride = sleeper();
    ride.streak = 3;
    ride.seats[0].left = 0.01;
    ride.tick(0.05);
    expect(ride.streak).toBe(0);
    expect(heard(ride, 'missed')).toBe(true);
  });
});

describe('the hen', () => {
  const loose = (tens: number): Ride => {
    const ride = new Ride({ random: seeded(2) });
    ride.startLine(5);
    ride.tray = { ...FULL_TRAY, 10: tens };
    ride.nextHen = 0;
    ride.loose(0.01);
    return ride;
  };

  it('leaves three tens when it is caught', () => {
    const ride = loose(7);
    ride.catchHen();
    ride.catchHen();
    expect(ride.tray[10]).toBe(10);
  });

  it('eats a ten when it is not, if there is one', () => {
    for (const [tens, left] of [[7, 6], [0, 0]]) {
      const ride = loose(tens);
      ride.loose(10);
      expect(ride.tray[10]).toBe(left);
    }
  });
});

describe('the three levels', () => {
  const NEW = ['calls', 'hens', 'sleepers', 'bumps'] as const;

  const expectHarder = (easy: Pace, hard: Pace, what: string): void => {
    expect(hard.patience, what).toBeLessThanOrEqual(easy.patience);
    expect(hard.gap, what).toBeLessThanOrEqual(easy.gap);
    for (const key of ['asking', 'people', 'speed'] as const) expect(hard[key], what).toBeGreaterThanOrEqual(easy[key]);
    for (const key of NEW) expect(!easy[key] || hard[key], `${what}: ${key}`).toBeTruthy();
  };

  it('never get easier, from line to line and from level to level', () => {
    LEVELS.forEach((_, level) => {
      for (let line = 0; line < 12; line++) {
        expectHarder(paceOf(line, level), paceOf(line + 1, level), `level ${level} line ${line}`);
        if (level > 0) expectHarder(paceOf(line, level - 1), paceOf(line, level), `line ${line} level ${level}`);
      }
    });
  });

  it('easy starts with nothing but change and brings one new thing a line', () => {
    expect([0, 1, 2, 3, 4].map((line) => NEW.filter((key) => paceOf(line, 0)[key]).length)).toEqual([0, 1, 2, 3, 4]);
  });

  it('easy lets nobody run out of time on the first line', () => {
    const ride = new Ride({ random: seeded(8) });
    for (let i = 0; i < 20_000; i++) ride.tick(0.05);
    expect([ride.lives, ride.line]).toEqual([3, 0]);
  });
});

describe('easy, played slowly', () => {
  /** Does the one thing that waits. */
  const answer = (ride: Ride): void => {
    const at = ride.seats.findIndex(waits);
    if (ride.passer?.answered === false) ride.honk();
    else if (ride.hen) ride.catchHen();
    else {
      ride.tray = PILES;
      if (ride.seats[at].state === 'ask') makeable(ride.seats[at].payment!.change, PILES)!.forEach((note) => ride.pick(note));
      ride.tap(at);
    }
  };

  it('brings one thing at a time for five lines, with a pause after every passenger', () => {
    for (let seed = 1; seed < 16; seed++) {
      const ride = new Ride({ random: seeded(seed) });
      let sincePaid = 9;
      let waited = 0;
      for (let i = 0; i < 24_000 && ride.line < 5; i++) {
        ride.tick(0.05);
        sincePaid += 0.05;
        if (heard(ride, 'ask')) expect(sincePaid).toBeGreaterThan(1.9);
        const things = ride.seats.filter(waits).length + Number(ride.passer?.answered === false) + Number(ride.hen !== null);
        expect(things, `seed ${seed} line ${ride.line}`).toBeLessThan(2);
        waited = things ? waited + 1 : 0;
        if (waited < 40) continue;
        if (ride.seats.some(({ state }) => state === 'ask') && !ride.hen && ride.passer?.answered !== false) sincePaid = 0;
        answer(ride);
        waited = 0;
      }
      expect(ride.line, `seed ${seed}`).toBe(5);
    }
  });

  it('shows the sum and waits long', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { seat } = asked(seed, 0);
      expect(seat.hint).toBe(true);
      expect(seat.full).toBeGreaterThanOrEqual(24);
    }
  });
});

describe('the painted cars', () => {
  it('are kept by a name of their own', () => {
    expect(new Set(WRITINGS.map(({ name }) => name)).size).toBe(WRITINGS.length);
  });
});
