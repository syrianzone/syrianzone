import { shareOrCopy } from '@/Lib/webShare';
import { SYRIA_TIMEZONE } from '@/Domain/geography/syria';

export type WorkWindow = { label?: string; start?: string; end?: string; h24?: boolean };

export type Direction = 'north' | 'west' | 'east' | 'south' | 'sea';

/** Where the list puts a crossing: its border, or `other` for a row saved without one. */
export type CrossingGroup = Direction | 'other';

/** One row of `Crossing::publicDataset()`. An admin can save a row without its nullable fields. */
export type Crossing = {
    n: number;
    slug: string;
    name: string;
    intl: string | null;
    category: 'crossing' | 'port';
    /** What the admin console says; it wins over the working hours. */
    status: 'open' | 'closed' | 'opening_soon' | 'unknown';
    /** The neighbouring country; null for the maritime ports. */
    country: string | null;
    direction: Direction | null;
    lat: number | null;
    lon: number | null;
    opType: string | null;
    /** The hours in words, for a row that has no `windows`. */
    hours_ar: string | null;
    windows: WorkWindow[];
    mapsUrl: string | null;
    openingSoon: boolean;
    override: { status?: 'open' | 'closed'; message?: string } | null;
    /** The day the row's facts date from (`YYYY-MM-DD`). */
    asOf?: string | null;
};

export type CrossingsMeta = { source: string; sourceUrl: string };

/** `goods`: working, but no passenger can cross. */
export type Status = 'open' | 'goods' | 'closed' | 'opening' | 'unknown' | 'pending';

/**
 * TODO(official-portal): the authority's own page is not published yet. The one
 * below is the interim source this dataset came from, and it is the ONLY place
 * that URL appears — swap it for the official domain once the portal is live,
 * and drop the "(مؤقتاً)" wording where this is rendered in Index.tsx.
 */
export const SOURCE_PAGE_URL = 'https://syria-border-crossings.vercel.app/';

export const DIRECTION_LABELS: Record<CrossingGroup, string> = {
    north: 'المنافذ الشمالية',
    west: 'المنافذ الغربية',
    east: 'المنافذ الشرقية',
    south: 'المنافذ الجنوبية',
    sea: 'المرافئ البحرية',
    other: 'منافذ أخرى',
};

/** Groups run clockwise from the Turkish border, with the ports last. */
export const DIRECTION_ORDER: CrossingGroup[] = ['north', 'west', 'east', 'south', 'sea', 'other'];

export function crossingGroup(c: Crossing): CrossingGroup {
    return c.direction ?? (c.category === 'port' ? 'sea' : 'other');
}

// The clock is read in the country's own zone rather than from a fixed offset:
// Syria has had no DST since 2022, and that is a rule the zone database knows.
const SYRIA_WALL_CLOCK = new Intl.DateTimeFormat('en-GB', {
    timeZone: SYRIA_TIMEZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
});

function syriaParts(now: Date) {
    const parts = SYRIA_WALL_CLOCK.formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return {
        year: value('year'),
        month: value('month'),
        day: value('day'),
        hour: value('hour'),
        minute: value('minute'),
        second: value('second'),
    };
}

/** The Syrian wall clock as a Date, so `getHours`/`getMinutes` read Damascus time. */
export function syriaNow(now: Date = new Date()): Date {
    const p = syriaParts(now);
    return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** The zone's current label, e.g. `GMT+3`, for the page's clock caption. */
export function syriaOffsetLabel(now: Date = new Date()): string {
    const p = syriaParts(now);
    const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offsetMinutes = Math.round((wall - now.getTime()) / 60000);
    const sign = offsetMinutes < 0 ? '-' : '+';
    const abs = Math.abs(offsetMinutes);
    const minutes = abs % 60;
    return `GMT${sign}${Math.floor(abs / 60)}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}`;
}

/** Minutes since midnight, Syria time. */
export function syriaMinutes(): number {
    const now = syriaNow();
    return now.getHours() * 60 + now.getMinutes();
}

function timeToMinutes(t: string) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
}

function formatTime12(t: string) {
    const [h, mm] = t.split(':').map(Number);
    if (h === 0 && mm === 0) return 'منتصف الليل';
    const period = h < 12 ? 'ص' : 'م';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
}

export function windowLabel(win: WorkWindow) {
    if (win.h24) return 'على مدار الساعة';
    return `${formatTime12(win.start!)} – ${formatTime12(win.end!)}`;
}

function isWindowOpen(win: WorkWindow, nowMin: number) {
    if (win.h24) return true;
    const start = timeToMinutes(win.start!);
    const end = timeToMinutes(win.end!);
    if (start === end) return true;
    if (start < end) return nowMin >= start && nowMin < end;
    // window that runs past midnight, e.g. 09:00 – 05:00
    return nowMin >= start || nowMin < end;
}

/** The working hours, one line per window, or the row's own words when it has no windows. */
export function hoursLines(c: Crossing): string[] {
    if (c.windows.length === 0) return c.hours_ar ? [c.hours_ar] : [];
    return c.windows.map((win) => (win.label ? `${win.label}: ${windowLabel(win)}` : windowLabel(win)));
}

/** The traffic in words, or null when the window labels already say all of it. */
export function trafficNote(c: Crossing): string | null {
    return c.windows.map((win) => win.label).join(' و') === c.opType ? null : c.opType;
}

/** Traffic described as trade alone. Anything that names travellers, or names nothing, is not. */
function isGoodsOnly(traffic: string | null) {
    return traffic !== null && /تجاري|شحن|بضائع/.test(traffic) && !/مساف|عودة|ركاب|أفراد|أشخاص|مشاة/.test(traffic);
}

/**
 * nowMin is null until the page has mounted, which is why 'pending' exists: the
 * first paint must not claim a status resolved against a clock we do not have.
 */
export function statusOf(c: Crossing, nowMin: number | null): Status {
    if (c.openingSoon) return 'opening';
    if (c.status === 'closed') return 'closed';
    if (c.override?.status) return c.override.status;
    if (c.status === 'unknown' || c.windows.length === 0) return 'unknown';
    if (nowMin === null) return 'pending';

    const working = c.windows.filter((win) => isWindowOpen(win, nowMin));
    if (working.length === 0) return 'closed';
    // Trade-only traffic wins: an admin can type it while the windows keep their labels.
    const goods = isGoodsOnly(c.opType) || working.every((win) => isGoodsOnly(win.label ?? null));
    return goods ? 'goods' : 'open';
}

/**
 * Whether one of the crossing's windows is open now, never against the crossing's
 * own status. Null where the hours do not decide it.
 */
export function windowOpen(c: Crossing, win: WorkWindow, nowMin: number | null): boolean | null {
    const status = statusOf(c, nowMin);
    if (nowMin === null || status === 'unknown' || c.override?.status === 'open') return null;
    if (status === 'goods' && win.label && !isGoodsOnly(win.label)) return false;
    return status !== 'closed' && isWindowOpen(win, nowMin);
}

export const STATUS_TEXT: Record<Status, string> = {
    open: 'مفتوح الآن',
    goods: 'مفتوح للشحن فقط',
    closed: 'مغلق الآن',
    opening: 'قيد الافتتاح',
    unknown: 'الحالة غير محددة',
    pending: 'جارٍ التحقق',
};

const SHARE_MARKS: Record<Status, string> = {
    open: '🟢',
    goods: '🔵',
    closed: '🔴',
    opening: '🟡',
    unknown: '⚪',
    pending: '⚪',
};

/** 963989860267 -> +963 989 860 267; a number of another shape is left whole. */
export function formatIntl(intl: string) {
    if (!/^963\d{9}$/.test(intl)) return `+${intl}`;
    return `+${intl.slice(0, 3)} ${intl.slice(3, 6)} ${intl.slice(6, 9)} ${intl.slice(9)}`;
}

export function buildShareMessage(c: Crossing, status: Status) {
    const lines = [`🛂 ${c.name}`, `${SHARE_MARKS[status]} ${STATUS_TEXT[status]}`];

    if (status !== 'opening') {
        if (c.opType) lines.push(`🚦 ${c.opType}`);
        hoursLines(c).forEach((line) => lines.push(`🕘 ${c.windows.length > 1 ? line : `ساعات العمل: ${line}`}`));
    }

    if (c.country) lines.push(`🌍 الدولة المقابلة: ${c.country}`);
    if (c.intl) lines.push(`📞 واتساب: ${formatIntl(c.intl)}`);
    if (c.mapsUrl) lines.push(`📍 الموقع: ${c.mapsUrl}`);
    lines.push('');
    lines.push(`🔗 التفاصيل: ${window.location.origin}/crossings?c=${c.n}`);
    lines.push('عبر المساحة السورية 🇸🇾');

    return lines.join('\n');
}

export async function shareCrossing(c: Crossing) {
    // Resolved here rather than read from render state: the caller's copy is up
    // to 30s stale, and a shared message should state the status at the instant
    // it was shared.
    const text = buildShareMessage(c, statusOf(c, syriaMinutes()));

    await shareOrCopy(
        { title: c.name, text },
        { successMessage: 'تم نسخ تفاصيل المعبر', failureMessage: 'تعذّرت مشاركة تفاصيل المعبر' },
    );
}
