import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { STORY_END, storyTime } from './clock';
import { fateOf, freedOverTime, sharesOverTime, unpackHours } from './hours';
import { PLACES } from './story';

const hours = unpackHours(new Uint8Array(gunzipSync(readFileSync('public/assets/liberation/hours.bin'))));
const place = (name: string) => PLACES.find((entry) => entry.name === name) as (typeof PLACES)[number];
const fate = (name: string) => fateOf(hours, place(name).x, place(name).y);
const around = (name: string, from: string, to: string) => {
    const answer = fate(name);
    expect(answer.kind, name).toBe('battle');
    if (answer.kind !== 'battle') return;
    expect(answer.at, name).toBeGreaterThan(storyTime(from));
    expect(answer.at, name).toBeLessThan(storyTime(to));
};

describe('the hours of the land', () => {
    it('fills every grid', () => {
        for (const grid of [hours.fallen, hours.taken, hours.joined, hours.zones, hours.seams, hours.high]) expect(grid).toHaveLength(hours.cols * hours.rows);
    });

    it('frees the cities on their days', () => {
        around('حلب', '2024-11-29T12:00', '2024-11-30T18:00');
        around('حماة', '2024-12-05T00:00', '2024-12-06T00:00');
        around('حمص', '2024-12-07T06:00', '2024-12-08T06:00');
        around('دمشق', '2024-12-07T20:00', '2024-12-08T10:00');
    });

    it('knows what was free before, what the SDF held, and what is occupied', () => {
        expect(fate('إدلب')).toEqual({ kind: 'before' });
        expect(fate('الرقة')).toMatchObject({ kind: 'joined', accord: false });
        expect(fate('القامشلي')).toMatchObject({ kind: 'joined', accord: true });
        const golan = hours.zones.indexOf(1);
        expect(golan).toBeGreaterThan(-1);
    });

    it('splits the country between the sides, and leaves one map at the end', () => {
        const shares = sharesOverTime(hours);
        for (const t of [-48, 0, 60, 200, 300, 400, 560, STORY_END]) {
            const { free, regime, sdf, apart } = shares(t);
            for (const share of [free, regime, sdf, apart]) expect(share).toBeGreaterThanOrEqual(-1e-9);
            expect(free + regime + sdf + apart).toBeCloseTo(1);
        }
        const [eve, after, end] = [shares(-1), shares(storyTime('2024-12-11T18:00')), shares(STORY_END)];
        expect(eve.regime).toBeGreaterThan(0.6);
        expect(after.regime).toBeLessThan(0.01);
        expect(after.sdf).toBeGreaterThan(0.2);
        expect([end.regime, end.sdf].map((share) => Math.round(share * 1000))).toEqual([0, 0]);
        expect(end.free).toBeGreaterThan(0.95);
    });

    it('counts the places freed since the battle began', () => {
        const freed = freedOverTime(hours, PLACES);
        expect(freed(0)).toBe(0);
        expect(freed(100)).toBeGreaterThan(freed(24));
        expect(freed(STORY_END)).toBeGreaterThan(100);
    });

    it('does not count what the SDF held before the battle as freed from the regime', () => {
        for (const name of ['الرقة', 'القامشلي', 'إدلب']) expect(freedOverTime(hours, [place(name)])(STORY_END), name).toBe(0);
        for (const name of ['حلب', 'دمشق', 'درعا']) expect(freedOverTime(hours, [place(name)])(STORY_END), name).toBe(1);
    });
});
