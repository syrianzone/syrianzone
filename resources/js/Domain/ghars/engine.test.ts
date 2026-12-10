import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    DEFAULT_ANSWERS,
    decodeAnswersFromQuery,
    encodeAnswersToQuery,
    rankPlants,
    type AdvisorAnswers,
} from './engine';
import type { Plant, PlantAdvisorItem } from './ghars';

const SEED = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/ghars.json'), 'utf8')) as {
    plants: Plant[];
};
const PLANTS: PlantAdvisorItem[] = SEED.plants;

describe('Ghars home-planting engine', () => {
    it('ranks every plant in strictly non-increasing order from best to worst', () => {
        const ranked = rankPlants(PLANTS, DEFAULT_ANSWERS, 3);

        expect(ranked).toHaveLength(PLANTS.length);
        for (let i = 1; i < ranked.length; i++) {
            expect(ranked[i - 1].score).toBeGreaterThanOrEqual(ranked[i].score);
        }
    });

    it('recommends drought-hardy herbs on a sunny Damascus balcony with scarce water and demotes garden-only trees', () => {
        const answers: AdvisorAnswers = {
            governorateId: 'damascus',
            climateOverride: 'auto',
            space: 'balcony',
            sunlight: 'full',
            goals: ['herbs'],
            careLevel: 'beginner',
            waterAvailability: 'scarce',
            hasKidsOrPets: false,
        };
        const ranked = rankPlants(PLANTS, answers, 3);
        const topSlugs = ranked.slice(0, 5).map((r) => r.plant.slug);
        const mulberry = ranked.find((r) => r.plant.slug === 'black-mulberry');
        const spearmint = ranked.find((r) => r.plant.slug === 'spearmint');

        expect(topSlugs).toContain('syrian-oregano');
        expect(topSlugs).toContain('rosemary');
        expect(mulberry?.tier).toBe('not-recommended');
        expect(spearmint!.score).toBeLessThan(ranked[0].score);
    });

    it('leads with shade-tolerant indoor plants for a dim Aleppo room and rejects full-sun outdoor trees', () => {
        const answers: AdvisorAnswers = {
            governorateId: 'aleppo',
            climateOverride: 'auto',
            space: 'indoor',
            sunlight: 'shade',
            goals: ['indoor'],
            careLevel: 'beginner',
            waterAvailability: 'moderate',
            hasKidsOrPets: false,
        };
        const ranked = rankPlants(PLANTS, answers, 1);
        const topSlugs = ranked.slice(0, 4).map((r) => r.plant.slug);
        const olive = ranked.find((r) => r.plant.slug === 'olive');

        expect(topSlugs).toContain('pothos');
        expect(topSlugs).toContain('snake-plant');
        expect(olive?.tier).toBe('not-recommended');
    });

    it('penalises toxic plants like oleander and attaches a warning when kids or pets are present', () => {
        const base: AdvisorAnswers = {
            governorateId: 'damascus',
            climateOverride: 'auto',
            space: 'garden',
            sunlight: 'full',
            goals: ['flowers'],
            careLevel: 'beginner',
            waterAvailability: 'scarce',
            hasKidsOrPets: false,
        };
        const withoutKids = rankPlants(PLANTS, base, 3).find((r) => r.plant.slug === 'oleander')!;
        const withKids = rankPlants(PLANTS, { ...base, hasKidsOrPets: true }, 3).find((r) => r.plant.slug === 'oleander')!;

        expect(withKids.score).toBeLessThanOrEqual(42);
        expect(withKids.score).toBeLessThan(withoutKids.score - 20);
        expect(withKids.cons[0]).toContain('سمّية');
    });

    it('tells a partial-sun balcony that a full-sun plant needs more light, and a shade plant less', () => {
        const answers: AdvisorAnswers = { ...DEFAULT_ANSWERS, sunlight: 'partial' };
        const rose = rankPlants(PLANTS, answers, 3).find((r) => r.plant.slug === 'damask-rose')!;

        expect(rose.cons.join(' ')).toContain('يحتاج شمساً مباشرة أطول');
        expect(rose.cons.join(' ')).not.toContain('ألطف');

        const rosePlant = PLANTS.find((p) => p.slug === 'damask-rose')!;
        const shadePlant: PlantAdvisorItem = {
            ...rosePlant,
            slug: 'shade-only',
            care: { ...rosePlant.care, sunlight: ['shade'] },
        };
        const shady = rankPlants([shadePlant], answers, 3)[0];
        expect(shady.cons.join(' ')).toContain('يفضّل ظلاً');
    });

    it('round-trips advisor answers cleanly through URL query parameters', () => {
        const input: AdvisorAnswers = {
            governorateId: 'latakia',
            climateOverride: 'mountain',
            space: 'rooftop',
            sunlight: 'partial',
            goals: ['flowers', 'herbs'],
            careLevel: 'intermediate',
            waterAvailability: 'scarce',
            hasKidsOrPets: true,
        };

        const decoded = decodeAnswersFromQuery('?' + encodeAnswersToQuery(input));
        expect(decoded.hasPreset).toBe(true);
        expect(decoded.answers).toEqual(input);
    });
});
