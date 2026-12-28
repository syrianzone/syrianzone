import { describe, expect, it } from 'vitest';
import { House, LIVES, type HouseEvent } from './house';
import { LEVELS, NEWS, paceOf } from './levels';
import { leastTime, storiesOf } from './nights';
import { playedBy, seeded } from './player.testing';
import { LIMIT, THINGS, THING_IDS, type ThingId } from './things';

/** A house where the power is on and nothing happens by itself. */
function lit({ level = 1, from = 9, needs = THING_IDS }: { level?: number; from?: number; needs?: readonly ThingId[] } = {}): House {
  const house = new House({ random: seeded(4), level, from });
  house.pace = { ...house.pace, surges: 0, knocks: 0, teases: 0, stays: [500, 500] };
  house.night = { ...house.night, needs, seconds: 1_000, battery: true };
  for (const id of THING_IDS) house.things[id].needed = needs.includes(id);
  house.begin();
  run(house, 6);
  house.take();
  return house;
}

function run(house: House, seconds: number): HouseEvent[] {
  const heard: HouseEvent[] = [];
  for (let i = 0; i < seconds * 20; i++) {
    house.tick(0.05);
    heard.push(...house.take());
  }
  return heard;
}

const goesOut = (house: House): void => {
  house.next = 0.01;
  house.tick(0.05);
};

describe('the power', () => {
  it('begins in the dark, and comes', () => {
    const house = new House({ random: seeded(1) });
    expect(house.stage).toBe('card');
    house.begin();
    expect(house.power).toBe(false);
    expect(run(house, 5)).toContainEqual({ type: 'came' });
    expect(house.live).toBe(true);
  });

  it('trembles before it goes', () => {
    const house = lit();
    house.next = house.pace.trembles + 0.02;
    const heard = run(house, house.pace.trembles + 0.2).map(({ type }) => type);
    expect(heard.indexOf('trembles')).toBeGreaterThanOrEqual(0);
    expect(heard.indexOf('went')).toBeGreaterThan(heard.indexOf('trembles'));
  });

  it('runs what is plugged in, and keeps what was done in the dark', () => {
    const house = lit();
    house.tap('washer');
    run(house, 5);
    const { work } = house.things.washer;
    expect(work).toBeCloseTo(5 / THINGS.washer.seconds, 1);
    goesOut(house);
    run(house, 2);
    expect(house.things.washer.work).toBeCloseTo(work, 1);
    expect(house.things.washer.on).toBe(true);
  });

  it('lets the kettle cool in the dark', () => {
    const house = lit();
    house.tap('kettle');
    run(house, 4);
    const { work } = house.things.kettle;
    goesOut(house);
    run(house, 3);
    expect(house.things.kettle.work).toBeLessThan(work - 0.1);
  });

  it('can be got ready for before it comes', () => {
    const house = new House({ random: seeded(1) });
    house.begin();
    house.tap('washer');
    expect(house.things.washer.on).toBe(true);
    run(house, 5);
    expect(house.things.washer.work).toBeGreaterThan(0);
  });
});

describe('the breaker', () => {
  it('holds as much as it says', () => {
    const house = lit();
    house.tap('washer');
    house.tap('heater');
    house.tap('phones');
    expect(house.amps).toBe(LIMIT);
    expect(run(house, 6).some(({ type }) => type === 'trip')).toBe(false);
  });

  it('falls when there is too much, and pulls out the last one', () => {
    const house = lit();
    for (const id of ['washer', 'heater', 'kettle'] as const) house.tap(id);
    expect(run(house, house.pace.holds + 0.2)).toContainEqual({ type: 'trip', id: 'kettle' });
    expect(house.live).toBe(false);
    expect(house.power).toBe(true);
    expect(house.amps).toBe(9);
  });

  it('pulls out the last one that is still in', () => {
    const house = lit();
    for (const id of ['washer', 'heater', 'iron', 'kettle', 'kettle'] as const) house.tap(id);
    expect(run(house, house.pace.holds + 0.2)).toContainEqual({ type: 'trip', id: 'iron' });
    expect(house.amps).toBe(9);
  });

  it('pulls out the cable when that was the last one', () => {
    const house = lit();
    for (const id of ['washer', 'heater'] as const) house.tap(id);
    house.cable = { on: false, left: 5, full: 5 };
    house.greet();
    const heard = run(house, house.pace.holds + 0.2);
    expect(heard.filter(({ type }) => type === 'trip' || type === 'offended')).toEqual([{ type: 'trip', id: 'cable' }, { type: 'offended' }]);
    expect(house.cable).toBeNull();
    expect(house.amps).toBe(9);
  });

  it('gives time to take something back', () => {
    const house = lit();
    for (const id of ['washer', 'heater', 'kettle'] as const) house.tap(id);
    run(house, house.pace.holds / 2);
    house.tap('kettle');
    expect(run(house, 4).some(({ type }) => type === 'trip')).toBe(false);
    expect(house.heat).toBe(0);
  });

  it('is lifted only when it is cool', () => {
    const house = lit();
    for (const id of ['washer', 'heater', 'kettle'] as const) house.tap(id);
    while (house.breaker === 'up') house.tick(0.05);
    house.lever();
    expect(house.breaker).toBe('hot');
    run(house, house.pace.hot + 0.1);
    house.lever();
    expect(house.live).toBe(true);
  });
});

describe('what needs an eye', () => {
  it('burns the shirt when the iron stays on', () => {
    const house = lit();
    house.tap('iron');
    const heard = run(house, THINGS.iron.seconds + 5 * house.pace.ease + 0.5);
    expect(heard).toContainEqual({ type: 'done', id: 'iron' });
    expect(heard).toContainEqual({ type: 'strike', why: 'shirt' });
    expect(house.lives).toBe(LIVES - 1);
  });

  it('does not run the pump without water', () => {
    const house = lit();
    house.water = false;
    Object.assign(house, { tide: 100 });
    house.tap('pump');
    expect(run(house, 3)).toContainEqual({ type: 'dry' });
    expect(house.things.pump.work).toBe(0);
    house.water = true;
    run(house, 1);
    expect(house.things.pump.work).toBeGreaterThan(0);
  });

  it.each([
    ['burns the television that stays in', false],
    ['spares the one that is pulled out', true],
  ])('%s when the current is strong', (_, pulled) => {
    const house = lit();
    house.tap('tv');
    Object.assign(house, { surgeIn: 0.1 });
    house.next = 100;
    expect(run(house, 0.3)).toContainEqual({ type: 'surge' });
    if (pulled) house.tap('tv');
    run(house, 6);
    expect(house.things.tv.gone).toBe(!pulled);
    expect(house.lives).toBe(pulled ? LIVES : LIVES - 1);
  });

  it('spares everything when the breaker is pulled down in time', () => {
    const house = lit();
    house.tap('tv');
    house.tap('fridge');
    Object.assign(house, { surgeIn: 0.1 });
    run(house, 0.3);
    house.lever();
    expect(run(house, 6)).toContainEqual({ type: 'passed' });
    expect(house.lives).toBe(LIVES);
  });

  it('runs the small things from the battery until it is flat', () => {
    const house = lit();
    house.tap('battery');
    run(house, THINGS.battery.seconds + 0.2);
    expect(house.charge).toBe(1);
    house.pace = { ...house.pace, away: [60, 60] };
    house.tap('phones');
    house.tap('washer');
    goesOut(house);
    const { washer } = house.things;
    const before = washer.work;
    expect(run(house, 20)).toContainEqual({ type: 'flat' });
    expect(house.things.phones.work).toBeGreaterThan(0.5);
    expect(washer.work).toBe(before);
  });
});

describe('people', () => {
  const upstairs = (): House => {
    const house = lit();
    house.pace = { ...house.pace, away: [60, 60] };
    house.tap('lift');
    run(house, 1);
    goesOut(house);
    return house;
  };

  it('is pulled out of the lift by hand', () => {
    const house = upstairs();
    expect(house.take()).toContainEqual({ type: 'stuck' });
    for (let i = 0; i < house.pace.pulls; i++) house.tap('lift');
    expect(house.stuck).toBeNull();
    expect(house.things.lift.done).toBe(true);
    expect(house.lives).toBe(LIVES);
  });

  it('waits only so long in the lift', () => {
    const house = upstairs();
    expect(run(house, 15 * house.pace.ease + 1)).toContainEqual({ type: 'strike', why: 'lift' });
    expect(house.things.lift.gone).toBe(true);
  });

  it.each([
    [0, false],
    [1, true],
    [2, true],
  ])('can be lost in the lift on level %i: %s', (level, lost) => {
    const house = lit({ level });
    const [, longest] = house.pace.away;
    house.pace = { ...house.pace, away: [longest, longest] };
    house.tap('lift');
    goesOut(house);
    expect(run(house, longest + 1).some(({ type }) => type === 'gaveUp')).toBe(lost);
  });

  it('goes on by itself when the power is back', () => {
    const house = upstairs();
    house.next = 0.01;
    run(house, THINGS.lift.seconds);
    expect(house.things.lift.done).toBe(true);
  });

  it('gets out at the next door while the lamp trembles', () => {
    const house = lit();
    house.tap('lift');
    house.next = house.pace.trembles + 0.02;
    run(house, 0.3);
    house.tap('lift');
    house.next = 0.01;
    run(house, 0.2);
    expect(house.stuck).toBeNull();
  });

  it('thanks for the cable with a candle', () => {
    const house = lit();
    house.lives = 2;
    Object.assign(house, { knockIn: 0.1 });
    expect(run(house, 0.3)).toContainEqual({ type: 'knock' });
    house.greet();
    expect(house.amps).toBe(2);
    expect(run(house, 8)).toContainEqual({ type: 'gift', candle: true });
    expect(house.lives).toBe(LIVES);
    expect(house.amps).toBe(0);
  });

  it('thanks for the cable when the night ends before it is out', () => {
    const house = lit({ needs: ['phones'] });
    house.lives = 1;
    Object.assign(house, { knockIn: 0.1 });
    run(house, 0.3);
    house.things.phones.done = true;
    house.things.phones.gone = false;
    house.greet();
    expect(run(house, 0.2)).toContainEqual({ type: 'gift', candle: true });
    expect(house.lives).toBe(2);
  });

  it('brings no candle to a game that is over', () => {
    const house = lit();
    house.lives = 1;
    house.things.tv.on = true;
    house.surge = { left: 0.01, full: 4 };
    house.cable = { on: true, left: 0.01, full: 8 };
    const heard = run(house, 1).map(({ type }) => type);
    expect(heard).toContain('over');
    expect(heard).not.toContain('gift');
    expect(house.lives).toBe(0);
  });

  it('takes the cable home when the night is lost', () => {
    const house = lit();
    house.lives = 2;
    Object.assign(house, { knockIn: 0.1 });
    run(house, 0.3);
    house.greet();
    house.moon = 1;
    const heard = run(house, 0.2).map(({ type }) => type);
    expect(heard).toContain('lost');
    expect(heard).not.toContain('gift');
  });
});

describe('a night', () => {
  it('ends as soon as everything is done, and the next one begins', () => {
    const house = lit({ needs: ['phones', 'kettle'] });
    house.tap('phones');
    house.tap('kettle');
    expect(run(house, 15)).toContainEqual({ type: 'won' });
    run(house, 4);
    expect(house.stage).toBe('card');
    expect(house.number).toBe(10);
    expect(house.power).toBe(false);
  });

  it('ends without a cheer when something burnt', () => {
    const spoilt = lit({ needs: ['tv', 'phones'] });
    spoilt.things.tv.gone = true;
    spoilt.things.phones.done = true;
    const shirt = lit({ needs: ['iron'] });
    Object.assign(shirt.things.iron, { on: true, done: true, left: 0.01 });
    for (const house of [spoilt, shirt]) {
      const heard = run(house, 1).map(({ type }) => type);
      expect(heard).toContain('ended');
      expect(heard).not.toContain('won');
    }
  });

  it('puts one candle out when something is left', () => {
    const house = lit();
    house.night = { ...house.night, seconds: 10 };
    const heard = run(house, 12);
    expect(heard).toContainEqual({ type: 'lost' });
    expect(house.lives).toBe(LIVES - 1);
    expect(house.stage).toBe('dawn');
  });

  it('is over with the last candle', () => {
    const house = lit();
    house.lives = 1;
    house.night = { ...house.night, seconds: 10 };
    expect(run(house, 12)).toContainEqual({ type: 'over' });
    expect(house.stage).toBe('over');
  });

  it('loses the last candle once, when two things go wrong in the same moment', () => {
    const house = lit();
    house.lives = 1;
    Object.assign(house.things.tv, { on: true });
    Object.assign(house.things.iron, { on: true, done: true, left: 0.01 });
    house.surge = { left: 0.01, full: 4 };
    const heard = run(house, 5).map(({ type }) => type);
    expect(heard.filter((type) => type === 'strike' || type === 'over')).toEqual(['strike', 'over']);
    expect(house.lives).toBe(0);
  });

  it('stays over when the last thing to do is what burnt', () => {
    const house = lit({ needs: ['iron'] });
    house.lives = 1;
    Object.assign(house.things.iron, { on: true, done: true, left: 0.01 });
    const heard = run(house, 8).map(({ type }) => type);
    expect(heard).not.toContain('won');
    expect(house.stage).toBe('over');
  });

  it('waits for who is new', () => {
    const house = new House({ random: seeded(3), level: 0 });
    house.begin();
    run(house, 400);
    expect(house.stage).toBe('night');
    expect(house.lives).toBe(LIVES);
  });

  it('tells what the family needs, and no story twice while there are others', () => {
    for (const [level] of LEVELS.entries()) {
      const house = new House({ random: seeded(level + 5), level });
      const titles: string[] = [];
      while (house.number < 12) {
        const story = storiesOf(house.pace).find(({ title }) => title === house.night.title);
        if (story) expect(house.night.needs).toContain(story.wants[0]);
        titles.push(house.night.title);
        house.begin();
        for (const id of house.night.needs) house.things[id].done = true;
        run(house, 8);
      }
      expect(new Set(titles.slice(0, 7)).size).toBe(7);
      titles.slice(1).forEach((title, i) => expect(title).not.toBe(titles[i]));
    }
  });

  it('brings one new thing each night, and asks for it', () => {
    for (const [level] of LEVELS.entries()) {
      for (let from = 0; from < 12; from++) {
        const { night, pace } = new House({ random: seeded(from * 7 + level), level, from });
        expect(pace.news).toBe(NEWS[from + LEVELS[level].ahead] ?? null);
        if (pace.news === 'iron' || pace.news === 'lift' || pace.news === 'pump' || pace.news === 'dryer') expect(night.needs).toContain(pace.news);
        expect(new Set(night.needs).size).toBe(night.needs.length);
        expect(night.seconds).toBeGreaterThan(leastTime(night.needs));
      }
    }
  });
});

// Hundreds of whole games: slower than the default five seconds on a busy runner.
describe('fair play', { timeout: 30_000 }, () => {
  const nights = (slow: number, level: number): number[] => Array.from({ length: 30 }, (_, seed) => playedBy(slow, level, seed + 1, 40).number).sort((a, b) => a - b);
  const [low, half] = [3, 15];

  it('lets a slow hand play long on the first level', () => {
    const played = nights(3, 0);
    expect(played[0]).toBeGreaterThanOrEqual(9);
    expect(played[half]).toBeGreaterThanOrEqual(14);
  });

  it('is harder on each level', () => {
    const [easy, plain, hard] = [0, 1, 2].map((level) => nights(2, level)[half]);
    expect(easy).toBeGreaterThan(plain);
    expect(plain).toBeGreaterThan(hard);
  });

  it('is hard but possible on the last one', () => {
    expect(nights(0.8, 2)[low]).toBeGreaterThanOrEqual(5);
    expect(nights(3, 2)[half]).toBeLessThanOrEqual(10);
  });

  it('ends for everybody', () => {
    for (const [level] of LEVELS.entries()) expect(playedBy(0.4, level, 11, 60).stage).toBe('over');
  });

  it('gives longer nights and longer visits to who is new', () => {
    expect(paceOf(0, 0).stays[0]).toBeGreaterThan(paceOf(0, 2).stays[1]);
    expect(paceOf(3, 0).slack).toBeGreaterThan(paceOf(3, 1).slack);
  });
});
