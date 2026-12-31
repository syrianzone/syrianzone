import { beforeAll, describe, expect, it } from 'vitest';
import file from '../../../data/atlas-towns.json';
import { lightLine, monthAfter, nearbyTowns, peopleText, readTowns, searchTowns, suggestedTowns, townPost, type Town, type TownsFile } from './towns';

let towns: Town[];
let byCode: Map<string, Town>;
const town = (code: string) => byCode.get(code) as Town;
beforeAll(() => {
  towns = readTowns(file as TownsFile);
  byCode = new Map(towns.map((entry) => [entry.code, entry]));
});

describe('where a town is', () => {
  it('names only what the town’s own name does not say', () => {
    expect(town('C3985').place).toBe('محافظة إدلب');
    expect(town('C3987').place).toBe('محافظة إدلب');
    expect(town('C1007').place).toBe('منطقة جبل سمعان، محافظة حلب');
    expect(town('C1001').place).toBe('محافظة دمشق');
  });

  it('tells apart every two places of one name', () => {
    const lines = towns.map((entry) => `${entry.name}|${entry.place}`);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe('finding a town', () => {
  const first = (query: string) => searchTowns(towns, query, 5)[0]?.code;

  it('forgives the ways people spell a name', () => {
    expect(first('معره النعمان')).toBe('C3985');
    expect(first('داريّا')).toBe('C2498');
    expect(first('قصير')).toBe('C2733');
    expect(first('ادلب')).toBe('C3871');
    expect(first('حماه')).toBe('C2987');
  });

  it('finds a name written with or without its spaces and its article', () => {
    expect(first('كفرنبل')).toBe('C4068');
    expect(first('كفرزيتا')).toBe(first('كفر زيتا'));
    expect(first('المعضمية')).toBe(first('معضمية الشام'));
    expect(first('التل')).toBe('C2395');
  });

  it('knows the names people use that the list does not', () => {
    expect(first('كوباني')).toBe('C1946');
    expect(first('ضاحية حرستا')).toBe('C2341');
    expect(first('الطبقة')).toBe('C5929');
    expect(first('معرة مصرين')).toBe('C3947');
    expect(first('أبو كمال')).toBe('C5167');
    expect(first('الشدادي')).toBe('C4446');
  });

  it('puts the city before the villages that share its name', () => {
    expect(first('حلب')).toBe('C1007');
    expect(first('درعا')).toBe('C5993');
  });

  it('finds nothing for nothing, and nothing for nonsense', () => {
    expect(searchTowns(towns, '  ', 5)).toEqual([]);
    expect(searchTowns(towns, 'ققققق', 5)).toEqual([]);
  });

  it('suggests towns whose light came back, one from each governorate', () => {
    const suggested = suggestedTowns(towns, 6);
    expect(suggested[0].code).toBe('C3985');
    expect(suggested.every((entry) => entry.relit)).toBe(true);
    expect(new Set(suggested.map((entry) => entry.governorateId)).size).toBe(6);
  });
});

describe('the towns around a town', () => {
  it('are the closest inhabited ones, nearest first, with their distance', () => {
    const near = nearbyTowns(towns, town('C3985'), 6);
    expect(near).toHaveLength(6);
    expect(near.map(({ town: { code } }) => code)).toContain('C3984');
    expect(near.map(({ km }) => km)).toEqual(near.map(({ km }) => km).sort((a, b) => a - b));
    expect(near.every(({ town: { code, population } }) => code !== 'C3985' && population > 0)).toBe(true);
    expect(near[0].km).toBeGreaterThan(0.5);
    expect(near[5].km).toBeLessThan(8);
  });

  it('are measured in real kilometres: Aleppo to Idlib is about 56', () => {
    const [idlib] = nearbyTowns([town('C3871')], town('C1007'), 1);
    expect(idlib.km).toBeGreaterThan(50);
    expect(idlib.km).toBeLessThan(62);
  });
});

describe('what the page says', () => {
  const dark = () => ({ ...town('C3985'), relit: null });

  it('dates a return of the light, and counts the dark in whole years', () => {
    expect(town('C3985').relit).toEqual({ ym: '2025-05', monthsAfter: 5, darkMonths: 150 });
    expect(lightLine(town('C3985'), 6, 7)).toEqual({ text: 'عاد الضوء في أيار 2025 بعد 12 سنة من العتمة', good: true });
    expect(monthAfter('2024-12', 0)).toBe('2024-12');
    expect(monthAfter('2024-12', 13)).toBe('2026-01');
  });

  it('compares with 2012 only what can be measured', () => {
    expect(lightLine(dark(), 10, 12)?.text).toBe('الضوء اليوم أقوى مما كان في 2012');
    expect(lightLine(dark(), 10, 9.5)?.text).toBe('الضوء اليوم كما كان في 2012 تقريباً');
    expect(lightLine(dark(), 10, 3.6)).toEqual({ text: 'الضوء اليوم نحو 35% مما كان في 2012', good: false });
    expect(lightLine(dark(), 10, 0.1)?.text).toBe('الضوء اليوم أقل من 5% مما كان في 2012');
    expect(lightLine(dark(), 0.2, 0.3)?.text).toBe('الضوء هنا أخفت من أن تُقارن سنواته');
    expect(lightLine(dark(), null, 3)).toBeNull();
  });

  it('does not print a handful of people as an exact figure', () => {
    expect(peopleText(0)).toBe('0');
    expect(peopleText(6)).toBe('أقل من 10');
    expect(peopleText(43012)).toBe('43,012');
  });
});

describe('a post about a town', () => {
  it('gives its news, then the address of its page', () => {
    expect(townPost(town('C3985'), 'عاد الضوء في أيار 2025 بعد 12 سنة من العتمة')).toBe(
      [
        'معرة النعمان اليوم',
        'عاد إليها 44,061 شخصاً منذ كانون الأول 2024.',
        'عاد الضوء في أيار 2025 بعد 12 سنة من العتمة.',
        '',
        'ابحث عن بلدتك:',
        'https://syrian.zone/atlas/my-town?t=C3985',
      ].join('\n'),
    );
  });

  it('counts people the way Arabic does, and leaves out what it does not know', () => {
    const post = (back: number) => townPost({ ...town('C3985'), fromDisplacement: back, fromAbroad: 0 }, null).split('\n')[1];
    expect(post(6)).toBe('عاد إليها أقل من 10 أشخاص منذ كانون الأول 2024.');
    expect(post(105)).toContain('105 أشخاص');
    expect(post(700)).toContain('700 شخص منذ');
    expect(post(0)).toBe('');
  });

  it('fits in a post on X, whatever the town', () => {
    const longest = Math.max(...towns.map((entry) => townPost(entry, lightLine(entry, 10, 12)?.text ?? null).length));
    expect(longest).toBeLessThan(280);
  });
});
