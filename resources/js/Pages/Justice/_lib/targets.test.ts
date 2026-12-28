import { describe, expect, it } from 'vitest';
import rawData from '../../../../data/justice.json';
import {
    buildJusticeSuggestionTargets,
    detaineeTargetId,
    hierarchyTargetId,
    isJusticeSectionKey,
    sectionForTab,
    sectionForTargetId,
    verdictTargetId,
} from './targets';

describe('justice suggestion targets', () => {
    it('builds 167 unique target IDs across verdicts, hierarchy, and detainees', () => {
        const targets = buildJusticeSuggestionTargets({
            verdicts: rawData.verdicts,
            hierarchy: rawData.hierarchy,
            individuals: rawData.individuals,
        });

        expect(rawData.verdicts).toHaveLength(22);
        expect(
            1 + rawData.hierarchy.groups.reduce((sum, group) => sum + group.members.length, 0),
        ).toBe(90);
        expect(rawData.individuals).toHaveLength(55);
        expect(targets).toHaveLength(167);

        const uniqueIds = new Set(targets.map((item) => item.id));
        expect(uniqueIds.size).toBe(167);

        for (const item of targets) {
            expect(item.id).toMatch(/^(verdict|hierarchy|detainee):/);
            expect(item.id.length).toBeLessThanOrEqual(128);
            expect(item.label.trim().length).toBeGreaterThan(0);
            expect(item.subtitle?.trim().length ?? 0).toBeGreaterThan(0);
        }
    });

    it('formats individual target IDs consistently', () => {
        expect(verdictTargetId('v-2025-01')).toBe('verdict:v-2025-01');
        expect(hierarchyTargetId('  بشار الأسد  ')).toBe('hierarchy:بشار الأسد');
        expect(detaineeTargetId('  عاطف نجيب  ')).toBe('detainee:عاطف نجيب');
    });

    it('maps page tabs to justice section keys', () => {
        expect(sectionForTab('deck')).toBe('hierarchy');
        expect(sectionForTab('verdicts')).toBe('verdict');
        expect(sectionForTab('detainees')).toBe('detainee');
    });

    it('maps target IDs to justice section keys', () => {
        expect(sectionForTargetId('verdict:abc')).toBe('verdict');
        expect(sectionForTargetId('hierarchy:بشار الأسد')).toBe('hierarchy');
        expect(sectionForTargetId('detainee:عاطف نجيب')).toBe('detainee');
        expect(sectionForTargetId('other:123')).toBe('general');
        expect(sectionForTargetId(null)).toBe('general');
        expect(sectionForTargetId(undefined)).toBe('general');
        expect(sectionForTargetId('')).toBe('general');
    });

    it('validates justice section keys for post-sign-in restoration', () => {
        expect(isJusticeSectionKey('verdict')).toBe(true);
        expect(isJusticeSectionKey('detainee')).toBe(true);
        expect(isJusticeSectionKey('hierarchy')).toBe(true);
        expect(isJusticeSectionKey('general')).toBe(true);
        expect(isJusticeSectionKey('unknown')).toBe(false);
        expect(isJusticeSectionKey(null)).toBe(false);
        expect(isJusticeSectionKey(undefined)).toBe(false);
    });
});
