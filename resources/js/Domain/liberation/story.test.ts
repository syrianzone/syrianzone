import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DETERRENCE_ANNOUNCED } from '@/Domain/martyrs/martyrs';
import { storyTime } from './clock';
import { BEATS, CAMERA, CHAPTERS, chapterDatesAr, currentIndex, fateAr, FIGURES, momentAr, PLACES, SOURCES, WAYS } from './story';

const table = (name: string) =>
    readFileSync(`storage/app/seed_data/liberation/${name}.csv`, 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).slice(1).map((line) => line.split(','));
/** Its 3D map of the battle for Aleppo guided the arrows (`ways`), which carry no source of their own. */
const ROUTES = ['jazeera-road'];
const inOrder = (times: number[]) => expect(times).toEqual([...times].sort((a, b) => a - b));

describe('the story of the liberation', () => {
    it('tells everything in order', () => {
        for (const part of [CHAPTERS, BEATS, CAMERA]) inOrder(part.map(({ t }) => t));
        for (const way of WAYS) expect(way.to).toBeGreaterThan(way.from);
    });

    it('names a listed source for every line, figure and freed place, and lists none it does not use', () => {
        const rows = [...table('freed-places'), ...table('joined-places')].map((row) => row[row.length - 1].trim());
        const named = [...BEATS.map(({ source }) => source), ...FIGURES.flatMap(({ source }) => source ?? []), ...rows, ...ROUTES];
        expect([...new Set(named)].sort()).toEqual(SOURCES.map(({ id }) => id).sort());
        for (const { url } of SOURCES) expect(url).toMatch(/^https:\/\//);
        for (const figure of FIGURES) expect(Boolean(figure.source) !== Boolean(figure.href), figure.label).toBe(true);
    });

    it('gives the martyrs the number their page gives', () => {
        expect(FIGURES.find(({ href }) => href === '/martyrs#deterrence')?.value).toBe(String(DETERRENCE_ANNOUNCED));
    });

    it('puts a caption in every chapter, short enough for a phone', () => {
        const told = new Set(BEATS.map(({ t }) => currentIndex(CHAPTERS, t)));
        expect([...told]).toEqual(CHAPTERS.map((_, i) => i));
        for (const { text } of BEATS) expect(text.length, text).toBeLessThanOrEqual(110);
    });

    it('names each place on the map once', () => {
        expect(new Set(PLACES.map(({ name, x, y }) => `${name} ${x} ${y}`)).size).toBe(PLACES.length);
    });
});

describe('its wording', () => {
    it('counts the twelve days, and says only the month long before and after', () => {
        expect(momentAr(storyTime('2024-11-27T06:30'))).toEqual({ day: 1, date: '27 تشرين الثاني 2024', hour: '06:00' });
        expect(momentAr(storyTime('2024-12-08T06:30')).day).toBe(12);
        expect(momentAr(storyTime('2022-06-15T00:00'))).toMatchObject({ day: null, hour: null });
        expect(momentAr(storyTime('2025-05-10T00:00'))).toMatchObject({ day: null, hour: null });
    });

    it('says once what the two ends of a chapter share', () => {
        expect(chapterDatesAr(1)).toBe('27 – 28 تشرين الثاني 2024');
    });

    it('answers when a town was freed, always approximately', () => {
        expect(fateAr({ kind: 'battle', at: storyTime('2024-12-08T05:00') })).toEqual({ title: 'فجر 8 كانون الأول', detail: 'اليوم 12 من المعركة، تقريباً.' });
        expect(fateAr({ kind: 'before' }).title).toContain('قبل المعركة');
        expect(fateAr({ kind: 'occupied' }).title).toContain('الاحتلال');
        expect(fateAr({ kind: 'joined', at: storyTime('2026-02-27T12:00'), accord: true }).detail).toContain('بالاتفاق');
    });
});
