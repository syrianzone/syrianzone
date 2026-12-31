import { describe, expect, it } from 'vitest';
import {
    ABROAD,
    NO_DEADLINE,
    REMOTE,
    UNPLACED,
    daysBetween,
    deadlineLabel,
    daysLeftLabel,
    governorateCountLabel,
    groupJobs,
    jobCountLabel,
    jobPlaceLabel,
    jobRegion,
    locationCountLabel,
    openingsLabel,
    tally,
    type Job,
} from './jobs';

const workplace = (extra: Partial<Job> = {}) => ({ governorate: null, place: null, country: null, is_remote: false, ...extra });

const sampleJob = (extra: Partial<Job> = {}): Job => ({
    slug: 'moad-1',
    title: 'محاسب إدارة',
    organization: 'وزارة المالية',
    org_type: 'government',
    unit: null,
    field: 'finance',
    employment_type: null,
    governorate: 'damascus',
    place: null,
    country: null,
    is_remote: false,
    vacancies: null,
    url: 'https://moad.gov.sy/recruitment/jobs/MD1',
    posted_at: null,
    deadline: '2026-12-20',
    ...extra,
});

describe('jobs', () => {
    it('counts a job in one region only', () => {
        expect(jobRegion(workplace({ is_remote: true, governorate: 'homs' }))).toBe(REMOTE);
        expect(jobRegion(workplace({ country: 'بلجيكا' }))).toBe(ABROAD);
        expect(jobRegion(workplace({ governorate: 'homs' }))).toBe('homs');
        expect(jobRegion(workplace())).toBe(UNPLACED);
    });

    it('names the place once', () => {
        expect(jobPlaceLabel(workplace({ governorate: 'aleppo', place: 'الشيخ نجار' }))).toBe('حلب، الشيخ نجار');
        expect(jobPlaceLabel(workplace({ governorate: 'aleppo', place: 'حلب - الشيخ نجار' }))).toBe('حلب - الشيخ نجار');
        expect(jobPlaceLabel(workplace({ country: 'بلجيكا', place: 'بروكسل' }))).toBe('بلجيكا، بروكسل');
        expect(jobPlaceLabel(workplace())).toBeNull();
    });

    it('counts calendar days across months and years', () => {
        expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
        expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
    });

    it('agrees with Arabic number grammar', () => {
        expect([0, 1, 2, 9, 11].map(daysLeftLabel)).toEqual(['يغلق اليوم', 'يغلق غداً', 'يبقى يومان', 'يبقى 9 أيام', 'يبقى 11 يوماً']);
        expect([0, 1, 2, 3, 11, 67, 103].map(jobCountLabel)).toEqual([
            'لا وظائف', 'وظيفة واحدة', 'وظيفتان', '3 وظائف', '11 وظيفة', '67 وظيفة', '103 وظائف',
        ]);
    });

    it('names a closing day with the time left', () => {
        const label = (deadline: string) => deadlineLabel(deadline, '2026-12-17');
        expect(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2027-01-06', NO_DEADLINE].map(label)).toEqual([
            '17 كانون الأول، اليوم', '18 كانون الأول، غداً', '19 كانون الأول، بعد يومين', '20 كانون الأول، بعد 3 أيام',
            '6 كانون الثاني، بعد 20 يوماً', 'بلا موعد معلن',
        ]);
    });

    it('tallies by key, most first, and skips jobs without one', () => {
        const jobs = ['2026-12-19', null, '2026-12-20', '2026-12-20'].map((deadline) => ({ deadline }) as Job);
        expect(tally(jobs, (job) => job.deadline)).toEqual([{ key: '2026-12-20', count: 2 }, { key: '2026-12-19', count: 1 }]);
    });

    it('groups identical multi-governorate postings into one card while preserving order', () => {
        const groups = groupJobs([
            sampleJob({ slug: 'moad-raqqa', governorate: 'raqqa', url: 'https://moad.gov.sy/recruitment/jobs/1' }),
            sampleJob({ slug: 'ssf-1', title: 'مدقق داخلي', organization: 'الصندوق السيادي السوري', governorate: 'damascus' }),
            sampleJob({ slug: 'moad-aleppo', governorate: 'aleppo', url: 'https://moad.gov.sy/recruitment/jobs/2' }),
        ]);

        expect(groups).toHaveLength(2);
        expect(groups[0].primary.slug).toBe('moad-raqqa');
        expect(groups[0].variants.map((j) => j.governorate)).toEqual(['raqqa', 'aleppo']);
        expect(groups[1].variants).toHaveLength(1);
        expect([1, 2, 3, 10, 14].map(governorateCountLabel)).toEqual([
            'محافظة واحدة', 'محافظتان', '3 محافظات', '10 محافظات', '14 محافظة',
        ]);
        expect([1, 2, 3, 10, 14].map(locationCountLabel)).toEqual([
            'موقع واحد', 'موقعان', '3 مواقع', '10 مواقع', '14 موقعاً',
        ]);
    });

    it('adds up the vacancies of a job announced in several governorates', () => {
        const label = (...vacancies: (number | null)[]) => openingsLabel(groupJobs(vacancies.map((count) => sampleJob({ vacancies: count }))));

        expect(label(79, 41, 35)).toBe('وظيفة واحدة في 3 إعلانات (155 شاغراً)');
        // An announcement without a number is unknown, not zero and not one.
        expect(label(79, 41, null)).toBe('وظيفة واحدة في 3 إعلانات (120 شاغراً على الأقل)');
        expect(label(null, null)).toBe('وظيفة واحدة في إعلانين');
    });

    it('never calls announcements vacancies', () => {
        const label = (jobs: number, announcementsEach: number, vacancies: number | null) =>
            openingsLabel(
                groupJobs(
                    Array.from({ length: jobs * announcementsEach }, (_, i) => sampleJob({ title: `وظيفة ${i % jobs}`, vacancies })),
                ),
            );

        expect(label(0, 0, null)).toBe('لا وظائف');
        expect(label(5, 1, null)).toBe('5 وظائف');
        expect(label(1, 1, 1)).toBe('وظيفة واحدة (شاغر واحد)');
        expect(label(1, 1, 2)).toBe('وظيفة واحدة (شاغران)');
        expect(label(4, 1, 2)).toBe('4 وظائف (8 شواغر)');
        expect(label(50, 2, 1)).toBe('50 وظيفة في 100 إعلان (100 شاغر)');
        expect(label(285, 2, 3)).toBe('285 وظيفة في 570 إعلاناً (1710 شواغر)');
    });
});
