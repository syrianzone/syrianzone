import { describe, expect, it } from 'vitest';
import { eras, pieceById, pieces, piecesOf } from './collection';

const OPEN = /^(CC0|ملكية عامة|CC BY(-SA)? \d\.\d( FR| IGO)?)$/;

describe('the museum collection', () => {
    it('fills every era, and no piece is outside them', () => {
        for (const era of eras) expect(piecesOf(era.id).length, era.id).toBeGreaterThan(2);
        expect(eras.flatMap((era) => piecesOf(era.id))).toEqual(pieces);
    });

    it('lays each room out in full rows: twelve columns, and two on a phone', () => {
        for (const { id } of eras) {
            let columns = 0, half = 0;
            for (const piece of piecesOf(id)) {
                columns += piece.span;
                expect(columns, piece.id).toBeLessThanOrEqual(12);
                if (columns === 12) columns = 0;
                if (!piece.pair) expect(half, piece.id).toBe(0);
                else half = 1 - half;
            }
            expect(columns, id).toBe(0);
            expect(half, id).toBe(0);
        }
    });

    it('gives each piece one id of its own', () => {
        const ids = [...eras, ...pieces].map(({ id }) => id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(pieceById(pieces[0].id)).toBe(pieces[0]);
        expect(pieceById('nothing')).toBeNull();
        expect(pieceById(null)).toBeNull();
    });

    it('names a source, a photographer and an open licence for everything shown', () => {
        for (const { id, name, when, from, now, text, more, made, source, photo } of pieces) {
            for (const words of [name, when, from, now, text, more, made, source.name, photo.by]) expect(words, id).toBeTruthy();
            for (const { url } of [source, photo]) expect(url, id).toMatch(/^https:\/\//);
            expect(photo.license, id).toMatch(OPEN);
        }
        for (const { id, name, years, start, text, place } of eras) {
            for (const words of [name, years, start, text, place.name, place.by]) expect(words, id).toBeTruthy();
            expect(place.url, id).toMatch(/^https:\/\//);
            expect(place.license, id).toMatch(OPEN);
        }
    });

    it('has the outline of every vessel and lamp, and none for the rest', () => {
        for (const { id, form, outline, ratio } of pieces) {
            expect(ratio, id).toBeGreaterThan(0.2);
            if (form === 'vessel' || form === 'lamp') expect(outline?.length, id).toBeGreaterThan(20);
            else expect(outline, id).toBeUndefined();
        }
    });
});
