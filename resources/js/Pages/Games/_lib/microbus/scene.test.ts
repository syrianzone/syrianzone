import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_HERE, type Kept } from './kept';
import { makeable } from './money';
import type { Ride, RideEvent } from './ride';
import { Scene, wantOf, type Effect, type Place } from './scene';
import { WRITINGS } from './writings';

let kept: Kept;
const keep = vi.fn((next: Kept): void => void (kept = next));

beforeEach(() => {
  kept = NEW_HERE;
  keep.mockClear();
});

const pass = (scene: Scene, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) scene.tick(0.05);
};

/** A scene up to the first passenger who wants change, with the road empty. */
function asked(): { scene: Scene; ride: Ride; at: number; change: number } {
  const scene = new Scene({ kept, keep });
  const { ride } = scene;
  ride.nextCar = 999;
  for (let i = 0; i < 4000 && !ride.seats.some(({ state }) => state === 'ask'); i++) scene.tick(0.05);
  const at = ride.seats.findIndex(({ state }) => state === 'ask');
  return { scene, ride, at, change: ride.seats[at].payment!.change };
}

/** Does what the finger says until it points at a passenger. */
function follow(scene: Scene): Place[] {
  const places: Place[] = [];
  for (let i = 0; i < 9; i++) {
    const { finger } = scene.view();
    if (!finger) break;
    places.push(finger);
    if (finger.startsWith('seat')) break;
    scene.press(finger);
  }
  return places;
}

const sounds = (effects: Effect[]): string[] => effects.flatMap((effect) => (effect.type === 'sound' ? [effect.name] : []));

describe('the finger', () => {
  it('counts out the change and then shows who it is for', () => {
    const { scene, ride, at, change } = asked();
    const notes = makeable(change, ride.tray)!.map((note) => `pile-${note}`);
    expect(follow(scene)).toEqual([...notes, `seat-${at}`]);
    expect(ride.held).toBe(change);
  });

  it('points at the hand when it holds too much for everybody', () => {
    const { scene, ride } = asked();
    ride.pick(200);
    expect(scene.view().finger).toBe('palm');
  });

  it('is gone once it has been done three times', () => {
    kept = { ...NEW_HERE, learned: { ...NEW_HERE.learned, paid: 3 } };
    expect(asked().scene.view().finger).toBeNull();
  });
});

describe('what is said', () => {
  it('names the payment for who cannot see it', () => {
    expect(wantOf(0, { kind: 'ask', people: 2, paid: 100 })).toBe('مقعد 1، راكبين دفعوا 100');
    expect(wantOf(4, { kind: 'ask', people: 3, paid: 500 })).toBe('مقعد 5، 3 ركّاب دفعوا 500');
    expect(wantOf(8, { kind: 'call', text: 'عاليمين!' })).toBe('مقعد 9، عاليمين!');
    expect(wantOf(2, null)).toBe('مقعد 3');
  });

  it('says which seat it is, so that two alike are both heard', () => {
    const { scene, at } = asked();
    expect(scene.view().news).toMatch(new RegExp(`^مقعد ${at + 1}، .*دفع(?:وا)? \\d+$`));
  });

  it('puts the payment back after a wrong answer has been heard', () => {
    const { scene, at } = asked();
    scene.press(`seat-${at}`);
    expect(scene.view().seats[at].bubble).toEqual({ kind: 'bad', text: 'والباقي؟' });
    pass(scene, 1.5);
    expect(scene.view().seats[at].bubble?.kind).toBe('ask');
  });
});

describe('the album', () => {
  it('keeps a car whose driver answered, and only once', () => {
    const { scene, ride } = asked();
    for (const _ of [1, 2]) {
      ride.passer = { writing: 4, left: 3, full: 3, answered: false };
      scene.press('window');
    }
    expect(kept.writings).toEqual([WRITINGS[4].name]);
    expect(sounds(scene.take()).filter((name) => name === 'answered')).toHaveLength(2);
  });
});

describe('the end', () => {
  it('leaves the result after the last word of the driver', () => {
    const { scene, ride, at } = asked();
    ride.riders = 7;
    ride.lives = 1;
    ride.pace = { ...ride.pace, still: false };
    ride.seats[at].left = 0;
    scene.tick(0.05);
    expect(scene.view().driver).toBe('angry');
    expect(scene.result).toBeNull();
    pass(scene, 2);
    expect(scene.result).toMatchObject({ riders: 7, level: 0, lines: 1, pocket: 0, caught: [] });
  });
});

describe('the last stop', () => {
  it('is announced also when something would have happened at that moment', () => {
    const { scene, ride } = asked();
    ride.startLine(3);
    pass(scene, 0.1);
    Object.assign(ride, { served: ride.pace.customers, nextHen: 0, nextCar: 0, pace: { ...ride.pace, alone: false } });
    scene.take();
    scene.tick(0.05);
    expect(sounds(scene.take())).toEqual(['arrive']);
    expect(ride.stage).toBe('stop');
  });
});

describe('the road', () => {
  it('is heard: a bump, a hen on the loose and a bus asked for change', () => {
    const { scene, ride } = asked();
    const happens: Partial<Record<RideEvent['type'], () => void>> = {
      bump: () => Object.assign(ride, { pace: { ...ride.pace, bumps: 20, alone: false }, bump: 0.01 }),
      hen: () => Object.assign(ride, { pace: { ...ride.pace, hens: true, alone: false }, nextHen: 0 }),
      swap: () => {
        ride.tray = { ...ride.tray, 25: 0 };
        ride.pick(25);
      },
    };
    for (const [type, happen] of Object.entries(happens)) {
      scene.take();
      happen();
      scene.tick(0.05);
      expect(sounds(scene.take()), type).toContain(type);
    }
  });
});
