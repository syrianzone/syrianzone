import { describe, expect, it } from 'vitest';
import {
    FIBER_SEGMENTS,
    SILKLINK_CORRIDORS,
    SOURCES,
    GOVERNORATE_STATUS,
    INTERNATIONAL_ROUTES,
    OPERATORS,
    TIMELINE,
    STARLINK_POINTS,
    STARLINK_TIMELINE,
    TELECOM_KPIS,
} from './data';
import { computeZoneViewBox, isOnSilkLinkCorridor, PCODE_TO_ISO, projectPoint } from './projection';

describe('telecomMap projection & data integrity', () => {
    it('projects Damascus inside the 800x640 viewport', () => {
        const [x, y] = projectPoint(36.29, 33.51);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(800);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(640);
    });

    it('computes default and zoomed viewBox cleanly', () => {
        expect(computeZoneViewBox(null)).toEqual({ viewBox: '0 0 800 640', zoomFactor: 1 });
        const zoomed = computeZoneViewBox([35.55, 37.75, 35.25, 36.85]);
        expect(zoomed.zoomFactor).toBeGreaterThan(1.5);
    });

    it('matches SilkLink corridors by endpoints and across connected schematic legs', () => {
        const damHom = FIBER_SEGMENTS.find((s) => s.id === 'dam-hom')!;
        const homTar = FIBER_SEGMENTS.find((s) => s.id === 'hom-tar')!;
        const homAlp = FIBER_SEGMENTS.find((s) => s.id === 'hom-alp')!;
        const damDar = FIBER_SEGMENTS.find((s) => s.id === 'dam-dar')!;
        const homDez = FIBER_SEGMENTS.find((s) => s.id === 'hom-dez')!;
        const dezBuk = FIBER_SEGMENTS.find((s) => s.id === 'dez-buk')!;
        const alpMnb = FIBER_SEGMENTS.find((s) => s.id === 'alp-mnb')!;

        expect(isOnSilkLinkCorridor(damHom.path, SILKLINK_CORRIDORS)).toBe(true);
        expect(isOnSilkLinkCorridor(homTar.path, SILKLINK_CORRIDORS)).toBe(true);
        expect(isOnSilkLinkCorridor(homAlp.path, SILKLINK_CORRIDORS)).toBe(true);
        expect(isOnSilkLinkCorridor(damDar.path, SILKLINK_CORRIDORS)).toBe(true);
        expect(isOnSilkLinkCorridor(homDez.path, SILKLINK_CORRIDORS)).toBe(true);
        expect(isOnSilkLinkCorridor(dezBuk.path, SILKLINK_CORRIDORS)).toBe(true);
        expect(isOnSilkLinkCorridor(alpMnb.path, SILKLINK_CORRIDORS)).toBe(false);
    });

    it('maps all 14 SY01-SY14 admin-1 pcodes to GOVERNORATE_STATUS entries', () => {
        const mappedIsos = Object.values(PCODE_TO_ISO);
        expect(mappedIsos).toHaveLength(14);
        for (const iso of mappedIsos) {
            expect(GOVERNORATE_STATUS[iso]).toBeDefined();
        }
        expect(Object.keys(GOVERNORATE_STATUS)).toHaveLength(14);
    });

    it('ensures every source in SOURCES is valid and has a URL', () => {
        const ids = new Set<string>(SOURCES.map((s) => s.id));
        expect(ids.size).toBe(SOURCES.length);
        for (const s of SOURCES) {
            expect(s.url).toMatch(/^https?:\/\//);
        }

        const referenced = new Set<string>([
            ...TELECOM_KPIS.map((k) => k.sourceId),
            ...Object.values(GOVERNORATE_STATUS).flatMap((g) => g.sources),
            ...FIBER_SEGMENTS.flatMap((s) => s.sources),
            ...INTERNATIONAL_ROUTES.flatMap((r) => r.sources),
            ...OPERATORS.flatMap((o) => o.sources),
            ...TIMELINE.flatMap((t) => t.sources),
            ...STARLINK_POINTS.flatMap((p) => p.sources),
            ...STARLINK_TIMELINE.flatMap((t) => t.sources),
        ]);
        for (const ref of referenced) {
            expect(ids.has(ref)).toBe(true);
        }
    });
});
