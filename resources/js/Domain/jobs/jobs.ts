import { governorateById } from '@/Domain/geography/governorates';
import { normalizeArabic } from '@/Lib/arabic';
import { formatArabicCount } from '@/Lib/arabicCount';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';

/** One open job as `JobDirectory` publishes it. Dates are Syrian calendar days. */
export interface Job {
    slug: string;
    title: string;
    organization: string;
    org_type: string;
    /** Department, embassy or directorate inside the organisation. */
    unit: string | null;
    field: string;
    employment_type: string | null;
    governorate: string | null;
    place: string | null;
    country: string | null;
    is_remote: boolean;
    /** How many people the announcement asks for; null when it does not say. */
    vacancies: number | null;
    url: string;
    /** Direct official Telegram/channel post URL when `url` is an aggregator archive page (e.g. Jard). */
    official_url?: string | null;
    /** Aggregator attribution label (e.g. «جَرد (jard.chat)») when synced via a partner hub. */
    via?: string | null;
    posted_at: string | null;
    /** Last day to apply; null while the job is open until filled. */
    deadline: string | null;
}

/** An official job page the daily check cannot read, listed as a link. */
export interface JobPortal {
    name: string;
    org_type: string;
    url: string;
}

/** The two places on the map that are not governorates, and the unknown one. */
export const REMOTE = 'remote';
export const ABROAD = 'abroad';
export const UNPLACED = 'unplaced';

type Workplace = Pick<Job, 'governorate' | 'place' | 'country' | 'is_remote'>;

/** Where a job counts on the map: a governorate id, or one of the buckets above. */
export function jobRegion(job: Workplace): string {
    if (job.is_remote) return REMOTE;
    if (job.country) return ABROAD;
    return job.governorate ?? UNPLACED;
}

export function regionLabel(region: string): string {
    if (region === REMOTE) return 'عن بُعد';
    if (region === ABROAD) return 'خارج سوريا';
    if (region === UNPLACED) return 'متعدد أو غير محدد';
    return governorateById(region)?.nameAr ?? region;
}

/** «حلب، الشيخ نجار», «بلجيكا، بروكسل», «عن بُعد»; null when the page names no place. */
export function jobPlaceLabel(job: Workplace): string | null {
    if (job.is_remote) return regionLabel(REMOTE);
    const region = job.country ?? (job.governorate ? regionLabel(job.governorate) : null);
    if (!region) return job.place;
    if (!job.place) return region;
    // Some pages already write the governorate first: «حلب - الشيخ نجار».
    return normalizeArabic(job.place).startsWith(normalizeArabic(region)) ? job.place : `${region}، ${job.place}`;
}

const DAY_MS = 86_400_000;

/** Whole days from one calendar day to another, whatever the host's time zone. */
export function daysBetween(from: string, to: string): number {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function dayAndMonth(date: string): { day: number; month: string } {
    const [, month, day] = date.split('-').map(Number);
    return { day, month: SYRIAN_MONTHS_AR[month - 1] };
}

/** «يغلق اليوم», «يبقى يومان», «يبقى 9 أيام»: how long a reader has to apply. */
export function daysLeftLabel(days: number): string {
    if (days <= 0) return 'يغلق اليوم';
    if (days === 1) return 'يغلق غداً';
    if (days === 2) return 'يبقى يومان';
    return days <= 10 ? `يبقى ${days} أيام` : `يبقى ${days} يوماً`;
}

/** The filter key of jobs that stay open until filled. */
export const NO_DEADLINE = 'none';

/** A closing day as a filter option: «19 كانون الأول، بعد يومين». */
export function deadlineLabel(deadline: string, today: string): string {
    if (deadline === NO_DEADLINE) return 'بلا موعد معلن';
    const { day, month } = dayAndMonth(deadline);
    const days = daysBetween(today, deadline);
    const when =
        days <= 0 ? 'اليوم' : days === 1 ? 'غداً' : days === 2 ? 'بعد يومين' : days <= 10 ? `بعد ${days} أيام` : `بعد ${days} يوماً`;
    return `${day} ${month}، ${when}`;
}

export function jobCountLabel(count: number): string {
    if (count === 0) return 'لا وظائف';
    if (count === 1) return 'وظيفة واحدة';
    if (count === 2) return 'وظيفتان';
    const rest = count % 100;
    return rest >= 3 && rest <= 10 ? `${count} وظائف` : `${count} وظيفة`;
}

export function governorateCountLabel(count: number): string {
    if (count === 1) return 'محافظة واحدة';
    if (count === 2) return 'محافظتان';
    const rest = count % 100;
    return rest >= 3 && rest <= 10 ? `${count} محافظات` : `${count} محافظة`;
}

export function locationCountLabel(count: number): string {
    if (count === 1) return 'موقع واحد';
    if (count === 2) return 'موقعان';
    const rest = count % 100;
    return rest >= 3 && rest <= 10 ? `${count} مواقع` : `${count} موقعاً`;
}

export interface JobGroup {
    key: string;
    primary: Job;
    variants: Job[];
}

/**
 * Groups identical openings published once per governorate (e.g. MOAD's
 * 14-governorate postings) into one card while preserving every posting's own
 * application link and first-seen sort order.
 */
export function groupJobs(jobs: readonly Job[]): JobGroup[] {
    const groups: JobGroup[] = [];
    const byKey = new Map<string, JobGroup>();

    for (const job of jobs) {
        const key = [
            normalizeArabic(job.organization),
            normalizeArabic(job.unit ?? ''),
            normalizeArabic(job.title),
            job.field,
            job.employment_type ?? '',
            job.deadline ?? '',
        ].join('|');

        const existing = byKey.get(key);
        if (existing) {
            existing.variants.push(job);
            continue;
        }

        const group: JobGroup = { key: `${job.slug}`, primary: job, variants: [job] };
        byKey.set(key, group);
        groups.push(group);
    }

    return groups;
}

const ANNOUNCEMENTS = { one: 'إعلان واحد', two: 'إعلانين', few: 'إعلانات', many: 'إعلاناً', hundred: 'إعلان' };
const VACANCIES = { one: 'شاغر واحد', two: 'شاغران', few: 'شواغر', many: 'شاغراً', hundred: 'شاغر' };

/**
 * «285 وظيفة في 627 إعلاناً (7673 شاغراً على الأقل)». A job is announced once
 * per governorate, each with its own number of vacancies; «على الأقل» says that
 * some announcements give none.
 */
export function openingsLabel(groups: readonly JobGroup[]): string {
    const announcements = groups.flatMap((group) => group.variants);
    const stated = announcements.map((job) => job.vacancies).filter((count) => count !== null);
    const vacancies = stated.reduce((sum, count) => sum + count, 0);

    return [
        jobCountLabel(groups.length),
        announcements.length > groups.length && `في ${formatArabicCount(announcements.length, ANNOUNCEMENTS)}`,
        stated.length > 0 &&
            `(${formatArabicCount(vacancies, VACANCIES)}${stated.length < announcements.length ? ' على الأقل' : ''})`,
    ]
        .filter(Boolean)
        .join(' ');
}

/** The Latin titles some companies publish read left to right. */
export function isLatinText(text: string): boolean {
    return !/[؀-ۿ]/.test(text);
}

export interface Tally {
    key: string;
    count: number;
}

/** How many jobs share each key, most first. */
export function tally(jobs: readonly Job[], keyOf: (job: Job) => string | null): Tally[] {
    const counts = new Map<string, number>();
    for (const job of jobs) {
        const key = keyOf(job);
        if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}
