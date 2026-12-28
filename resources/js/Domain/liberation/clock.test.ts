import { describe, expect, it } from 'vitest';
import { hourOfDay, realTime, STORY_END, STORY_START, storyTime } from './clock';

describe('the story clock', () => {
    it('counts real hours from the first midnight during the twelve days', () => {
        expect(storyTime('2024-11-27T00:00')).toBe(0);
        expect(storyTime('2024-11-27T06:30')).toBeCloseTo(6.5);
        expect(storyTime('2024-12-08T06:00') - storyTime('2024-12-07T06:00')).toBeCloseTo(24);
    });

    it('runs faster before and after them, and never backwards', () => {
        expect(storyTime('2025-03-10T00:00') - storyTime('2024-12-12T00:00')).toBeLessThan(48);
        const days = ['2020-03-05', '2022-01-01', '2024-11-26', '2024-12-01', '2025-01-01', '2025-07-13', '2026-01-18', '2026-02-27', '2026-12-08'];
        const times = days.map((day) => storyTime(`${day}T00:00`));
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect([times[0], times[times.length - 1]]).toEqual([STORY_START, STORY_END]);
    });

    it('comes back to the same moment, in Syrian time', () => {
        for (const local of ['2021-06-01T00:00', '2024-12-08T06:18', '2026-01-18T14:00']) {
            expect(Math.abs(realTime(storyTime(local)).getTime() - Date.parse(`${local}:00+03:00`))).toBeLessThan(1000);
        }
        expect(hourOfDay(storyTime('2024-12-08T06:15'))).toBeCloseTo(6.25);
    });
});
