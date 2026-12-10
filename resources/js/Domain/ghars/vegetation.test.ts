import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { vegetationConditionLevel, type VegetationData } from './ghars';

const VEGETATION = JSON.parse(
    readFileSync(resolve(process.cwd(), 'resources/data/ghars-vegetation.json'), 'utf8'),
) as VegetationData;

describe('Ghars vegetation condition levels', () => {
    it('every governorate level in the data follows the documented rule', () => {
        for (const [id, entry] of Object.entries(VEGETATION.currentCondition.governorates)) {
            expect(vegetationConditionLevel(entry), id).toBe(entry.level);
        }
    });

    it('lets decline win, skips missing indicators and defaults to normal', () => {
        expect(vegetationConditionLevel({ vhi: 0.7, asi: 60 })).toBe('severe-decline');
        expect(vegetationConditionLevel({ vhi: 0.7, asi: 12 })).toBe('notable-decline');
        expect(vegetationConditionLevel({ vhi: null, asi: 12 })).toBe('notable-decline');
        expect(vegetationConditionLevel({ vhi: 0.6, asi: null })).toBe('above-normal');
        expect(vegetationConditionLevel({ vhi: null, asi: null })).toBe('normal');
    });
});
