import {
    type GovernmentEra,
    type MinistryHolder,
    type MinistryRestructuring,
    type MinistrySummary,
} from '@/Domain/ministries/types';
import { formatGovtDate } from '@/Domain/govtcvs/constants';
import { SYRIAN_MONTHS_AR, syrianTodayIso } from '@/Lib/syrian-date';

export const LIBERATION_DATE = '2024-12-08';

export type FlowFilter =
    | 'all'
    | 'structural'
    | 'reshuffled'
    | MinistrySectorId;

export interface FlowFilterOption {
    id: FlowFilter;
    label: string;
}

export interface FlowFilterGroup {
    id: 'overview' | 'sector';
    label: string;
    options: readonly FlowFilterOption[];
}

export type MinistrySectorId =
    | 'sovereign_security'
    | 'economy_finance'
    | 'infrastructure_services'
    | 'education_health_society'
    | 'sovereign_bodies';

export const MINISTRY_SECTOR_LABELS: Record<MinistrySectorId, string> = {
    sovereign_security: 'سيادية وأمنية وعدلية',
    economy_finance: 'اقتصادية ومالية وطاقة',
    infrastructure_services: 'خدمات وإعمار وبنية تحتية',
    education_health_society: 'تعليم وصحة ومجتمع وثقافة',
    sovereign_bodies: 'الرئاسة والهيئات السيادية',
};

export const FLOW_FILTER_GROUPS: readonly FlowFilterGroup[] = [
    {
        id: 'overview',
        label: 'عرض المسار',
        options: [
            { id: 'all', label: 'كل الوزارات والهيئات' },
            { id: 'structural', label: 'التحوّلات والدمج والفصل' },
            { id: 'reshuffled', label: 'شهدت تبدّل وزراء' },
        ],
    },
    {
        id: 'sector',
        label: 'حسب القطاع',
        options: [
            { id: 'sovereign_security', label: MINISTRY_SECTOR_LABELS.sovereign_security },
            { id: 'economy_finance', label: MINISTRY_SECTOR_LABELS.economy_finance },
            { id: 'infrastructure_services', label: MINISTRY_SECTOR_LABELS.infrastructure_services },
            { id: 'education_health_society', label: MINISTRY_SECTOR_LABELS.education_health_society },
            { id: 'sovereign_bodies', label: MINISTRY_SECTOR_LABELS.sovereign_bodies },
        ],
    },
];

const SECTOR_BY_SLUG: Record<string, MinistrySectorId> = {
    'foreign-affairs': 'sovereign_security',
    defense: 'sovereign_security',
    interior: 'sovereign_security',
    justice: 'sovereign_security',
    'prime-minister': 'sovereign_security',
    energy: 'economy_finance',
    electricity: 'economy_finance',
    'oil-and-mineral-resources': 'economy_finance',
    'water-resources': 'economy_finance',
    finance: 'economy_finance',
    economy: 'economy_finance',
    'economy-and-industry': 'economy_finance',
    'industry-and-internal-trade': 'economy_finance',
    'internal-trade': 'economy_finance',
    agriculture: 'economy_finance',
    tourism: 'economy_finance',
    'emergency-and-disaster-management': 'infrastructure_services',
    'local-administration': 'infrastructure_services',
    communications: 'infrastructure_services',
    'public-works-and-housing': 'infrastructure_services',
    transport: 'infrastructure_services',
    'administrative-development': 'infrastructure_services',
    awqaf: 'education_health_society',
    health: 'education_health_society',
    'higher-education': 'education_health_society',
    education: 'education_health_society',
    information: 'education_health_society',
    'social-affairs': 'education_health_society',
    culture: 'education_health_society',
    'sports-and-youth': 'education_health_society',
};

export function sectorOfMinistry(ministry: Pick<MinistrySummary, 'slug' | 'kind'>): MinistrySectorId {
    if (ministry.kind === 'sovereign') return 'sovereign_bodies';
    return SECTOR_BY_SLUG[ministry.slug] ?? 'infrastructure_services';
}

export interface TimelineChapter {
    id: string;
    date: string;
    /** Normalized position in [0, 1] along the film timeline. */
    t: number;
    name_ar: string;
    headline_ar: string;
    summary_ar: string;
    decree?: string | null;
    kind: 'liberation' | 'era' | 'merge' | 'split' | 'reshuffle' | 'now';
    highlight_slugs: string[];
}

export interface TimelineEventMoment {
    id: string;
    date: string;
    t: number;
    headline_ar: string;
    summary_ar?: string | null;
    decree?: string | null;
    badge_ar?: string | null;
    /** Ministries directly affected on this beat (spotlighted calmly while cruising through). */
    involvedSlugs: string[];
    /** True when merge/split cables draw out across [t .. t + CONNECTOR_CURVE_SPAN]. */
    hasConnectors?: boolean;
    /** Major structural/reshuffle beats earn a smooth tempo ease and compass waypoint. */
    isMajor: boolean;
}

export interface ClockReadout {
    /** Exact day+month+year ONLY on an event beat; otherwise month+year only. */
    displayText: string;
    dateIso: string;
    isEventDay: boolean;
    activeEvent: TimelineEventMoment | null;
    /** 0..1 progress across the active event's showcase window (0 when no event active). */
    eventProgress: number;
}

export interface MonthTick {
    iso: string;
    label_ar: string;
    year: number;
    isYearStart: boolean;
    t: number;
}

export interface TrackSegment {
    id: string;
    holder: MinistryHolder;
    startDate: string;
    endDate: string;
    startT: number;
    endT: number;
    isCurrent: boolean;
    eraId: string;
}

export type TrackTone =
    | 'steady'
    | 'merge'
    | 'split'
    | 'new'
    | 'reshuffle'
    | 'abolished'
    | 'sovereign';

export interface MinistryTrack {
    ministry: MinistrySummary;
    sector: MinistrySectorId;
    clusterId: string;
    tone: TrackTone;
    segments: TrackSegment[];
    changeCount: number;
    hasStructuralChange: boolean;
    rowIndex: number;
}

export interface FlowConnector {
    id: string;
    kind: 'merge' | 'split' | 'abolished';
    date: string;
    /** Normalized timeline moment when the connector finishes its curve. */
    t: number;
    fromSlug: string;
    toSlug: string;
    title_ar: string;
    decree?: string | null;
}

export interface FlowGraph {
    minDate: string;
    maxDate: string;
    chapters: TimelineChapter[];
    events: TimelineEventMoment[];
    monthTicks: MonthTick[];
    tracks: MinistryTrack[];
    connectors: FlowConnector[];
}

export interface CabinetSnapshotAtTime {
    t: number;
    dateIso: string;
    clock: ClockReadout;
    chapter: TimelineChapter;
    activeMinistriesCount: number;
    activeSovereignCount: number;
    activeTracksBySlug: Map<string, { track: MinistryTrack; holder: MinistryHolder }>;
}

export interface TrackViewportTarget {
    visible: boolean;
    targetY: number;
    targetOpacity: number;
}

/** Parse YYYY-MM-DD as UTC midnight timestamp (ms). */
export function parseIsoDate(iso: string): number {
    const [y, m = 1, d = 1] = iso.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}

/** Format a UTC timestamp back to YYYY-MM-DD. */
export function timestampToIso(ms: number): string {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/** Format YYYY-MM-DD as Month + Year only (Levantine Arabic month names, Western digits). */
export function formatMonthYearAr(iso: string): string {
    const [y, m] = iso.slice(0, 7).split('-').map(Number);
    if (!y || !m) return iso;
    return `${SYRIAN_MONTHS_AR[m - 1] ?? ''} ${y}`.trim();
}

/** Resolve the timeline end date across ministries, restructurings, and today's Syrian calendar date. */
export function resolveTimelineEndDate(
    ministries: readonly MinistrySummary[],
    restructurings: readonly MinistryRestructuring[],
    referenceIso: string = syrianTodayIso(),
): string {
    let maxIso = referenceIso > '2026-12-20' ? referenceIso : '2026-12-20';
    for (const r of restructurings) {
        if (r.date && r.date > maxIso) maxIso = r.date;
    }
    for (const m of ministries) {
        for (const h of m.holders) {
            if (h.start_date && h.start_date > maxIso) maxIso = h.start_date;
            if (h.end_date && h.end_date > maxIso) maxIso = h.end_date;
        }
    }
    return maxIso;
}

/**
 * Piecewise-smooth mapping between calendar date and film time t ∈ [0, 1].
 * Gives the dense post-liberation transition (Dec 2024 – Apr 2025) and the
 * Oct–Dec 2026 split period natural breathing room without feeling rushed.
 */
const TIME_ANCHORS: Array<{ date: string; t: number }> = [
    { date: '2024-12-08', t: 0.0 },
    { date: '2025-01-29', t: 0.16 },
    { date: '2025-03-13', t: 0.28 },
    { date: '2025-03-29', t: 0.38 },
    { date: '2025-06-01', t: 0.47 },
    { date: '2026-05-09', t: 0.65 },
    { date: '2026-07-19', t: 0.73 },
    { date: '2026-10-19', t: 0.85 },
    { date: '2026-11-18', t: 0.93 },
];

export function dateToFilmT(dateIso: string, maxDate: string): number {
    const ms = parseIsoDate(dateIso);
    const anchors = [...TIME_ANCHORS, { date: maxDate, t: 1.0 }];
    const firstMs = parseIsoDate(anchors[0].date);
    if (ms <= firstMs) return 0;
    const lastMs = parseIsoDate(anchors[anchors.length - 1].date);
    if (ms >= lastMs) return 1;

    for (let i = 0; i < anchors.length - 1; i++) {
        const aMs = parseIsoDate(anchors[i].date);
        const bMs = parseIsoDate(anchors[i + 1].date);
        if (ms >= aMs && ms <= bMs) {
            const frac = bMs === aMs ? 0 : (ms - aMs) / (bMs - aMs);
            return anchors[i].t + frac * (anchors[i + 1].t - anchors[i].t);
        }
    }
    return 1;
}

export function filmTToDateIso(t: number, maxDate: string): string {
    const clamped = Math.min(1, Math.max(0, t));
    const anchors = [...TIME_ANCHORS, { date: maxDate, t: 1.0 }];
    for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i];
        const b = anchors[i + 1];
        if (clamped >= a.t && clamped <= b.t) {
            const frac = b.t === a.t ? 0 : (clamped - a.t) / (b.t - a.t);
            const aMs = parseIsoDate(a.date);
            const bMs = parseIsoDate(b.date);
            return timestampToIso(Math.round(aMs + frac * (bMs - aMs)));
        }
    }
    return maxDate;
}

/** Generate clean monthly calendar ticks between Liberation Day and maxDate. */
export function buildMonthTicks(minDate: string, maxDate: string): MonthTick[] {
    const ticks: MonthTick[] = [];
    const [startY, startM] = minDate.slice(0, 7).split('-').map(Number);
    const [endY, endM] = maxDate.slice(0, 7).split('-').map(Number);

    let y = startY;
    let m = startM;
    while (y < endY || (y === endY && m <= endM)) {
        const iso = `${y}-${String(m).padStart(2, '0')}-01`;
        const clampedIso = iso < minDate ? minDate : iso;
        const monthLabel = SYRIAN_MONTHS_AR[m - 1] ?? '';
        const isYearStart = m === 1 || (y === startY && m === startM);
        ticks.push({
            iso: clampedIso,
            label_ar: isYearStart ? `${monthLabel} ${y}` : monthLabel,
            year: y,
            isYearStart,
            t: dateToFilmT(clampedIso, maxDate),
        });
        m++;
        if (m > 12) {
            m = 1;
            y++;
        }
    }
    return ticks;
}

/**
 * Curated + data-derived real historical event beats along the timeline.
 * Only these real event dates show the exact day number in the header clock and
 * trigger cinematic deceleration when playing.
 */
export function buildEventMoments(
    ministries: readonly MinistrySummary[],
    maxDate: string,
): TimelineEventMoment[] {
    const slugsChangingOn = (date: string): string[] =>
        ministries
            .filter((m) => m.holders.some((h) => h.start_date === date || h.end_date === date))
            .map((m) => m.slug);

    const base: Array<Omit<TimelineEventMoment, 't'>> = [
        {
            id: 'ev-liberation',
            date: '2024-12-08',
            headline_ar: 'يوم التحرير وسقوط النظام السابق',
            summary_ar: 'بداية المرحلة الانتقالية وإعادة بناء مؤسسات الدولة السورية.',
            badge_ar: 'التحرير',
            involvedSlugs: [],
            isMajor: true,
        },
        {
            id: 'ev-caretaker',
            date: '2024-12-10',
            headline_ar: 'تشكيل حكومة تسيير الأعمال',
            summary_ar: 'تكليف محمد البشير بتسيير أعمال الوزارات القائمة في دمشق.',
            badge_ar: 'تسيير الأعمال',
            involvedSlugs: ['prime-minister'],
            isMajor: true,
        },
        {
            id: 'ev-presidency',
            date: '2025-01-29',
            headline_ar: 'تولي أحمد الشرع رئاسة الجمهورية',
            summary_ar: 'إعلان رئاسة الجمهورية العربية السورية في المرحلة الانتقالية.',
            badge_ar: 'رئاسة الجمهورية',
            involvedSlugs: ['presidency'],
            isMajor: true,
        },
        {
            id: 'ev-presidential-system',
            date: '2025-03-13',
            headline_ar: 'إلغاء رئاسة الوزراء والتحول للنظام الرئاسي',
            summary_ar: 'انتقال القيادة التنفيذية المباشرة إلى رئاسة الجمهورية العربية السورية.',
            badge_ar: 'تحوّل رئاسي',
            involvedSlugs: ['prime-minister', 'presidency'],
            hasConnectors: true,
            isMajor: true,
        },
        {
            id: 'ev-transitional-merge',
            date: '2025-03-29',
            headline_ar: 'الحكومة الانتقالية ودمج الطاقة والاقتصاد',
            summary_ar:
                'دمج الكهرباء والنفط والمياه في «وزارة الطاقة»، والاقتصاد والتجارة الداخلية في «الاقتصاد والصناعة»، واستحداث «الطوارئ وإدارة الكوارث».',
            badge_ar: 'دمج وزاري',
            involvedSlugs: [
                'electricity',
                'oil-and-mineral-resources',
                'water-resources',
                'energy',
                'economy',
                'internal-trade',
                'economy-and-industry',
                'emergency-and-disaster-management',
            ],
            hasConnectors: true,
            isMajor: true,
        },
        {
            id: 'ev-may-reshuffle',
            date: '2026-05-09',
            headline_ar: 'التعديل الحكومي والهيئات السيادية',
            summary_ar:
                'تعيينات جديدة في الزراعة والإعلام والأمانة العامة للرئاسة (المرسوم 98) ومصرف سورية المركزي (المرسوم 99).',
            decree: 'المرسومان 98 و99 لعام 2026',
            badge_ar: 'تعديل وزاري',
            involvedSlugs: slugsChangingOn('2026-05-09'),
            isMajor: true,
        },
        {
            id: 'ev-intel-change',
            date: '2026-07-19',
            headline_ar: 'تعيين رئيس جديد لجهاز الاستخبارات العامة',
            summary_ar: 'تعيين عبد القادر الطحان رئيساً لجهاز الاستخبارات العامة خلفاً لحسين السلامة.',
            badge_ar: 'تعيين سيادي',
            involvedSlugs: ['general-intelligence'],
            isMajor: false,
        },
        {
            id: 'ev-industry-split',
            date: '2026-10-19',
            headline_ar: 'فصل وزارة الصناعة والتجارة الداخلية',
            summary_ar: 'فصل قطاع الصناعة والتجارة الداخلية وحماية المستهلك بقيادة باسل عبد العزيز عبد الحنان.',
            decree: 'المرسوم 189 لعام 2026',
            badge_ar: 'فصل وزارة',
            involvedSlugs: ['economy-and-industry', 'industry-and-internal-trade'],
            hasConnectors: true,
            isMajor: true,
        },
        {
            id: 'ev-economy-split',
            date: '2026-11-18',
            headline_ar: 'إعادة فصل وزارة الاقتصاد والتجارة الخارجية',
            summary_ar: 'استكمال الفصل وتسمية رواد رمضان وزيراً للاقتصاد والتجارة الخارجية.',
            decree: 'المرسوم 203 لعام 2026',
            badge_ar: 'فصل وزارة',
            involvedSlugs: ['economy-and-industry', 'economy'],
            hasConnectors: true,
            isMajor: true,
        },
    ];

    // Automatically include any live cabinet updates recorded after Nov 18, 2026 (e.g. Nada Aswad)
    const knownDates = new Set(base.map((b) => b.date));
    const lateMap = new Map<string, MinistrySummary[]>();
    for (const m of ministries) {
        const sd = m.current_holder?.start_date;
        if (sd && sd > '2026-11-18' && !knownDates.has(sd) && m.status === 'current') {
            const list = lateMap.get(sd) ?? [];
            list.push(m);
            lateMap.set(sd, list);
        }
    }
    for (const [date, list] of [...lateMap.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        base.push({
            id: `ev-live-${date}`,
            date,
            headline_ar: `تعديل وزاري في ${list.map((m) => m.name_ar).join(' و')}`,
            summary_ar: list
                .map((m) => `${m.current_holder?.name ?? ''} — ${m.name_ar}`)
                .join(' · '),
            badge_ar: 'تعديل وزاري',
            involvedSlugs: list.map((m) => m.slug),
            isMajor: true,
        });
    }

    return base
        .map((ev) => ({
            ...ev,
            t: dateToFilmT(ev.date, maxDate),
        }))
        .sort((a, b) => a.t - b.t);
}

function eventShowcaseBounds(ev: TimelineEventMoment): { start: number; end: number } {
    const leadIn = ev.isMajor ? 0.008 : 0.006;
    const tailOut = ev.hasConnectors ? CONNECTOR_CURVE_SPAN + 0.014 : ev.isMajor ? 0.026 : 0.016;
    return {
        start: Math.max(0, ev.t - leadIn),
        end: Math.min(1, ev.t + tailOut),
    };
}

/**
 * Resolve the smart header clock readout for film progress t:
 * - Shows exact Day + Month + Year ONLY while showcasing an event beat (covering the full
 *   merge/split cable draw when applicable).
 * - Shows calm Month + Year only on non-event days (while time still advances day-by-day).
 */
export function resolveClockReadout(
    t: number,
    events: readonly TimelineEventMoment[],
    maxDate: string,
): ClockReadout {
    const dateIso = filmTToDateIso(t, maxDate);

    // Find the best matching active event whose showcase window covers t
    let best: { ev: TimelineEventMoment; progress: number; dist: number } | null = null;
    for (const ev of events) {
        const { start, end } = eventShowcaseBounds(ev);
        if (t >= start && t <= end) {
            const dist = Math.abs(t - ev.t);
            const span = Math.max(0.001, end - start);
            const evProg = Math.min(1, Math.max(0, (t - start) / span));
            if (!best || dist < best.dist) {
                best = { ev, progress: evProg, dist };
            }
        }
    }

    // At the present endpoint (t ≈ 1), release any earlier event's trailing showcase window
    // so the clock stays aligned with `maxDate` unless an event actually occurs on `maxDate`.
    if (best && t >= 0.999 && best.ev.date !== maxDate) {
        best = null;
    }

    if (best) {
        return {
            displayText: formatGovtDate(best.ev.date),
            dateIso: best.ev.date,
            isEventDay: true,
            activeEvent: best.ev,
            eventProgress: best.progress,
        };
    }

    return {
        displayText: formatMonthYearAr(dateIso),
        dateIso,
        isEventDay: false,
        activeEvent: null,
        eventProgress: 0,
    };
}

/**
 * Smooth, continuous tempo curve (NEVER freezes to 0!):
 * - Cruises calmly at 1.15× across quiet months.
 * - Eases smoothly down to a clearly-moving 0.48× across an event's active window
 *   (including the merge/split cable animation) so transitions feel intentional and fluid,
 *   never like a freeze or stutter.
 */
export function cinematicPaceMultiplier(
    t: number,
    events: readonly TimelineEventMoment[],
): number {
    const cruise = 1.15;
    let multiplier = cruise;

    for (const ev of events) {
        const floor = ev.isMajor ? 0.48 : 0.72;
        const leadIn = ev.isMajor ? 0.024 : 0.014;
        const tailOut = ev.hasConnectors ? CONNECTOR_CURVE_SPAN + 0.022 : ev.isMajor ? 0.032 : 0.018;

        if (t >= ev.t - leadIn && t <= ev.t + tailOut) {
            // Smooth plateau across the active action with soft cosine ramps on entry and exit
            let ease: number;
            if (t < ev.t) {
                const norm = (ev.t - t) / leadIn; // 1 -> 0
                ease = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, norm)));
            } else {
                const norm = (t - ev.t) / tailOut; // 0 -> 1
                ease = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, norm)));
            }
            const local = floor + (cruise - floor) * ease;
            if (local < multiplier) multiplier = local;
        }
    }

    return multiplier;
}

/** Curated chapters along the timeline scrubber. */
export function buildChapters(
    ministries: readonly MinistrySummary[],
    maxDate: string,
): TimelineChapter[] {
    const lateChanges = ministries.filter(
        (m) =>
            m.current_holder?.start_date &&
            m.current_holder.start_date > '2026-11-18' &&
            m.status === 'current',
    );

    const chapters: Array<Omit<TimelineChapter, 't'>> = [
        {
            id: 'liberation',
            date: '2024-12-10',
            name_ar: 'التحرير وتسيير الأعمال',
            headline_ar: 'التحرير وتشكيل حكومة تسيير الأعمال',
            summary_ar:
                'بعد التحرير في 8 كانون الأول 2024، تشكّلت حكومة تسيير الأعمال برئاسة محمد البشير لإدارة الوزارات القائمة.',
            kind: 'liberation',
            highlight_slugs: ['prime-minister', 'electricity', 'oil-and-mineral-resources', 'water-resources', 'economy', 'internal-trade'],
        },
        {
            id: 'presidential',
            date: '2025-03-13',
            name_ar: 'النظام الرئاسي',
            headline_ar: 'التحوّل إلى النظام الرئاسي المباشر',
            summary_ar:
                'تولي أحمد الشرع رئاسة الجمهورية في كانون الثاني وإلغاء منصب رئيس مجلس الوزراء في 13 آذار 2025.',
            kind: 'era',
            highlight_slugs: ['prime-minister', 'presidency'],
        },
        {
            id: 'transitional',
            date: '2025-03-29',
            name_ar: 'الانتقالية والدمج',
            headline_ar: 'الحكومة الانتقالية ودمج الطاقة والاقتصاد',
            summary_ar:
                'دُمجت الكهرباء والنفط والمياه في «وزارة الطاقة»، ودُمج الاقتصاد والتجارة الداخلية في «الاقتصاد والصناعة»، واستُحدثت «الطوارئ وإدارة الكوارث».',
            kind: 'merge',
            highlight_slugs: [
                'electricity',
                'oil-and-mineral-resources',
                'water-resources',
                'energy',
                'economy',
                'internal-trade',
                'economy-and-industry',
                'emergency-and-disaster-management',
            ],
        },
        {
            id: 'may-2026',
            date: '2026-05-09',
            name_ar: 'تعديلات 2026',
            headline_ar: 'التعديل الحكومي والهيئات السيادية',
            summary_ar:
                'تعيين وزراء جدد للزراعة والإعلام وأمين عام للرئاسة (المرسوم 98) وحاكم لمصرف سورية المركزي (المرسوم 99) ثم الاستخبارات العامة في تموز.',
            decree: 'المرسومان 98 و99 لعام 2026',
            kind: 'reshuffle',
            highlight_slugs: ['agriculture', 'information', 'general-secretariat-of-the-presidency', 'central-bank', 'general-intelligence'],
        },
        {
            id: 'split-2026',
            date: '2026-10-19',
            name_ar: 'فصل الاقتصاد والصناعة',
            headline_ar: 'إعادة فصل الاقتصاد والصناعة والتجارة',
            summary_ar:
                'فصل وزارة الاقتصاد والصناعة إلى «الصناعة والتجارة الداخلية وحماية المستهلك» (المرسوم 189) و«الاقتصاد والتجارة الخارجية» (المرسوم 203).',
            decree: 'المرسومان 189 و203 لعام 2026',
            kind: 'split',
            highlight_slugs: ['economy-and-industry', 'industry-and-internal-trade', 'economy'],
        },
        {
            id: 'present',
            date: maxDate,
            name_ar: 'التشكيل اليوم',
            headline_ar: 'التشكيل الحكومي القائم حتى هذا اليوم',
            summary_ar:
                lateChanges.length > 0
                    ? `آخر تعديل مسجّل في ${lateChanges.map((m) => m.name_ar).join(' و')} — التشكيل القائم مستمر حتى اليوم.`
                    : 'آخر تحديث مسجّل للوزارات والهيئات السيادية — التشكيل القائم مستمر حتى اليوم.',
            kind: 'now',
            highlight_slugs: lateChanges.map((m) => m.slug),
        },
    ];

    return chapters.map((ch) => ({
        ...ch,
        t: ch.id === 'present' ? 1.0 : dateToFilmT(ch.date, maxDate),
    }));
}

/** Adjacent swimlane clustering so merging & splitting pathways never cross awkwardly. */
const CLUSTER_ORDER: Array<{ clusterId: string; slugs: string[] }> = [
    {
        clusterId: 'executive',
        slugs: ['presidency', 'prime-minister', 'general-secretariat-of-the-presidency'],
    },
    {
        clusterId: 'energy-merge',
        slugs: ['electricity', 'oil-and-mineral-resources', 'water-resources', 'energy'],
    },
    {
        clusterId: 'economy-cycle',
        slugs: ['economy', 'economy-and-industry', 'internal-trade', 'industry-and-internal-trade'],
    },
    {
        clusterId: 'new-portfolio',
        slugs: ['emergency-and-disaster-management'],
    },
    {
        clusterId: 'reshuffled-2026',
        slugs: ['social-affairs', 'agriculture', 'information', 'central-bank', 'general-intelligence'],
    },
    {
        clusterId: 'sovereign-ministries',
        slugs: ['foreign-affairs', 'defense', 'interior', 'justice', 'finance'],
    },
    {
        clusterId: 'services-and-society',
        slugs: [
            'health',
            'higher-education',
            'education',
            'awqaf',
            'local-administration',
            'communications',
            'public-works-and-housing',
            'transport',
            'administrative-development',
            'culture',
            'tourism',
            'sports-and-youth',
        ],
    },
    {
        clusterId: 'other-sovereign',
        slugs: ['central-inspection-and-control', 'land-and-sea-ports', 'civil-aviation'],
    },
];

const SLUG_ORDER_MAP = new Map<string, { order: number; clusterId: string }>();
{
    let cursor = 0;
    for (const group of CLUSTER_ORDER) {
        for (const slug of group.slugs) {
            SLUG_ORDER_MAP.set(slug, { order: cursor++, clusterId: group.clusterId });
        }
    }
}

const STRUCTURAL_SLUGS = new Set([
    'prime-minister',
    'presidency',
    'electricity',
    'oil-and-mineral-resources',
    'water-resources',
    'energy',
    'economy',
    'internal-trade',
    'economy-and-industry',
    'industry-and-internal-trade',
    'emergency-and-disaster-management',
]);

function buildCleanSegments(
    ministry: MinistrySummary,
    historicalSignatures: Set<string>,
    minDate: string,
    maxDate: string,
): TrackSegment[] {
    const rawHolders = ministry.holders.filter((h) => {
        if (!h.start_date && !h.is_current) return false;
        // Post-liberation timeline begins on Liberation Day (8 Dec 2024); exclude overthrown al_jalali cabinet holdovers
        if (h.era === 'al_jalali') return false;
        const sig = `${h.name}|${h.start_date ?? ''}|${h.end_date ?? ''}`;
        if (ministry.status === 'current' && historicalSignatures.has(sig)) {
            return false;
        }
        const effectiveEnd = h.is_current ? maxDate : (h.end_date ?? maxDate);
        return effectiveEnd > minDate;
    });

    const sorted = [...rawHolders].sort((a, b) => {
        if (!a.start_date && !b.start_date) return Number(a.is_current) - Number(b.is_current);
        if (!a.start_date) return a.is_current ? 1 : -1;
        if (!b.start_date) return b.is_current ? -1 : 1;
        const cmp = a.start_date.localeCompare(b.start_date);
        if (cmp !== 0) return cmp;
        return Number(a.is_current) - Number(b.is_current);
    });

    const segments: TrackSegment[] = [];
    for (let i = 0; i < sorted.length; i++) {
        const h = sorted[i];
        const prevEnd = segments[segments.length - 1]?.endDate;
        const rawStart = h.start_date ?? prevEnd ?? maxDate;
        const clampedStart = rawStart < minDate ? minDate : rawStart > maxDate ? maxDate : rawStart;
        const nextStart = sorted[i + 1]?.start_date;
        let rawEnd = h.is_current ? maxDate : (h.end_date ?? nextStart ?? maxDate);
        // Align an abolished office's final track end with its official abolition date (e.g. prime-minister
        // abolished 2025-03-13 in the Constitutional Declaration) so its line stops cleanly right where
        // the transition cable leaves into the Presidency instead of continuing past it.
        if (ministry.slug === 'prime-minister' && !h.is_current && i === sorted.length - 1 && rawEnd > '2025-03-13') {
            rawEnd = '2025-03-13';
        }
        // Bridge brief administrative handover gaps (<= 30 days) between consecutive post-liberation
        // ministers on the same continuing track so the new minister picks up seamlessly without a broken stub.
        if (!h.is_current && nextStart && nextStart > rawEnd) {
            const gapDays = (parseIsoDate(nextStart) - parseIsoDate(rawEnd)) / 86_400_000;
            if (gapDays > 0 && gapDays <= 30) {
                rawEnd = nextStart;
            }
        }
        if (rawEnd < clampedStart) rawEnd = clampedStart;

        segments.push({
            id: `${ministry.slug}:${h.name}:${rawStart}:${i}`,
            holder: h,
            startDate: clampedStart,
            endDate: rawEnd,
            startT: dateToFilmT(clampedStart, maxDate),
            endT: h.is_current ? 1 : dateToFilmT(rawEnd, maxDate),
            isCurrent: h.is_current,
            eraId: h.era,
        });
    }

    return segments;
}

function classifyTrackTone(ministry: MinistrySummary, segments: TrackSegment[]): TrackTone {
    if (ministry.status === 'abolished') return 'abolished';
    if (ministry.status === 'merged') return 'merge';
    if (ministry.status === 'split') return 'split';
    if (ministry.slug === 'energy') return 'merge';
    if (ministry.slug === 'economy' || ministry.slug === 'industry-and-internal-trade') return 'split';
    if (ministry.slug === 'emergency-and-disaster-management') return 'new';
    if (ministry.kind === 'sovereign') return 'sovereign';
    if (segments.length >= 2) return 'reshuffle';
    return 'steady';
}

/** Build the continuous post-liberation FlowGraph. */
export function buildFlowGraph(
    _eras: readonly GovernmentEra[],
    ministries: readonly MinistrySummary[],
    restructurings: readonly MinistryRestructuring[],
    referenceIso: string = syrianTodayIso(),
): FlowGraph {
    const minDate = LIBERATION_DATE;
    const maxDate = resolveTimelineEndDate(ministries, restructurings, referenceIso);
    const chapters = buildChapters(ministries, maxDate);
    const events = buildEventMoments(ministries, maxDate);
    const monthTicks = buildMonthTicks(minDate, maxDate);

    const historicalSignatures = new Set<string>();
    for (const m of ministries) {
        if (m.status !== 'current') {
            for (const h of m.holders) {
                historicalSignatures.add(`${h.name}|${h.start_date}|${h.end_date ?? ''}`);
            }
        }
    }

    const orderedMinistries = [...ministries].sort((a, b) => {
        const oa = SLUG_ORDER_MAP.get(a.slug)?.order ?? 500 + a.sort_order;
        const ob = SLUG_ORDER_MAP.get(b.slug)?.order ?? 500 + b.sort_order;
        return oa - ob;
    });

    const tracks: MinistryTrack[] = orderedMinistries.map((ministry, idx) => {
        const segments = buildCleanSegments(ministry, historicalSignatures, minDate, maxDate);
        const tone = classifyTrackTone(ministry, segments);
        const hasStructuralChange =
            STRUCTURAL_SLUGS.has(ministry.slug) ||
            ministry.status !== 'current' ||
            ministry.predecessors.length > 0 ||
            ministry.successors.length > 0;

        return {
            ministry,
            sector: sectorOfMinistry(ministry),
            clusterId: SLUG_ORDER_MAP.get(ministry.slug)?.clusterId ?? 'other',
            tone,
            segments,
            changeCount: Math.max(0, segments.length - 1),
            hasStructuralChange,
            rowIndex: idx,
        };
    });

    const slugSet = new Set(ministries.map((m) => m.slug));
    const rawConnectors: Array<Omit<FlowConnector, 't'>> = [
        {
            id: 'pm-to-presidency',
            kind: 'abolished',
            date: '2025-03-13',
            fromSlug: 'prime-minister',
            toSlug: 'presidency',
            title_ar: 'انتقال القيادة التنفيذية للنظام الرئاسي',
        },
        {
            id: 'electricity-to-energy',
            kind: 'merge',
            date: '2025-03-29',
            fromSlug: 'electricity',
            toSlug: 'energy',
            title_ar: 'دمج الكهرباء في وزارة الطاقة',
        },
        {
            id: 'oil-to-energy',
            kind: 'merge',
            date: '2025-03-29',
            fromSlug: 'oil-and-mineral-resources',
            toSlug: 'energy',
            title_ar: 'دمج النفط والثروة المعدنية في وزارة الطاقة',
        },
        {
            id: 'water-to-energy',
            kind: 'merge',
            date: '2025-03-29',
            fromSlug: 'water-resources',
            toSlug: 'energy',
            title_ar: 'دمج الموارد المائية في وزارة الطاقة',
        },
        {
            id: 'economy-to-econ-ind',
            kind: 'merge',
            date: '2025-03-29',
            fromSlug: 'economy',
            toSlug: 'economy-and-industry',
            title_ar: 'دمج الاقتصاد ضمن وزارة الاقتصاد والصناعة',
        },
        {
            id: 'internal-trade-to-econ-ind',
            kind: 'merge',
            date: '2025-03-29',
            fromSlug: 'internal-trade',
            toSlug: 'economy-and-industry',
            title_ar: 'دمج التجارة الداخلية ضمن وزارة الاقتصاد والصناعة',
        },
        {
            id: 'econ-ind-to-industry',
            kind: 'split',
            date: '2026-10-19',
            fromSlug: 'economy-and-industry',
            toSlug: 'industry-and-internal-trade',
            title_ar: 'فصل وزارة الصناعة والتجارة الداخلية',
            decree: 'المرسوم 189 لعام 2026',
        },
        {
            id: 'econ-ind-to-economy',
            kind: 'split',
            date: '2026-11-18',
            fromSlug: 'economy-and-industry',
            toSlug: 'economy',
            title_ar: 'إعادة فصل وزارة الاقتصاد والتجارة الخارجية',
            decree: 'المرسوم 203 لعام 2026',
        },
    ];

    const connectors: FlowConnector[] = rawConnectors
        .filter((c) => slugSet.has(c.fromSlug) && slugSet.has(c.toSlug))
        .map((c) => ({ ...c, t: dateToFilmT(c.date, maxDate) }));

    return {
        minDate,
        maxDate,
        chapters,
        events,
        monthTicks,
        tracks,
        connectors,
    };
}

/** Filter tracks by scope (all, structural, reshuffled) or ministry sector. */
export function filterTracks(
    tracks: readonly MinistryTrack[],
    filter: FlowFilter,
): MinistryTrack[] {
    const filtered = tracks.filter((t) => {
        if (filter === 'all') return true;
        if (filter === 'structural') return t.hasStructuralChange;
        if (filter === 'reshuffled') return t.changeCount >= 1;
        return t.sector === filter;
    });
    return filtered.map((t, index) => ({ ...t, rowIndex: index }));
}

export const CONNECTOR_CURVE_SPAN = 0.036;

export interface TrackViewportLayout {
    targets: Map<string, TrackViewportTarget>;
    visibleCount: number;
    contentHeight: number;
}

/**
 * Dynamic viewport compaction:
 * - Hides tracks that have not started yet (future) AND ended tracks whose
 *   drawn trail has scrolled completely outside the current camera viewport.
 * - Packs visible tracks with tight, consistent vertical pitch (never stretching
 *   them across dead whitespace!).
 */
export function computeTrackViewportTargets(
    tracks: readonly MinistryTrack[],
    connectors: readonly FlowConnector[],
    progress: number,
    screenX: (t: number) => number,
    viewW: number,
    minStageHeight: number,
    headerH: number,
    bottomPad: number,
    preferredPitch: number,
    centerWhenShort: boolean,
): TrackViewportLayout {
    const visibleTracks: MinistryTrack[] = [];
    const aliveSet = new Set<string>();

    for (const track of tracks) {
        const startedSegments = track.segments.filter((seg) => progress >= seg.startT - 0.004);
        if (startedSegments.length === 0) continue;

        const leadSeg = startedSegments[startedSegments.length - 1];
        const isAlive = leadSeg.isCurrent || progress < leadSeg.endT;
        const leadEndT = leadSeg.isCurrent ? progress : Math.min(progress, leadSeg.endT);
        const leadScreenX = screenX(leadEndT);

        // Keep an ended track visible only while its pinned portrait or an outgoing connector is still inside the camera window
        const hasVisibleConnector = connectors.some((c) => {
            if (c.fromSlug !== track.ministry.slug && c.toSlug !== track.ministry.slug) return false;
            if (progress < c.t - 0.004) return false;
            const x1 = screenX(c.t);
            const x2 = screenX(Math.min(1, c.t + CONNECTOR_CURVE_SPAN));
            return Math.max(x1, x2) >= -80 && Math.min(x1, x2) <= viewW + 90;
        });

        const tipInWindow = leadScreenX >= -140 && leadScreenX <= viewW + 80;
        if (isAlive || tipInWindow || hasVisibleConnector) {
            visibleTracks.push(track);
            if (isAlive) aliveSet.add(track.ministry.slug);
        }
    }

    // Identify merge targets whose predecessors are still on screen (≥ 2 visible):
    // anchor them cleanly at the vertical midpoint of their predecessors instead of adding
    // a jarring extra row below them (saves space AND creates symmetrical converging curves).
    const visibleSlugSet = new Set(visibleTracks.map((t) => t.ministry.slug));
    const mergePredecessorsByTarget = new Map<string, string[]>();
    for (const c of connectors) {
        if (c.kind !== 'merge') continue;
        if (!visibleSlugSet.has(c.toSlug) || !visibleSlugSet.has(c.fromSlug)) continue;
        const list = mergePredecessorsByTarget.get(c.toSlug) ?? [];
        list.push(c.fromSlug);
        mergePredecessorsByTarget.set(c.toSlug, list);
    }
    const anchoredMergeTargets = new Set<string>();
    for (const [targetSlug, preds] of mergePredecessorsByTarget.entries()) {
        if (preds.length >= 2) anchoredMergeTargets.add(targetSlug);
    }

    const slottedTracks = visibleTracks.filter((t) => !anchoredMergeTargets.has(t.ministry.slug));
    const count = slottedTracks.length;
    const pitch = preferredPitch;
    const neededHeight = headerH + Math.max(1, count) * pitch + bottomPad;
    const contentHeight = Math.max(minStageHeight, neededHeight);
    const usableH = Math.max(80, contentHeight - headerH - bottomPad);
    const blockH = pitch * Math.max(1, count);
    const topStart = centerWhenShort
        ? headerH + Math.max(8, (usableH - blockH) / 2) + pitch / 2
        : headerH + 10 + pitch / 2;

    const visibleYBySlug = new Map<string, number>();
    slottedTracks.forEach((t, idx) => {
        visibleYBySlug.set(t.ministry.slug, topStart + idx * pitch);
    });

    // Place each anchored merge target dead-center between its visible predecessors
    for (const targetSlug of anchoredMergeTargets) {
        const preds = mergePredecessorsByTarget.get(targetSlug) ?? [];
        const ys = preds
            .map((p) => visibleYBySlug.get(p))
            .filter((v): v is number => v !== undefined);
        if (ys.length > 0) {
            const avgY = ys.reduce((acc, v) => acc + v, 0) / ys.length;
            visibleYBySlug.set(targetSlug, avgY);
        }
    }

    const targets = new Map<string, TrackViewportTarget>();
    for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        const y = visibleYBySlug.get(track.ministry.slug);
        if (y !== undefined) {
            targets.set(track.ministry.slug, {
                visible: true,
                targetY: y,
                targetOpacity: aliveSet.has(track.ministry.slug) ? 1 : 0.62,
            });
        } else {
            let fallbackY = headerH + pitch;
            for (let offset = 1; offset < tracks.length; offset++) {
                const prev = i - offset >= 0 ? visibleYBySlug.get(tracks[i - offset].ministry.slug) : undefined;
                if (prev !== undefined) {
                    fallbackY = prev + pitch * 0.5;
                    break;
                }
                const next =
                    i + offset < tracks.length ? visibleYBySlug.get(tracks[i + offset].ministry.slug) : undefined;
                if (next !== undefined) {
                    fallbackY = Math.max(headerH + 16, next - pitch * 0.5);
                    break;
                }
            }
            targets.set(track.ministry.slug, {
                visible: false,
                targetY: fallbackY,
                targetOpacity: 0,
            });
        }
    }

    return {
        targets,
        visibleCount: count,
        contentHeight,
    };
}

/** Smooth horizontal S-curve cubic Bézier SVG path between (x1, y1) and (x2, y2). */
export function smoothConnectorPath(x1: number, y1: number, x2: number, y2: number): string {
    const dx = Math.abs(x2 - x1);
    const cpOffset = Math.max(24, dx * 0.52);
    const dir = x2 <= x1 ? -1 : 1;
    const cx1 = x1 + dir * cpOffset;
    const cx2 = x2 - dir * cpOffset;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${y1.toFixed(1)}, ${cx2.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

/** Active chapter for a given film progress t ∈ [0, 1]. */
export function chapterAtTime(chapters: readonly TimelineChapter[], t: number): TimelineChapter {
    let current = chapters[0];
    for (const ch of chapters) {
        if (t + 0.002 >= ch.t) current = ch;
    }
    return current;
}

/** Compute the active government snapshot at any continuous film time t ∈ [0, 1]. */
export function snapshotAtTime(graph: FlowGraph, t: number): CabinetSnapshotAtTime {
    const clamped = Math.min(1, Math.max(0, t));
    const dateIso = filmTToDateIso(clamped, graph.maxDate);
    const clock = resolveClockReadout(clamped, graph.events, graph.maxDate);
    const chapter = chapterAtTime(graph.chapters, clamped);
    const activeTracksBySlug = new Map<string, { track: MinistryTrack; holder: MinistryHolder }>();
    let activeMinistriesCount = 0;
    let activeSovereignCount = 0;

    for (const track of graph.tracks) {
        const activeSeg = track.segments.find((seg) => {
            if (clamped < seg.startT - 0.001) return false;
            if (seg.isCurrent) return true;
            return clamped < seg.endT;
        });

        if (activeSeg) {
            activeTracksBySlug.set(track.ministry.slug, { track, holder: activeSeg.holder });
            if (track.ministry.kind === 'ministry') activeMinistriesCount++;
            else activeSovereignCount++;
        }
    }

    return {
        t: clamped,
        dateIso,
        clock,
        chapter,
        activeMinistriesCount,
        activeSovereignCount,
        activeTracksBySlug,
    };
}

/** Format an Arabic human-readable tenure duration between startDate and endDate. */
export function formatTenureDurationAr(
    startDate: string | null | undefined,
    endDate?: string | null,
    referenceIso: string = syrianTodayIso(),
): string | null {
    if (!startDate) return null;
    const startMs = parseIsoDate(startDate);
    const endMs = parseIsoDate(endDate || referenceIso);
    const days = Math.max(0, Math.round((endMs - startMs) / 86_400_000));
    if (days < 14) {
        if (days === 0) return 'أقل من يوم';
        if (days === 1) return 'يوم واحد';
        if (days === 2) return 'يومان';
        if (days <= 10) return `${days} أيام`;
        return `${days} يوماً`;
    }
    const totalMonths = Math.floor(days / 30.4375);
    if (totalMonths < 1) {
        const weeks = Math.max(2, Math.round(days / 7));
        return `${weeks} أسابيع`;
    }
    const years = Math.floor(totalMonths / 12);
    const remMonths = totalMonths % 12;

    const yearText =
        years === 0 ? '' : years === 1 ? 'سنة' : years === 2 ? 'سنتان' : `${years} سنوات`;
    const monthText =
        remMonths === 0
            ? ''
            : remMonths === 1
              ? 'شهر'
              : remMonths === 2
                ? 'شهران'
                : remMonths <= 10
                  ? `${remMonths} أشهر`
                  : `${remMonths} شهراً`;

    if (yearText && monthText) return `${yearText} و${monthText}`;
    return yearText || monthText || 'أقل من شهر';
}

export function normalizeArabicSearch(text: string): string {
    return text
        .replace(/[إأآا]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .toLowerCase()
        .trim();
}

export function formatShortDateAr(iso: string | null | undefined): string {
    return formatGovtDate(iso);
}

export function ministryOriginBadge(ministry: MinistrySummary): {
    key: 'merged_into' | 'split_into' | 'established' | 'steady';
    label: string;
} {
    if (ministry.slug === 'energy') return { key: 'merged_into', label: 'دمج 3 وزارات' };
    if (ministry.slug === 'industry-and-internal-trade' || ministry.slug === 'economy') {
        return { key: 'split_into', label: 'فُصلت في 2026' };
    }
    if (ministry.slug === 'emergency-and-disaster-management') {
        return { key: 'established', label: 'مُستحدثة 2025' };
    }
    return { key: 'steady', label: 'حقيبة مستمرة' };
}

export function ministryAppointmentPhase(ministry: MinistrySummary): {
    key: 'al_bashir' | 'transitional_2025' | 'current_2026' | 'unknown';
    label: string;
} {
    const holder = ministry.current_holder;
    const start = holder?.start_date;
    if (start) {
        if (start >= '2026-01-01') return { key: 'current_2026', label: 'تعيين 2026' };
        if (start >= '2025-03-20') return { key: 'transitional_2025', label: 'الانتقالية 2025' };
        return { key: 'al_bashir', label: 'منذ تسيير الأعمال' };
    }
    if (holder?.era === 'current_2026') return { key: 'current_2026', label: 'تعيين 2026' };
    if (holder?.era === 'transitional_2025') return { key: 'transitional_2025', label: 'الانتقالية 2025' };
    if (holder?.era === 'al_bashir') return { key: 'al_bashir', label: 'منذ تسيير الأعمال' };
    return { key: 'unknown', label: 'تاريخ غير محدد' };
}

function normalizeOfficeStem(text: string): string {
    return normalizeArabicSearch(text)
        .replace(/^(وزاره|وزير|وزيره)\s+/, '')
        .trim();
}

/**
 * Separate a ministry's own office holders from predecessor-office holders carried over
 * for historical context (e.g. electricity, oil, and water ministers listed under `energy`).
 */
export function partitionMinistryHolders(ministry: MinistrySummary): {
    ownHolders: MinistryHolder[];
    predecessorHolders: Map<string, MinistryHolder[]>;
} {
    const ownHolders: MinistryHolder[] = [];
    const predecessorHolders = new Map<string, MinistryHolder[]>();

    const predecessors = ministry.predecessors ?? [];
    if (predecessors.length === 0) {
        return { ownHolders: [...ministry.holders], predecessorHolders };
    }

    const selfStem = normalizeOfficeStem(ministry.name_ar);
    const predStems = predecessors.map((p) => ({
        slug: p.slug,
        stem: normalizeOfficeStem(p.name_ar),
    }));

    for (const holder of ministry.holders) {
        const holderStem = normalizeOfficeStem(holder.title);
        const matchedPred = predStems.find(
            (p) =>
                p.stem &&
                p.stem !== selfStem &&
                (holderStem === p.stem || holderStem.startsWith(`${p.stem} `)),
        );

        if (matchedPred) {
            const list = predecessorHolders.get(matchedPred.slug) ?? [];
            list.push(holder);
            predecessorHolders.set(matchedPred.slug, list);
        } else {
            ownHolders.push(holder);
        }
    }

    return { ownHolders, predecessorHolders };
}

export function ministryTurnoverBucket(ministry: MinistrySummary): {
    key: 'one' | 'two' | 'three_plus';
    label: string;
} {
    const { ownHolders } = partitionMinistryHolders(ministry);
    const count = ownHolders.filter((h) => !h.start_date || h.start_date >= LIBERATION_DATE).length;
    if (count >= 3) return { key: 'three_plus', label: '3 وزراء فأكثر' };
    if (count === 2) return { key: 'two', label: 'وزيران' };
    return { key: 'one', label: 'وزير واحد' };
}

export const TONE_LABELS: Record<TrackTone, string> = {
    steady: 'مسار مستمر',
    merge: 'دمج وزاري',
    split: 'فصل وإعادة هيكلة',
    new: 'وزارة مستحدثة',
    reshuffle: 'تبدّل وزاري',
    abolished: 'تحوّل رئاسي',
    sovereign: 'هيئة سيادية',
};
