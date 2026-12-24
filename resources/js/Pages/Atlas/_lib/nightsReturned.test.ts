import { describe, expect, it } from 'vitest';
import file from '../../../../data/atlas-towns.json';
import { readTowns, TOWNS_PAGE, type TownsFile } from '@/Domain/atlas/towns';
import {
  backAt, isReturnedLink, NEWEST_RETURN, relitTowns, RETURN_MONTHS, returnedHeadline, returnedMonth, returnedNews, returnedPeople, returnedStep, returnedUrl,
} from './nightsReturned';

const relit = relitTowns(readTowns(file as TownsFile));

describe('the lights that came back', () => {
  it('counts the same towns as «بلدتي اليوم», largest first', () => {
    expect(relit).toHaveLength(TOWNS_PAGE.relit);
    expect(relit[0].population).toBe(Math.max(...relit.map((town) => town.population)));
  });

  it('runs from the first month of the returns to the newest night', () => {
    expect(RETURN_MONTHS[0]).toBe('2024-12');
    expect(RETURN_MONTHS[NEWEST_RETURN]).toBe(TOWNS_PAGE.lights.nights.at(-1)?.ym);
    expect(relit.every((town) => (town.relit?.monthsAfter ?? -1) >= 0 && (town.relit?.monthsAfter ?? 99) <= NEWEST_RETURN)).toBe(true);
  });

  it('only grows, and ends with every one of them', () => {
    const counts = RETURN_MONTHS.map((_, step) => backAt(relit, step).length);
    expect(counts[0]).toBe(0);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts.at(-1)).toBe(TOWNS_PAGE.relit);
  });

  it('adds up by governorate', () => {
    const governorates = [...new Set(relit.map((town) => town.governorateId))];
    expect(governorates.reduce((sum, id) => sum + backAt(relit, NEWEST_RETURN, id).length, 0)).toBe(TOWNS_PAGE.relit);
    expect(backAt(relit, NEWEST_RETURN, 'idlib').every((town) => town.governorateId === 'idlib')).toBe(true);
  });
});

describe('the words', () => {
  it('counts towns the Arabic way, up to the month that is shown', () => {
    expect(returnedHeadline(466, NEWEST_RETURN)).toBe('عاد الضوء إلى 466 بلدة وقرية حتى تشرين الأول 2026');
    expect(returnedHeadline(72, 5, 'إدلب')).toBe('عاد الضوء إلى 72 بلدة وقرية في إدلب حتى أيار 2025');
    expect(returnedHeadline(7, 5, 'اللاذقية')).toBe('عاد الضوء إلى 7 بلدات وقرى في اللاذقية حتى أيار 2025');
    expect(returnedHeadline(2, 5, 'السويداء')).toBe('عاد الضوء إلى بلدتين في السويداء حتى أيار 2025');
    expect(returnedHeadline(1, 2)).toBe('عاد الضوء إلى بلدة واحدة حتى شباط 2025');
  });

  // Damascus never went dark for years: nothing may suggest that its light is still to come.
  it('says that none was seen, not that the light is gone', () => {
    expect(returnedHeadline(0, 0)).toBe('لم نرصد في سوريا بلدة عاد إليها الضوء حتى كانون الأول 2024');
    expect(returnedHeadline(0, 5, 'دمشق')).toBe('لم نرصد في دمشق بلدة عاد إليها الضوء حتى أيار 2025');
  });

  it('rounds the people who live there, because the survey is an estimate', () => {
    const people = (...populations: number[]) => returnedPeople(populations.map((population) => ({ ...relit[0], population })));
    expect(returnedPeople(relit)).toBe('يعيش فيها نحو 1.3 مليون شخص');
    expect(people(273_812)).toBe('يعيش فيها نحو 270,000 شخص');
    expect(people(4000, 964)).toBe('يعيش فيهما نحو 5,000 شخص');
    expect(people(118)).toBe('يعيش فيها نحو 120 شخصًا');
  });

  it('names the largest town a month brought', () => {
    expect(returnedNews(relit, 5)).toBe('عاد الضوء إلى معرة النعمان و104 غيرها');
    expect(returnedNews(relit, 2)).toBe('عاد الضوء إلى معدان');
    expect(returnedNews(relit.filter((town) => town.relit?.monthsAfter === 5).slice(0, 3), 5)).toBe('عاد الضوء إلى معرة النعمان وبلدتين غيرها');
    expect(returnedNews(relit.filter((town) => town.relit?.monthsAfter === 5).slice(0, 2), 5)).toBe('عاد الضوء إلى معرة النعمان وقلعة المضيق');
    expect(returnedNews(relit, NEWEST_RETURN)).toBeUndefined();
  });

  it('gives each month its count', () => {
    expect(returnedMonth(5, 175)).toBe('أيار 2025، 175 بلدة وقرية');
    expect(returnedMonth(6, 2)).toBe('حزيران 2025، بلدتان');
    expect(returnedMonth(0, 0)).toBe('كانون الأول 2024');
  });
});

describe('the address', () => {
  const step = (search: string) => returnedStep(new URLSearchParams(search));

  it('opens the view, its governorate and its month', () => {
    const url = returnedUrl('https://syrian.zone/atlas/nights?at=33.50,36.30&utm=x', { gov: 'idlib', step: 5 });
    expect(url).toBe('https://syrian.zone/atlas/nights?utm=x&gov=idlib&view=returned&month=2025-05');
    expect(isReturnedLink(new URL(url).searchParams)).toBe(true);
    expect(step(new URL(url).search)).toBe(5);
  });

  it('leaves out the newest month, so a link sent today shows tomorrow’s map', () => {
    expect(returnedUrl('https://syrian.zone/atlas/nights?month=2025-01&base=2012-10&view=swipe&split=40', { step: NEWEST_RETURN }))
      .toBe('https://syrian.zone/atlas/nights?view=returned');
    expect(step('?view=returned')).toBe(NEWEST_RETURN);
  });

  it('shows the newest month for a month it does not have', () => {
    expect(step('?view=returned&month=2012-10')).toBe(NEWEST_RETURN);
    expect(isReturnedLink(new URLSearchParams('?month=2025-05'))).toBe(false);
  });
});
