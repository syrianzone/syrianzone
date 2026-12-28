import { describe, expect, it } from 'vitest';
import { STORY_START } from '@/Domain/liberation/clock';
import { CAMERA, CHAPTERS } from '@/Domain/liberation/story';
import { FILM_SECONDS, filmAt, secondAt } from './film';

describe('the film', () => {
    it('runs from the first moment to the last without going back', () => {
        const times = Array.from({ length: 400 }, (_, i) => filmAt((i / 399) * FILM_SECONDS).t);
        expect(times[0]).toBeCloseTo(STORY_START);
        expect(times[399]).toBeCloseTo(CAMERA[CAMERA.length - 1].t);
        expect(times.every((t, i) => i === 0 || t >= times[i - 1])).toBe(true);
    });

    it('finds the second of any moment', () => {
        for (const { t } of CHAPTERS) expect(filmAt(secondAt(t)).t).toBeCloseTo(t, 3);
    });

    it('passes through every stop of the camera without a jump', () => {
        let sec = 0;
        for (const stop of CAMERA) {
            sec += stop.sec;
            const { view } = filmAt(sec);
            expect(view.far).toBeCloseTo(stop.far, 3);
            expect(view.turn).toBeCloseTo(stop.turn, 3);
            expect(Math.abs(filmAt(sec + 0.01).view.x - filmAt(sec - 0.01).view.x)).toBeLessThan(3);
        }
    });

    it('cuts between still views when motion is reduced', () => {
        expect(filmAt(1, true).view).toEqual(filmAt(2, true).view);
    });
});
