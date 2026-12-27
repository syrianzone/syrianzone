import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { House } from './house';
import { NEW_HERE, type Kept } from './kept';
import { NEIGHBOUR, NEIGHBOURS } from './neighbours';
import { nextHand } from './player.testing';
import { Scene, type Effect } from './scene';
import { PEOPLE, TALK } from './talk';
import { THING_IDS } from './things';

let kept: Kept;
const keep = vi.fn((next: Kept): void => void (kept = next));

beforeEach(() => {
  kept = NEW_HERE;
  keep.mockClear();
});

const pass = (scene: Scene, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) scene.tick(0.05);
};

/** A night with the power on, where nothing more happens by itself. */
function lit(): { scene: Scene; house: House } {
  const scene = new Scene({ kept, keep });
  const { house } = scene;
  house.pace = { ...house.pace, surges: 0, knocks: 0, teases: 0, stays: [900, 900] };
  scene.press('card');
  for (let i = 0; i < 400 && !house.live; i++) scene.tick(0.05);
  scene.take();
  return { scene, house };
}

const sounds = (effects: Effect[]): string[] => effects.flatMap((effect) => (effect.type === 'sound' ? [effect.name] : []));
const talking = (scene: Scene): number => PEOPLE.filter((who) => scene.view().people[who].says).length;

describe('the finger', () => {
  it('waits for the power, and then shows the first thing to plug in', () => {
    const scene = new Scene({ kept, keep });
    expect(scene.view().finger).toBeNull();
    scene.press('card');
    expect(scene.view().finger).toBeNull();
    const { scene: later, house } = lit();
    expect(later.view().finger).toBe(house.night.needs[0]);
  });

  it('shows the switch when it has fallen', () => {
    const { scene, house } = lit();
    house.breaker = 'down';
    expect(scene.view().finger).toBe('lever');
  });

  it('is gone once the thing has been done three times', () => {
    kept = { ...NEW_HERE, learned: { ...NEW_HERE.learned, plug: 3 } };
    expect(lit().scene.view().finger).toBeNull();
  });

  it('keeps what was learned', () => {
    const { scene, house } = lit();
    scene.press(house.night.needs[0]);
    expect(kept.learned.plug).toBe(1);
  });
});

describe('what is seen and heard', () => {
  it('shouts when the power comes and when it goes', () => {
    const { scene, house } = lit();
    expect(scene.view()).toMatchObject({ street: true, lamp: 'on', shout: { text: 'إجت!!', kind: 'came' } });
    house.next = 0.01;
    scene.tick(0.05);
    expect(scene.view()).toMatchObject({ street: false, lamp: 'off', shout: { text: 'قطعت!', kind: 'went' } });
    expect(sounds(scene.take())).toContain('went');
  });

  it('lets the family answer the word of the street once it has gone, and not under it', () => {
    const { scene, house } = lit();
    for (const what of ['came', 'went']) {
      if (what === 'went') house.next = 0.01;
      scene.tick(0.05);
      expect(scene.view().shout).toMatchObject({ kind: what, on: true });
      for (; scene.view().shout.on; scene.tick(0.05)) expect(talking(scene)).toBe(0);
      pass(scene, 0.6);
      expect(talking(scene)).toBeGreaterThan(0);
    }
  });

  it('leaves a line that was said under the word of the street its whole time', () => {
    const freed = TALK.freed.map(([, text]) => text);
    // The aunt may be the one who answers the street, and then says something else: not in every house.
    const kept = Array.from({ length: 12 }, () => {
      const { scene, house } = lit();
      house.pace = { ...house.pace, ease: 1 };
      house.stuck = { left: 9, full: 9, pulls: 1 };
      house.things.lift.needed = true;
      // Or the lift goes up, and she is home with something else to say.
      house.power = false;
      scene.press('lift');
      expect(scene.view().covered).toBe(true);
      while (scene.view().covered) scene.tick(0.05);
      pass(scene, 2.4);
      return freed.includes(scene.view().people.aunt.says ?? '');
    });
    expect(kept).toContain(true);
  });

  it('tells everything that happens in one moment, and not only the last', () => {
    const { scene, house } = lit();
    house.things.iron.needed = true;
    Object.assign(house.things.iron, { on: true, work: 0.999 });
    Object.assign(house.things.washer, { needed: true, on: true, work: 0.999 });
    scene.tick(0.05);
    expect(scene.view().said).toBe('الغسالة: خلصت، المكوى: خلصت، شيلوها قبل ما يحترق القميص');
  });

  it('tells how many candles are left', () => {
    const { scene, house } = lit();
    Object.assign(house.pace, { still: false });
    Object.assign(house.things.iron, { needed: true, on: true, done: true, left: 0.01 });
    scene.tick(0.05);
    expect(scene.view().said).toContain('راحت شمعة، باقي تنتين');
  });

  it('thanks who pulled the lift, and does not say it went up by itself', () => {
    const { scene, house } = lit();
    house.stuck = { left: 9, full: 9, pulls: 1 };
    house.things.lift.needed = true;
    house.power = false;
    scene.press('lift');
    expect(TALK.freed.map(([, text]) => text)).toContain(scene.view().people.aunt.says);
  });

  it('shows the gift after the night when both come at once', () => {
    const { scene, house } = lit();
    house.lives = 1;
    house.cable = { on: true, left: 5, full: 7 };
    for (const id of house.night.needs) house.things[id].done = true;
    scene.tick(0.05);
    expect(scene.view().shout.text).toBe('خلّصنا الليلة!');
    pass(scene, 1.6);
    expect(scene.view().shout.text).toBe('رجعت شمعة!');
  });

  it('sends a spark to the bar for each thing that is done', () => {
    const { scene, house } = lit();
    const [first] = house.night.needs;
    scene.press(first);
    pass(scene, 40);
    const effects = scene.take();
    expect(effects).toContainEqual({ type: 'spark', from: first });
    expect(sounds(effects)).toContain('done');
    expect(scene.view().things[first].done).toBe(true);
  });

  it('gives a view that is the same while nothing changes', () => {
    const { scene } = lit();
    pass(scene, 0.05);
    const before = JSON.stringify(scene.view());
    scene.tick(0.001);
    expect(JSON.stringify(scene.view())).toBe(before);
  });

  it('lets two of them talk at once, not more', () => {
    const { scene, house } = lit();
    for (let i = 0; i < 1_200; i++) {
      if (i % 12 === 0 && house.stage === 'night') scene.press(THING_IDS[(i / 12) % THING_IDS.length]);
      scene.tick(0.05);
      expect(talking(scene)).toBeLessThanOrEqual(2);
    }
  });

  it('goes through every word it knows before it says one again', () => {
    const { scene, house } = lit();
    const heard: string[] = [];
    for (let i = 0; i < TALK.trembles.length; i++) {
      house.trembling = false;
      house.next = house.pace.trembles + 0.02;
      scene.tick(0.05);
      const said = PEOPLE.map((who) => scene.view().people[who].says).filter((text) => TALK.trembles.some(([, line]) => line === text) && !heard.includes(text!));
      heard.push(...(said as string[]));
    }
    expect(new Set(heard).size).toBe(TALK.trembles.length);
  });
});

describe('a whole game', () => {
  it.each([0, 1, 2])('runs to its end on level %i, and says how it was', (level) => {
    kept = { ...NEW_HERE, level };
    const scene = new Scene({ kept, keep });
    const { house } = scene;
    let rest = 0;
    for (let i = 0; i < 200_000 && !scene.result; i++) {
      if (house.stage === 'card') scene.press('card');
      scene.tick(0.05);
      rest -= 0.05;
      // Somebody slow, so that the game ends.
      if (house.stage === 'night' && rest <= 0 && nextHand(house)) {
        rest = 5;
        nextHand(house)!();
      }
    }
    expect(scene.result).toMatchObject({ level, jobs: house.jobs, nights: house.number + 1 });
    expect(scene.view().lives).toBe(0);
  });
});

describe('the neighbours', () => {
  /** Somebody knocks now. */
  const knock = (scene: Scene, house: House): void => {
    Object.assign(house, { cable: null, knockIn: 0.01 });
    pass(scene, 0.1);
  };

  it('come one after the other, and nobody twice before all have been', () => {
    const { scene, house } = lit();
    const came = NEIGHBOURS.map(() => {
      knock(scene, house);
      return scene.view().guest;
    });
    expect(new Set(came).size).toBe(NEIGHBOURS.length);
  });

  it('speak as people do at home, from the knock to the door', () => {
    const { scene, house } = lit();
    knock(scene, house);
    const { guest, people, said } = scene.view();
    expect(NEIGHBOUR[guest].knock).toContain(people.neighbour.says);
    expect(said).toContain(NEIGHBOUR[guest].city);
    scene.press('cable');
    expect(NEIGHBOUR[guest].cable).toContain(scene.view().people.neighbour.says);
    scene.press('cable');
    expect(NEIGHBOUR[guest].offended).toContain(scene.view().people.neighbour.says);
  });

  it('stay who they are until they have gone', () => {
    const { scene, house } = lit();
    knock(scene, house);
    const { guest } = scene.view();
    scene.press('cable');
    for (let i = 0; i < 40; i++) {
      house.cable = { on: true, left: 900, full: 900 };
      house.power = !house.power;
      pass(scene, 3);
      expect(scene.view().guest).toBe(guest);
    }
  });

  it('bring the dish of their town, which is kept once', () => {
    const { scene, house } = lit();
    const visit = (): void => {
      knock(scene, house);
      house.cable = { on: true, left: 0.01, full: 7 };
      pass(scene, 0.1);
    };
    visit();
    const { guest, shout, said } = scene.view();
    expect(shout).toMatchObject({ text: NEIGHBOUR[guest].dish, dish: guest, on: true });
    expect(said).toContain(NEIGHBOUR[guest].dish);
    expect(kept.dishes).toEqual([guest]);
    for (let i = 1; i <= NEIGHBOURS.length; i++) visit();
    expect(kept.dishes).toHaveLength(NEIGHBOURS.length);
  });
});
