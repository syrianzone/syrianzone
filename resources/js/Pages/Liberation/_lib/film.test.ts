import { describe, expect, it } from 'vitest';
import { STORY_START } from '@/Domain/liberation/clock';
import { CAMERA, CHAPTERS } from '@/Domain/liberation/story';
import { TELLINGS } from '@/Domain/liberation/voice';
import { endOf, FILM_SECONDS, filmAt, filmWith, secondAt, startOf } from './film';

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

    it('goes with the narrator: each caption appears when its sentence begins, and the film never turns back', () => {
        for (const telling of TELLINGS) {
            if (!telling) continue;
            telling.starts.forEach((start, k) => expect(filmWith(telling, start).second).toBeCloseTo(startOf(telling.first + k), 5));
            expect(filmWith(telling, telling.seconds).second).toBeCloseTo(endOf(telling.first + telling.starts.length - 1), 5);
            const seconds = Array.from({ length: 200 }, (_, i) => filmWith(telling, (i / 199) * telling.seconds).second);
            expect(seconds.every((second, i) => i === 0 || second >= seconds[i - 1])).toBe(true);
        }
    });

    it('cuts between still views when motion is reduced', () => {
        expect(filmAt(1, true).view).toEqual(filmAt(2, true).view);
    });
});
