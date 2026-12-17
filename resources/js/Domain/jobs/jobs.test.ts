import { describe, expect, it } from 'vitest';
import { ABROAD, NO_DEADLINE, REMOTE, UNPLACED, daysBetween, deadlineLabel, daysLeftLabel, jobCountLabel, jobPlaceLabel, jobRegion, tally, type Job } from './jobs';

const workplace = (extra: Partial<Job> = {}) => ({ governorate: null, place: null, country: null, is_remote: false, ...extra });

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
});
