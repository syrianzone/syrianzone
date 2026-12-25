import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { blockStand, glide } from './hall';
import { DETERRENCE_ANNOUNCED, DETERRENCE_NAMES, drawnOut, LEADERS, REGISTER, registerEntries } from './martyrs';
import { ARCHIVES, FIGURE_GROUPS } from './references';

const portraits = resolve(process.cwd(), 'public/images/martyrs');
const everyone = [...LEADERS, ...REGISTER];

describe('the martyrs memorial data', () => {
    it('keeps every name of the ردع العدوان list, equal names included', () => {
        expect(DETERRENCE_ANNOUNCED).toBe(434);
        expect(DETERRENCE_NAMES).toHaveLength(432);
        expect(new Set(DETERRENCE_NAMES).size).toBeLessThan(432);
    });

    it('draws out the first word of a role where its letters join', () => {
        expect(drawnOut('قائد لواء التوحيد')).toBe('قـــــائد لواء التوحيد');
        expect(drawnOut('القائد العسكري')).toBe('القـــــائد العسكري');
        expect(drawnOut('مؤسس حركة')).toBe('مؤســـــس حركة');
        expect(drawnOut('المسؤول الشرعي')).toBe('المســـــؤول الشرعي');
        for (const { role } of LEADERS) expect(drawnOut(role).replace('ـــــ', ''), role).toBe(role);
    });

    it('names nobody in both the hall and the register', () => {
        expect(new Set(everyone.map((martyr) => martyr.slug)).size).toBe(everyone.length);
        expect(new Set(everyone.map((martyr) => martyr.name)).size).toBe(everyone.length);
    });

    it('gives each person a source and a known governorate', () => {
        for (const martyr of everyone) {
            expect(martyr.sources.length, martyr.slug).toBeGreaterThan(0);
            expect(GOVERNORATES_BY_ID[martyr.governorate], martyr.slug).toBeDefined();
        }
    });

    it('walks the hall by year', () => {
        const years = LEADERS.map((martyr) => martyr.year);
        expect(years).toEqual([...years].sort());
    });

    it('has a file and a credit for each portrait, and no file without a person', () => {
        const slugs = everyone.flatMap((martyr) => martyr.portrait ?? []).sort();
        for (const slug of slugs) expect(existsSync(`${portraits}/${slug}.webp`), slug).toBe(true);
        expect(readdirSync(portraits).filter((file) => file.endsWith('.webp')).map((file) => file.slice(0, -5)).sort()).toEqual(slugs);

        const credits = JSON.parse(readFileSync(`${portraits}/credits.json`, 'utf8')) as { slug: string; credit: string; source: string | null }[];
        expect(credits.map((credit) => credit.slug).sort()).toEqual(slugs);
        // A photo handed to us has no address, so its credit says who supplied it.
        for (const { slug, credit, source } of credits) {
            if (source === null) expect(credit, slug).toContain('supplied by the contributor');
            else expect(source, slug).toMatch(/^https?:\/\//);
        }
    });

    it('links every figure and archive to its source', () => {
        for (const { url } of [...FIGURE_GROUPS.flatMap((group) => group.figures), ...ARCHIVES]) expect(url).toMatch(/^https:\/\//);
    });

    it('reads the year out of a visitor\'s free-text date', () => {
        const added = { slug: 'added-x', name: 'اسم', role: null, governorate: null, bio: null, source_url: null };
        expect(registerEntries([{ ...added, died_on: '15 آذار 2012' }]).at(-1)?.year).toBe(2012);
        expect(registerEntries([{ ...added, died_on: '15 آذار ٢٠١٢' }]).at(-1)?.year).toBe(2012);
        expect(registerEntries([{ ...added, died_on: 'غير معروف' }]).at(-1)?.year).toBeNull();
    });

    it('stands only the middle block out of the wall', () => {
        expect(blockStand(0)).toBe(0);
        expect([1, -1, 5].map(blockStand)).toEqual([1, 1, 1]);
        expect(blockStand(0.5)).toBeCloseTo(0.5);
        expect(blockStand(-0.2)).toBeCloseTo(blockStand(0.2));
    });

    it('glides to its goal without passing it, at any frame rate', () => {
        for (const seconds of [1 / 120, 1 / 60, 1 / 20]) {
            let state = { offset: 0, speed: 0 };
            for (let time = 0; time < 2; time += seconds) {
                const next = glide(state, 416, seconds);
                expect(next.offset).toBeGreaterThanOrEqual(state.offset);
                expect(next.offset).toBeLessThanOrEqual(416);
                state = next;
            }
            expect(state.offset).toBeCloseTo(416, 0);
        }
    });
});
