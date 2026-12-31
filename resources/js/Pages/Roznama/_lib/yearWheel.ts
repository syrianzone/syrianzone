/**
 * The year wheel's data and dates: official and school dates for 2027 and the
 * 2026-2027 school year, the visitor's own dates, and the Hijri calendar.
 *
 * A date is a whole number of days since 1970 in UTC, so no time zone can move
 * it. To update the wheel, edit EVENTS and SOURCES (and VIEWS for a new year).
 */
import { formatArabicCount } from '@/Lib/arabicCount';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';

export type ViewId = 'y' | 's';
export type CategoryId = 'b' | 's' | 'o' | 'r' | 'p';
export type HijriOffset = -1 | 0 | 1;

/** One personal date, as stored on the device and carried by a shared link. */
export interface PersonalDate {
  /** Name. */
  n: string;
  /** `YYYY-MM-DD`, Gregorian or (h = 1) Hijri. */
  d: string;
  h: 0 | 1;
  /** Length in days. */
  l: number;
  /** Repeats every year. */
  r: 0 | 1;
  /** Colour, 0-5. */
  c: number;
}

export interface WheelState {
  v: ViewId;
  /** Days the Hijri calendar is moved by, to follow the moon sighting. */
  off: HijriOffset;
  p: PersonalDate[];
}

export interface WheelEvent {
  name: string;
  start: number;
  end: number;
  category: CategoryId;
  /** A caveat shown to the reader. */
  note?: string;
  color?: number;
  /** Index in `WheelState.p`, for a personal date. */
  index?: number;
  /** Its number on the wheel and in the list. */
  no: number;
}

export const SOURCES: ReadonlyArray<{ label: string; url: string }> = [
  { label: 'وزارة التربية: تقويم العام الدراسي وبدء الدوام', url: 'https://t.me/SyrMOEgov/1229' },
  { label: 'وزارة التربية: امتحانات الفصل الأول والعطلة الانتصافية', url: 'https://t.me/SyrMOEgov/2237' },
  { label: 'المرسوم 188 لعام 2025: الأعياد الرسمية', url: 'https://t.me/HamaGov1/14411' },
  { label: 'المرسوم 13 لعام 2026: عطلة النوروز', url: 'https://t.me/LatakiaGov1/15090' },
  { label: 'بلاغ عطلة الميلاد ورأس السنة 2026–2027', url: 'https://t.me/SweidaGov1/13254' },
  {
    label: 'مدونة رحّال: نهاية العام الدراسي (غير رسمي)',
    url: 'https://rahhal.wego.com/blog/%D8%A7%D9%84%D8%AA%D9%82%D9%88%D9%8A%D9%85-%D8%A7%D9%84%D8%AF%D8%B1%D8%A7%D8%B3%D9%8A-%D9%81%D9%8A-%D8%B3%D9%88%D8%B1%D9%8A%D8%A7-2026-2027/',
  },
];

const EXPECTED = 'متوقع، يثبت بالرؤية';
const CLOSURE = 'عطلة الجهات العامة حسب البلاغ';

interface OfficialDate {
  n: string;
  s: string;
  e?: string;
  c: Exclude<CategoryId, 'p'>;
  /** Follows the Hijri calendar, so it moves with the sighting adjustment. */
  lunar?: boolean;
  q?: string;
}

export const EVENTS: readonly OfficialDate[] = [
  { n: 'بدء الدوام الإداري', s: '2026-09-01', c: 's' },
  { n: 'بدء دوام الطلاب', s: '2026-09-06', c: 's' },
  { n: 'يوم التحرير', s: '2026-12-08', c: 'o' },
  { n: 'يوم الميلاد المجيد', s: '2026-12-24', e: '2026-12-25', c: 'o', q: CLOSURE },
  { n: 'رأس السنة الميلادية', s: '2026-12-31', e: '2027-01-01', c: 'o', q: CLOSURE },
  { n: 'امتحانات الفصل الأول', s: '2027-01-03', e: '2027-01-12', c: 's' },
  { n: 'العطلة الانتصافية', s: '2027-01-13', e: '2027-01-21', c: 'b' },
  { n: 'بدء الفصل الثاني', s: '2027-01-24', c: 's', q: 'مستنتج: أول يوم دوام بعد العطلة' },
  { n: 'رمضان', s: '2027-02-08', e: '2027-03-08', c: 'r', lunar: true, q: EXPECTED },
  { n: 'عيد الفطر', s: '2027-03-09', e: '2027-03-11', c: 'o', lunar: true, q: EXPECTED },
  { n: 'يوم الثورة السورية', s: '2027-03-18', c: 'o' },
  { n: 'يوم الأم ويوم النوروز', s: '2027-03-21', c: 'o' },
  { n: 'يوم الفصح الغربي', s: '2027-03-28', c: 'o' },
  { n: 'يوم الجلاء', s: '2027-04-17', c: 'o' },
  { n: 'يوم العمال', s: '2027-05-01', c: 'o' },
  { n: 'يوم الفصح الشرقي', s: '2027-05-02', c: 'o' },
  { n: 'نهاية دوام المدارس', s: '2027-05-13', c: 's', q: 'من مصدر غير رسمي' },
  { n: 'عيد الأضحى', s: '2027-05-16', e: '2027-05-19', c: 'o', lunar: true, q: EXPECTED },
  { n: 'رأس السنة الهجرية 1449', s: '2027-06-06', c: 'o', lunar: true, q: EXPECTED },
  { n: 'يوم المولد النبوي', s: '2027-08-14', c: 'o', lunar: true, q: EXPECTED },
  { n: 'يوم التحرير', s: '2027-12-08', c: 'o' },
  { n: 'يوم الميلاد المجيد', s: '2027-12-25', c: 'o' },
];

export const VIEWS: Record<ViewId, { from: string; to: string; title: string; label: string }> = {
  y: { from: '2027-01-01', to: '2027-12-31', title: '2027', label: 'سنة 2027' },
  s: { from: '2026-09-01', to: '2027-08-31', title: '2026–2027', label: 'العام الدراسي 2026–2027' },
};

/** Each category's name and its fill and text tokens. */
export const CATEGORIES: Record<CategoryId, { label: string; fill: string; text: string }> = {
  b: { label: 'عطل المدارس', fill: '--yw-saffron', text: '--yw-on-saffron' },
  s: { label: 'مواعيد دراسية', fill: '--yw-saffron-soft', text: '--foreground' },
  o: { label: 'عطل رسمية', fill: '--yw-holiday', text: '--yw-on-holiday' },
  r: { label: 'رمضان', fill: '--primary', text: '--primary-foreground' },
  p: { label: 'مواعيدي', fill: '--yw-p0', text: '--yw-on-p' },
};
export const CATEGORY_IDS = Object.keys(CATEGORIES) as CategoryId[];

export const PERSONAL_COLORS = ['فيروزي', 'بنفسجي', 'أزرق', 'أخضر', 'برتقالي', 'زهري'] as const;
export const MAX_PERSONAL_DATES = 150;
export const MAX_NAME_LENGTH = 40;
export const MAX_LENGTH_DAYS = 120;

export const eventTokens = (event: Pick<WheelEvent, 'category' | 'color'>) =>
  event.category === 'p'
    ? { fill: `--yw-p${event.color ?? 0}`, text: '--yw-on-p' }
    : CATEGORIES[event.category];

export const HIJRI_MONTHS = [
  'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة',
];
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** The equinoxes and solstices in Damascus time: the first day of each season. */
export type SeasonId = 'winter' | 'spring' | 'summer' | 'autumn';
const SEASON_STARTS: ReadonlyArray<[string, SeasonId]> = [
  ['2026-06-21', 'summer'], ['2026-09-23', 'autumn'], ['2026-12-21', 'winter'], ['2027-03-20', 'spring'],
  ['2027-06-21', 'summer'], ['2027-09-23', 'autumn'], ['2027-12-22', 'winter'], ['2028-03-20', 'spring'],
];
export const SEASON_LABELS: Record<SeasonId, string> = {
  winter: 'الشتاء', spring: 'الربيع', summer: 'الصيف', autumn: 'الخريف',
};

/* ---------- Dates ---------- */

const DAY_MS = 86_400_000;
export const dayOf = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
export const utc = (day: number): Date => new Date(day * DAY_MS);
export const isoOf = (day: number): string => utc(day).toISOString().slice(0, 10);
export const weekday = (day: number): number => utc(day).getUTCDay();
/** Friday and Saturday. */
export const isWeekend = (day: number): boolean => weekday(day) > 4;
export const weekdayName = (day: number): string => WEEKDAYS[weekday(day)];

/** The same day `months` later, held inside a shorter month. */
export function addMonths(day: number, months: number): number {
  const at = utc(day);
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth() + months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(at.getUTCDate(), last)) / DAY_MS;
}

const FIRST_HIJRI_YEAR = 1448;
/** First day of each Hijri month, Umm al-Qura: 1 Muharram 1448 to 1 Ramadan 1449. */
export const HIJRI_STARTS = [
  '2026-06-16', '2026-07-15', '2026-08-14', '2026-09-12', '2026-10-12', '2026-11-11', '2026-12-10', '2027-01-09',
  '2027-02-08', '2027-03-09', '2027-04-08', '2027-05-07', '2027-06-06', '2027-07-05', '2027-08-03', '2027-09-02',
  '2027-10-01', '2027-10-31', '2027-11-29', '2027-12-29', '2028-01-28',
].map(dayOf);

const UMALQURA_FORMAT = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export interface HijriDay {
  /** Position in HIJRI_STARTS, or -1 when resolved via Intl fallback outside the table. */
  at: number;
  day: number;
  /** 0-based. */
  month: number;
  year: number;
}

/** Number of days in a Hijri month within HIJRI_STARTS (29 or 30), or null outside it. */
export function hijriMonthLength(year: number, month: number): number | null {
  const index = (year - FIRST_HIJRI_YEAR) * 12 + month - 1;
  if (index < 0 || index + 1 >= HIJRI_STARTS.length) return null;
  return HIJRI_STARTS[index + 1] - HIJRI_STARTS[index];
}

export function hijri(day: number, off: number): HijriDay {
  const moved = day - off;
  const first = HIJRI_STARTS[0];
  const last = HIJRI_STARTS[HIJRI_STARTS.length - 1];
  if (moved >= first && moved < last) {
    let at = HIJRI_STARTS.length - 2;
    while (at > 0 && HIJRI_STARTS[at] > moved) at--;
    return { at, day: moved - HIJRI_STARTS[at] + 1, month: at % 12, year: FIRST_HIJRI_YEAR + Math.floor(at / 12) };
  }
  const parts = Object.fromEntries(UMALQURA_FORMAT.formatToParts(utc(moved)).map((p) => [p.type, p.value]));
  const parsedDay = Number(parts.day);
  const parsedMonth = Number(parts.month);
  const parsedYear = Number(parts.year);
  if (Number.isFinite(parsedDay) && parsedMonth >= 1 && parsedMonth <= 12 && Number.isFinite(parsedYear)) {
    return { at: -1, day: parsedDay, month: parsedMonth - 1, year: parsedYear };
  }
  return { at: -1, day: 1, month: 0, year: FIRST_HIJRI_YEAR };
}

/** The Hijri months a personal date can be set in, as `1448-09`. */
export const HIJRI_MONTH_OPTIONS = HIJRI_STARTS.slice(0, 20).map((_, i) => {
  const year = FIRST_HIJRI_YEAR + Math.floor(i / 12);
  return { value: `${year}-${String((i % 12) + 1).padStart(2, '0')}`, label: `${HIJRI_MONTHS[i % 12]} ${year}` };
});

function hijriToDay(year: number, month: number, date: number, off: number): number | null {
  const length = hijriMonthLength(year, month);
  if (length === null || date < 1 || date > length) return null;
  const start = HIJRI_STARTS[(year - FIRST_HIJRI_YEAR) * 12 + month - 1];
  return start + date - 1 + off;
}

export const gregorianText = (day: number): string => `${utc(day).getUTCDate()} ${SYRIAN_MONTHS_AR[utc(day).getUTCMonth()]}`;
export function hijriText(day: number, off: number, withYear = false): string {
  const h = hijri(day, off);
  return `${h.day} ${HIJRI_MONTHS[h.month]}${withYear ? ` ${h.year}` : ''}`;
}

export function seasonOf(day: number): SeasonId {
  let found = SEASON_STARTS[0][1];
  for (const [start, id] of SEASON_STARTS) if (dayOf(start) <= day) found = id;
  return found;
}

/** The seasons inside a period, each as [first day, day after its last, id]. */
export function seasonSpans(from: number, to: number): Array<[number, number, SeasonId]> {
  return SEASON_STARTS.flatMap(([start, id], i): Array<[number, number, SeasonId]> => {
    const next = SEASON_STARTS[i + 1];
    const first = Math.max(from, dayOf(start));
    const after = Math.min(to + 1, next ? dayOf(next[0]) : 0);
    return after > first ? [[first, after, id]] : [];
  });
}

export const viewRange = (view: ViewId): [number, number] => [dayOf(VIEWS[view].from), dayOf(VIEWS[view].to)];

/** "بعد 3 أيام", "قبل يومين", "اليوم". */
export function relativeText(day: number, today: number): string {
  const n = Math.abs(day - today);
  if (n === 0) return 'اليوم';
  const count = formatArabicCount(n, { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يوماً', hundred: 'يوم' });
  return `${day > today ? 'بعد' : 'قبل'} ${count}`;
}

/* ---------- Which dates fall in the shown period ---------- */

/** Every first day a personal date falls on in the years the wheel covers. */
export function personalStarts(date: PersonalDate, off: number): number[] {
  const [year, month, day] = date.d.split('-').map(Number);
  if (date.h) {
    return (date.r ? [1448, 1449] : [year])
      .map((y) => hijriToDay(y, month, day, off))
      .filter((d): d is number => d !== null);
  }
  return date.r ? [2026, 2027].map((y) => Date.UTC(y, month - 1, day) / DAY_MS) : [dayOf(date.d)];
}

export function wheelEvents(state: WheelState, withPersonal = true): WheelEvent[] {
  const [from, to] = viewRange(state.v);
  const all: Omit<WheelEvent, 'no'>[] = EVENTS.map((e) => {
    const moved = e.lunar ? state.off : 0;
    return { name: e.n, start: dayOf(e.s) + moved, end: dayOf(e.e ?? e.s) + moved, category: e.c, note: e.q };
  });
  if (withPersonal) {
    state.p.forEach((p, index) => {
      for (const start of personalStarts(p, state.off)) {
        all.push({ name: p.n, start, end: start + p.l - 1, category: 'p', color: p.c, index });
      }
    });
  }
  return all
    .filter((e) => e.end >= from && e.start <= to)
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .map((e, i) => ({ ...e, no: i + 1 }));
}

export function eventDates(event: Pick<WheelEvent, 'start' | 'end'>, off: number): { gregorian: string; hijri: string } {
  const { start, end } = event;
  if (start === end) {
    return { gregorian: `${weekdayName(start)} ${gregorianText(start)}`, hijri: hijriText(start, off, true) };
  }
  return {
    gregorian: `من ${weekdayName(start)} ${gregorianText(start)} إلى ${weekdayName(end)} ${gregorianText(end)}`,
    hijri: `${hijriText(start, off)} – ${hijriText(end, off, true)}`,
  };
}

/** The dates under the month each one starts in (or the first shown month). */
export function eventsByMonth(events: WheelEvent[], from: number): Array<{ key: string; label: string; events: WheelEvent[] }> {
  const groups: Array<{ key: string; label: string; events: WheelEvent[] }> = [];
  for (const event of events) {
    const at = utc(Math.max(from, event.start));
    const key = `${at.getUTCFullYear()}-${at.getUTCMonth()}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.events.push(event);
    else groups.push({ key, label: SYRIAN_MONTHS_AR[at.getUTCMonth()], events: [event] });
  }
  return groups;
}

/* ---------- Saved state and shared links: untrusted input ---------- */

export const STORAGE_KEY = 'sz-year-wheel';
export const emptyState = (): WheelState => ({ v: 'y', off: 0, p: [] });

/** Truncate by Unicode code points so surrogate pairs (e.g. emojis) are never split. */
export function truncateChars(text: string, max: number, ellipsis = false): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  return ellipsis ? `${chars.slice(0, max - 1).join('')}…` : chars.slice(0, max).join('');
}

export function parsePersonalDate(raw: unknown): PersonalDate | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.n !== 'string' || !p.n.trim() || typeof p.d !== 'string') return null;
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(p.d);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return null;
  const lastDay = p.h
    ? (hijriMonthLength(year, month) ?? 30)
    : new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > lastDay) return null;
  return {
    n: truncateChars(p.n.trim(), MAX_NAME_LENGTH),
    d: p.d,
    h: p.h ? 1 : 0,
    l: Math.min(MAX_LENGTH_DAYS, Math.max(1, Math.trunc(Number(p.l)) || 1)),
    r: p.r ? 1 : 0,
    c: typeof p.c === 'number' && Number.isInteger(p.c) && p.c >= 0 && p.c < PERSONAL_COLORS.length ? p.c : 0,
  };
}

export function parseState(raw: unknown): WheelState {
  const state = emptyState();
  if (!raw || typeof raw !== 'object') return state;
  const x = raw as Record<string, unknown>;
  if (x.v === 's') state.v = 's';
  if (x.off === -1 || x.off === 1) state.off = x.off;
  if (Array.isArray(x.p)) {
    state.p = x.p.slice(0, MAX_PERSONAL_DATES).map(parsePersonalDate).filter((p): p is PersonalDate => p !== null);
  }
  return state;
}

export function encodeState(state: WheelState): string {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Throws on a damaged link. */
export function decodeState(text: string): WheelState {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return parseState(JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))));
}

/** Another wheel's dates added to yours, without repeats. */
export function mergeStates(own: WheelState, shared: WheelState): WheelState {
  const have = new Set(own.p.map((p) => JSON.stringify(p)));
  const added = shared.p.filter((p) => !have.has(JSON.stringify(p)));
  return { ...own, v: shared.v, p: [...own.p, ...added].slice(0, MAX_PERSONAL_DATES) };
}
