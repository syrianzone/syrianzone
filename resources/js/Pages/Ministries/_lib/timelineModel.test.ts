import { describe, expect, it } from 'vitest';
import ministriesData from '../../../../data/government/ministries.json';
import type {
    GovernmentEra,
    MinistryRestructuring,
    MinistrySummary,
} from '@/Domain/ministries/types';
import {
    buildFlowGraph,
    cinematicPaceMultiplier,
    computeTrackViewportTargets,
    dateToFilmT,
    filmTToDateIso,
    filterTracks,
    formatTenureDurationAr,
    ministryAppointmentPhase,
    ministryTurnoverBucket,
    partitionMinistryHolders,
    resolveClockReadout,
    resolveTimelineEndDate,
    smoothConnectorPath,
    snapshotAtTime,
} from './timelineModel';

function loadFixture() {
    const raw = ministriesData as unknown as {
        eras: GovernmentEra[];
        restructurings: Array<Omit<MinistryRestructuring, 'from_ministries' | 'to_ministries'>>;
        ministries: Array<Record<string, unknown>>;
    };

    const bySlug = Object.fromEntries(raw.ministries.map((m) => [String(m.slug), m]));

    const ministries: MinistrySummary[] = raw.ministries.map((m) => {
        const holders = (m.holders as Array<Record<string, unknown>>).map((h) => ({
            name: String(h.name),
            title: String(h.title),
            era: String(h.era),
            start_date: (h.start_date as string | null) ?? null,
            end_date: (h.end_date as string | null) ?? null,
            is_current: Boolean(h.is_current),
            decree: (h.decree as string | null) ?? null,
            notes: (h.notes as string | null) ?? null,
            source_url: String(h.source_url ?? ''),
            source_label: String(h.source_label ?? ''),
            govtcvs_slug: (h.govtcvs_slug as string | null) ?? null,
            govtcvs_url: h.govtcvs_slug ? `/govtcvs/${String(h.govtcvs_slug)}` : null,
            portrait_url: null,
            bio_summary_ar: null,
            office_status: null,
            cv_completeness: null,
        }));

        return {
            slug: String(m.slug),
            kind: m.kind as MinistrySummary['kind'],
            name_ar: String(m.name_ar),
            name_en: String(m.name_en ?? ''),
            status: m.status as MinistrySummary['status'],
            sort_order: Number(m.sort_order ?? 999),
            official_entity_id: (m.official_entity_id as string | null) ?? null,
            entity_image: null,
            entity_description_ar: null,
            predecessors: ((m.predecessors as string[]) ?? []).map((slug) => ({
                slug,
                name_ar: String(bySlug[slug]?.name_ar ?? slug),
                status: (bySlug[slug]?.status as MinistrySummary['status']) ?? 'merged',
                kind: (bySlug[slug]?.kind as MinistrySummary['kind']) ?? 'ministry',
            })),
            successors: ((m.successors as string[]) ?? []).map((slug) => ({
                slug,
                name_ar: String(bySlug[slug]?.name_ar ?? slug),
                status: (bySlug[slug]?.status as MinistrySummary['status']) ?? 'current',
                kind: (bySlug[slug]?.kind as MinistrySummary['kind']) ?? 'ministry',
            })),
            lineage_summary_ar: (m.lineage_summary_ar as string | null) ?? null,
            jard_url: String(m.jard_url ?? ''),
            current_holder: holders.find((h) => h.is_current) ?? null,
            holders,
            deputies: [],
        };
    });

    const restructurings: MinistryRestructuring[] = raw.restructurings.map((r) => ({
        ...r,
        from_ministries: [],
        to_ministries: [],
    }));

    return { eras: raw.eras, ministries, restructurings };
}

describe('Ministries timelineModel', () => {
    const { eras, ministries, restructurings } = loadFixture();

    it('builds continuous chapters and monthly ticks from Liberation Day to today', () => {
        const graph = buildFlowGraph(eras, ministries, restructurings);
        expect(graph.minDate).toBe('2024-12-08');
        expect(graph.chapters.length).toBe(6);
        expect(graph.monthTicks.length).toBeGreaterThanOrEqual(24);
        expect(graph.chapters[graph.chapters.length - 1].t).toBe(1);

        for (let i = 1; i < graph.chapters.length; i++) {
            expect(graph.chapters[i].t).toBeGreaterThan(graph.chapters[i - 1].t);
        }
    });

    it('creates exact merge, split, and abolition connectors', () => {
        const graph = buildFlowGraph(eras, ministries, restructurings);
        const pairs = graph.connectors.map((c) => `${c.kind}:${c.fromSlug}->${c.toSlug}`);

        expect(pairs).toContain('merge:electricity->energy');
        expect(pairs).toContain('merge:oil-and-mineral-resources->energy');
        expect(pairs).toContain('merge:water-resources->energy');
        expect(pairs).toContain('merge:economy->economy-and-industry');
        expect(pairs).toContain('merge:internal-trade->economy-and-industry');
        expect(pairs).toContain('split:economy-and-industry->industry-and-internal-trade');
        expect(pairs).toContain('split:economy-and-industry->economy');
        expect(pairs).toContain('abolished:prime-minister->presidency');
    });

    it('computes accurate active cabinet snapshots across continuous time', () => {
        const graph = buildFlowGraph(eras, ministries, restructurings);

        // Jan 2025 (caretaker era): electricity, oil, water, prime-minister active; energy not yet created
        const jan2025 = snapshotAtTime(graph, dateToFilmT('2025-01-15', graph.maxDate));
        expect(jan2025.activeTracksBySlug.has('electricity')).toBe(true);
        expect(jan2025.activeTracksBySlug.has('oil-and-mineral-resources')).toBe(true);
        expect(jan2025.activeTracksBySlug.has('water-resources')).toBe(true);
        expect(jan2025.activeTracksBySlug.has('prime-minister')).toBe(true);
        expect(jan2025.activeTracksBySlug.has('energy')).toBe(false);

        // Apr 2025 (transitional cabinet): energy, economy-and-industry, emergency active
        const apr2025 = snapshotAtTime(graph, dateToFilmT('2025-04-15', graph.maxDate));
        expect(apr2025.activeTracksBySlug.has('energy')).toBe(true);
        expect(apr2025.activeTracksBySlug.get('energy')?.holder.name).toBe('محمد البشير');
        expect(apr2025.activeTracksBySlug.has('economy-and-industry')).toBe(true);
        expect(apr2025.activeTracksBySlug.has('emergency-and-disaster-management')).toBe(true);
        expect(apr2025.activeTracksBySlug.has('electricity')).toBe(false);
        expect(apr2025.activeTracksBySlug.has('prime-minister')).toBe(false);

        // Today (t=1): economy and industry-and-internal-trade active; economy-and-industry split
        const today = snapshotAtTime(graph, 1);
        expect(today.activeTracksBySlug.has('industry-and-internal-trade')).toBe(true);
        expect(today.activeTracksBySlug.has('economy')).toBe(true);
        expect(today.activeTracksBySlug.has('economy-and-industry')).toBe(false);
        expect(today.activeMinistriesCount).toBe(24);
    });

    it('maps dates and film time monotonically and round-trips key anchors', () => {
        const t1 = dateToFilmT('2024-12-08', '2026-12-20');
        const t2 = dateToFilmT('2025-03-29', '2026-12-20');
        const t3 = dateToFilmT('2026-12-20', '2026-12-20');

        expect(t1).toBe(0);
        expect(t3).toBe(1);
        expect(t2).toBeGreaterThan(t1);
        expect(t2).toBeLessThan(t3);
        expect(filmTToDateIso(t2, '2026-12-20')).toBe('2025-03-29');
    });

    it('generates smooth cubic Bézier curves and filters structural tracks cleanly', () => {
        const d = smoothConnectorPath(600, 100, 520, 220);
        expect(d).toMatch(/^M 600\.0 100\.0 C /);

        const graph = buildFlowGraph(eras, ministries, restructurings);
        const structural = filterTracks(graph.tracks, 'structural');
        expect(structural.length).toBe(11);
        expect(structural[0].ministry.slug).toBe('presidency');
        expect(structural[1].ministry.slug).toBe('prime-minister');
        expect(structural.map((t) => t.ministry.slug)).toContain('energy');

        const reshuffled = filterTracks(graph.tracks, 'reshuffled');
        expect(reshuffled.length).toBeGreaterThan(0);
        expect(reshuffled.every((t) => t.changeCount >= 1)).toBe(true);

        const economySector = filterTracks(graph.tracks, 'economy_finance');
        expect(economySector.length).toBeGreaterThan(0);
        expect(economySector.every((t) => t.sector === 'economy_finance')).toBe(true);
        expect(economySector.map((t) => t.ministry.slug)).toContain('energy');
        expect(economySector.map((t) => t.ministry.slug)).toContain('economy-and-industry');

        const sovereignBodies = filterTracks(graph.tracks, 'sovereign_bodies');
        expect(sovereignBodies.length).toBeGreaterThan(0);
        expect(sovereignBodies.every((t) => t.ministry.kind === 'sovereign')).toBe(true);
    });

    it('formats Arabic tenure durations with Western digits and advances with reference date', () => {
        expect(formatTenureDurationAr('2025-03-29', '2026-12-29')).toBe('سنة و9 أشهر');
        expect(formatTenureDurationAr('2024-12-10', '2025-03-29')).toBe('3 أشهر');
        expect(formatTenureDurationAr('2025-03-29', null, '2027-06-29')).toBe('سنتان و3 أشهر');

        const futureEnd = resolveTimelineEndDate(ministries, restructurings, '2027-05-01');
        expect(futureEnd).toBe('2027-05-01');
        const graph = buildFlowGraph(eras, ministries, restructurings, '2027-05-01');
        expect(graph.maxDate).toBe('2027-05-01');
        expect(graph.chapters[graph.chapters.length - 1].date).toBe('2027-05-01');
    });

    it('separates predecessor-office holders from a ministry own succession and turnover count', () => {
        const energy = ministries.find((m) => m.slug === 'energy')!;
        const energyPart = partitionMinistryHolders(energy);
        expect(energyPart.ownHolders.map((h) => h.name)).toEqual(['محمد البشير']);
        expect(energyPart.predecessorHolders.get('electricity')?.[0]?.name).toBe('عمر شقروق');
        expect(energyPart.predecessorHolders.get('oil-and-mineral-resources')?.[0]?.name).toBe('غياث دياب');
        expect(energyPart.predecessorHolders.get('water-resources')?.[0]?.name).toBe('أسامة أبو زيد');
        expect(ministryTurnoverBucket(energy).key).toBe('one');

        const industry = ministries.find((m) => m.slug === 'industry-and-internal-trade')!;
        expect(partitionMinistryHolders(industry).ownHolders).toHaveLength(1);
        expect(ministryTurnoverBucket(industry).key).toBe('one');

        const economy = ministries.find((m) => m.slug === 'economy')!;
        expect(partitionMinistryHolders(economy).ownHolders).toHaveLength(2);
        expect(partitionMinistryHolders(economy).predecessorHolders.get('economy-and-industry')?.[0]?.name).toBe(
            'نضال الشعار',
        );
        expect(ministryTurnoverBucket(economy).key).toBe('two');

        const interior = ministries.find((m) => m.slug === 'interior')!;
        expect(ministryTurnoverBucket(interior).key).toBe('three_plus');
    });

    it('preserves undated live current holders at t=1 and does not misclassify them as caretaker era', () => {
        const foreign = ministries.find((m) => m.slug === 'foreign-affairs')!;
        const undatedHolder = {
            ...foreign.current_holder!,
            name: 'وزير حالي بدون تاريخ',
            start_date: null,
            end_date: null,
            is_current: true,
            era: '',
        };
        const mutated: MinistrySummary = {
            ...foreign,
            current_holder: undatedHolder,
            holders: [undatedHolder, ...foreign.holders.map((h) => ({ ...h, is_current: false }))],
        };

        expect(ministryAppointmentPhase(mutated).key).toBe('unknown');
        expect(
            ministryAppointmentPhase({
                ...mutated,
                current_holder: { ...undatedHolder, era: 'current_2026' },
            }).key,
        ).toBe('current_2026');

        const graph = buildFlowGraph(
            eras,
            ministries.map((m) => (m.slug === 'foreign-affairs' ? mutated : m)),
            restructurings,
            '2026-12-29',
        );
        const present = snapshotAtTime(graph, 1);
        expect(present.activeTracksBySlug.get('foreign-affairs')?.holder.name).toBe(
            'وزير حالي بدون تاريخ',
        );
    });

    it('releases an earlier event clock at t=1 when maxDate advances past that event', () => {
        const foreign = ministries.find((m) => m.slug === 'foreign-affairs')!;
        const lateAppointed = {
            ...foreign,
            current_holder: { ...foreign.current_holder!, start_date: '2026-12-20', is_current: true },
            holders: [
                { ...foreign.current_holder!, start_date: '2026-12-20', is_current: true },
                ...foreign.holders.slice(1),
            ],
        };
        const updated = ministries.map((m) => (m.slug === 'foreign-affairs' ? lateAppointed : m));

        const graphLater = buildFlowGraph(eras, updated, restructurings, '2026-12-29');
        const atPresent = snapshotAtTime(graphLater, 1);
        expect(atPresent.dateIso).toBe('2026-12-29');
        expect(atPresent.clock.dateIso).toBe('2026-12-29');
        expect(atPresent.clock.isEventDay).toBe(false);

        const graphSameDay = buildFlowGraph(eras, updated, restructurings, '2026-12-20');
        const atEventDay = snapshotAtTime(graphSameDay, 1);
        expect(atEventDay.clock.dateIso).toBe('2026-12-20');
        expect(atEventDay.clock.isEventDay).toBe(true);
    });

    it('shows exact day only on event beats and month+year only on quiet days', () => {
        const graph = buildFlowGraph(eras, ministries, restructurings);

        // Exact event date (29 March 2025) -> displays exact day
        const mergeT = dateToFilmT('2025-03-29', graph.maxDate);
        const onMerge = resolveClockReadout(mergeT, graph.events, graph.maxDate);
        expect(onMerge.isEventDay).toBe(true);
        expect(onMerge.displayText).toBe('29 آذار 2025');

        // Quiet month (September 2025) -> displays month + year only (no day number)
        const quietT = dateToFilmT('2025-09-14', graph.maxDate);
        const onQuiet = resolveClockReadout(quietT, graph.events, graph.maxDate);
        expect(onQuiet.isEventDay).toBe(false);
        expect(onQuiet.displayText).toBe('أيلول 2025');
    });

    it('eases tempo smoothly around major events without freezing and cruises on quiet stretches', () => {
        const graph = buildFlowGraph(eras, ministries, restructurings);
        const mergeT = dateToFilmT('2025-03-29', graph.maxDate);
        const quietT = dateToFilmT('2025-09-14', graph.maxDate);

        const mergePace = cinematicPaceMultiplier(mergeT, graph.events);
        expect(mergePace).toBeGreaterThanOrEqual(0.45);
        expect(mergePace).toBeLessThan(0.6);
        expect(cinematicPaceMultiplier(quietT, graph.events)).toBeGreaterThan(1.1);
    });

    it('dynamically hides off-screen expired tracks and unborn future tracks to eliminate blank gaps', () => {
        const graph = buildFlowGraph(eras, ministries, restructurings);
        const structural = filterTracks(graph.tracks, 'structural');
        const worldXForT = (t: number) => 220 + 2160 * (1 - t);

        // At today (t = 1), early March 2025 merged ministries (electricity, oil, water, prime-minister) are off-screen
        const progress = 1;
        const headX = worldXForT(progress);
        const cameraX = Math.max(worldXForT(1) - 260, Math.min(worldXForT(0) - 980 + 140, headX - 980 * 0.46));
        const layout = computeTrackViewportTargets(
            structural,
            graph.connectors,
            progress,
            (t) => worldXForT(t) - cameraX,
            980,
            430,
            38,
            16,
            38,
            true,
        );
        const targets = layout.targets;

        expect(targets.get('electricity')?.visible).toBe(false);
        expect(targets.get('prime-minister')?.visible).toBe(false);
        expect(targets.get('energy')?.visible).toBe(true);
        expect(targets.get('economy')?.visible).toBe(true);
        expect(targets.get('industry-and-internal-trade')?.visible).toBe(true);
        expect(targets.get('emergency-and-disaster-management')?.visible).toBe(true);

        // Verify tight pitch in all-ministries mode (never stretched to 80px+ gaps)
        const allTracks = filterTracks(graph.tracks, 'all');
        const allLayout = computeTrackViewportTargets(
            allTracks,
            graph.connectors,
            dateToFilmT('2025-01-15', graph.maxDate),
            (t) => worldXForT(t) - (worldXForT(0) - 980 + 140),
            980,
            480,
            38,
            16,
            29,
            false,
        );
        const visibleYs = [...allLayout.targets.values()]
            .filter((v) => v.visible)
            .map((v) => v.targetY)
            .sort((a, b) => a - b);
        expect(visibleYs.length).toBeGreaterThanOrEqual(15);
        expect(visibleYs[1] - visibleYs[0]).toBeCloseTo(29, 1);
    });
});
