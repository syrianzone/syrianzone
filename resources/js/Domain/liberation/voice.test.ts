import { readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import voice from '../../../data/liberation-voice.json';
import { BEATS, CHAPTERS } from './story';
import { CHAPTER_OF, TELLINGS } from './voice';

const FOLDER = 'public/assets/liberation/voice';
const BYTES_PER_SECOND = 48_000 / 8;

describe('the narrator of the liberation', () => {
    it('tells every chapter with the captions that are on the page', () => {
        expect(voice.chapters.map(({ id }) => id)).toEqual(CHAPTERS.map(({ id }) => id));
        expect(voice.chapters.flatMap(({ lines }) => lines.map(({ caption }) => caption))).toEqual(BEATS.map(({ text }) => text));
        expect(TELLINGS.every(Boolean)).toBe(true);
    });

    it('ships a recording for each chapter, as long as it says', () => {
        expect(readdirSync(FOLDER).sort()).toEqual(voice.chapters.map(({ id }) => `${id}.mp3`).sort());
        for (const { id, seconds } of voice.chapters) expect(Math.abs(statSync(`${FOLDER}/${id}.mp3`).size / BYTES_PER_SECOND - seconds), id).toBeLessThan(0.2);
    });

    it('begins each chapter with its first caption and tells the others in order', () => {
        TELLINGS.forEach((telling, chapter) => {
            if (!telling) return;
            expect(telling.first).toBe(CHAPTER_OF.indexOf(chapter));
            expect(telling.starts[0]).toBe(0);
            telling.starts.reduce((before, start) => {
                expect(start).toBeGreaterThan(before);
                return start;
            }, -1);
            expect(telling.seconds).toBeGreaterThan(telling.starts[telling.starts.length - 1]);
        });
    });
});
