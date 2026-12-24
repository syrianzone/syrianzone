import { describe, expect, it } from 'vitest';
import {
  EMPTY_PLAN, agreement, decodePlan, needs, personaOf, remaining, stepped, tangle, toggledSubFile,
  withPoints, type Plan,
} from './plan';
import { INITIAL_TOPICS } from '../data';
import { encodeShareState } from '../shareState';

const plan = (points: Record<string, number>, subFiles: string[] = []): Plan => ({ points, subFiles });

describe('spending the hundred points', () => {
  it('never goes over the budget or under zero', () => {
    const spent = plan({ economy: 60, justice: 30 });
    expect(withPoints(spent, 'housing', 50).points.housing).toBe(10);
    expect(withPoints(spent, 'economy', -5).points.economy).toBe(0);
    expect(remaining(spent)).toBe(10);
    expect(spent.points).toEqual({ economy: 60, justice: 30 });
  });

  it('steps to the next multiple of five, or by whatever is left', () => {
    expect(stepped(plan({ economy: 0 }), 'economy', 1).points.economy).toBe(5);
    expect(stepped(plan({ economy: 33 }), 'economy', 1).points.economy).toBe(35);
    expect(stepped(plan({ economy: 33 }), 'economy', -1).points.economy).toBe(30);
    expect(stepped(plan({ economy: 97 }), 'justice', 1).points.justice).toBe(3);
    expect(stepped(plan({ economy: 0 }), 'economy', -1).points.economy).toBe(0);
  });
});

describe('two plans side by side', () => {
  it('agree on the points both gave to the same files', () => {
    const mine = plan({ economy: 60, justice: 40 });
    expect(agreement(mine, mine)).toBe(100);
    expect(agreement(mine, plan({ economy: 35, justice: 45, housing: 20 }))).toBe(75);
    expect(agreement(plan({ economy: 100 }), plan({ justice: 100 }))).toBe(0);
  });
});

describe('the persona', () => {
  it('waits for the whole budget', () => {
    expect(personaOf(EMPTY_PLAN)).toBeNull();
    expect(personaOf(plan({ economy: 99 }))).toBeNull();
  });

  it('is that of the one file that leads', () => {
    const result = personaOf(plan({ economy: 40, justice: 35, housing: 25 }));
    expect(result?.id).toBe('economy');
    expect(result?.title).toBe(INITIAL_TOPICS[0].persona.title);
  });

  it('says so when files share the lead, instead of naming the first in the list', () => {
    const two = personaOf(plan({ justice: 50, security: 50 }));
    expect(two?.title).toBe('العدالة والأمن أولاً');
    expect(two?.desc).toBe('تساوت أولوياتك: 50 نقطة لكلٍّ منهما.');

    const five = personaOf(plan({ economy: 20, justice: 20, housing: 20, security: 20, politics: 20 }));
    expect(five?.desc).toBe('تساوت أولوياتك: 20 نقطة لكلٍّ منها.');
  });
});

describe('sub-files', () => {
  it('toggles one and stops at the limit', () => {
    const one = toggledSubFile(EMPTY_PLAN, 'salaries');
    expect(one.subFiles).toEqual(['salaries']);
    expect(toggledSubFile(one, 'salaries').subFiles).toEqual([]);

    const full = plan({}, ['salaries', 'private_sector', 'agriculture_industry', 'corruption_trials', 'arms_control']);
    expect(toggledSubFile(full, 'drug_rehab')).toBe(full);
    expect(toggledSubFile(full, 'salaries').subFiles).toHaveLength(4);
  });

  it('names what a choice needs first, until it is chosen too', () => {
    const [open] = needs(plan({}, ['drug_rehab']));
    expect(open.missing.map((sub) => sub.id)).toEqual(['arms_control']);
    expect(open.warning).not.toBe('');

    const met = needs(plan({}, ['drug_rehab', 'arms_control']));
    expect(met[0].missing).toEqual([]);
    expect(met[0].dependent).toBe(true);
    expect(met[1].dependent).toBe(false);
  });

  it('measures how tangled the plan is, up to 100', () => {
    expect(tangle(EMPTY_PLAN).value).toBe(10);
    expect(tangle(plan({}, ['drug_rehab'])).value).toBe(43);
    expect(tangle(plan({}, ['drug_rehab', 'political_parties', 'slum_reconstruction', 'abroad_naturalization', 'transportation_network'])).value).toBe(100);
  });
});

describe('plans kept in a link or on the device', () => {
  it('reads what it wrote and refuses anything else', () => {
    const mine = plan({ economy: 60, justice: 40 }, ['salaries']);
    const state = encodeShareState(mine.points, mine.subFiles);
    expect(decodePlan(state)).toEqual(mine);
    expect(decodePlan('')).toBeNull();
    expect(decodePlan('not a plan')).toBeNull();
    expect(decodePlan(encodeShareState({ bogus: 5 }, []))).toBeNull();
  });
});
