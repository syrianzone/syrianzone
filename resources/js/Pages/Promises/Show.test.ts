import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import PromiseShow from './Show';
import type { PromiseDetailData } from '@/Domain/promises/types';

vi.mock('@inertiajs/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@inertiajs/react')>();
    return {
        ...actual,
        Head: ({ children }: any) => createElement('head', null, children),
        Link: ({ children, href, ...props }: any) => createElement('a', { href, ...props }, children),
        usePage: () => ({ component: 'Promises/Show', url: '/promises/42', props: { auth: {}, seo: {} } }),
        router: { remember: vi.fn(), visit: vi.fn(), post: vi.fn() },
    };
});

describe('PromiseShow component', () => {
    const baseDetail: PromiseDetailData = {
        id: 'p-1',
        number: 42,
        title: 'بناء 1000 وحدة سكنية',
        summary: 'مشروع سكني للعائلات المتضررة',
        quote: 'سننجز ألف وحدة سكنية قبل نهاية عام 2026',
        quoteIsVerbatim: true,
        statementDate: '2025-01-01',
        statementVenue: 'official_statement',
        deadlineDate: '2026-12-31',
        deadlineWording: 'نهاية 2026',
        deadlineReasoning: 'اعتمدنا 31 كانون الأول 2026 كآخر يوم في العام المذكور.',
        speaker: { id: 's-1', name: 'وزير الإسكان', title: 'وزير الإسكان والتعمير', image: null },
        institution: { id: 'i-1', name: 'وزارة الإسكان' },
        sector: { id: 'sec-1', label: 'الإسكان', icon: 'house' },
        isNational: true,
        governorates: [],
        governorateNames: [],
        speakerXHandle: 'housing_min',
        tags: ['إسكان', 'إعمار'],
        status: 'in_progress',
        state: 'in_progress',
        daysLeft: 300,
        daysSince: 100,
        counter: { mode: 'left', value: 300 },
        keptLate: false,
        resolvedAt: null,
        target: null,
        sources: [
            {
                id: 1,
                url: 'https://example.com/source1',
                outlet: 'وكالة سانا',
                type: 'official_statement',
                publishedDate: '2025-01-01',
                language: 'ar',
                archiveUrl: null,
                screenshotUrl: null,
                videoTimestamp: null,
                isPrimary: true,
            },
        ],
        updates: [],
        restates: null,
        restatedBy: null,
        votes: { yes: 10, no: 2 },
        votingOpen: true,
        publishedAt: '2025-01-02',
        updatedAt: '2025-01-02',
    };

    it('credits the quote without a place when the venue is unknown', () => {
        const render = (statementVenue: string) => renderToStaticMarkup(createElement(PromiseShow, { promise: { ...baseDetail, statementVenue } }));

        expect(render('official_statement')).toContain('وزير الإسكان · بيان رسمي · 1 كانون الثاني 2025');
        expect(render('other')).toContain('وزير الإسكان · 1 كانون الثاني 2025');
    });

    it('renders original deadline note when postponedCount > 0 and originalDeadlineDate is present', () => {
        const promiseWithPostponement: PromiseDetailData = {
            ...baseDetail,
            originalDeadlineDate: '2025-12-31',
            originalDeadlineWording: 'نهاية 2025',
            postponedCount: 1,
        };

        const html = renderToStaticMarkup(createElement(PromiseShow, { promise: promiseWithPostponement }));

        expect(html).toContain('الموعد الأصلي قبل التأجيل');
        expect(html).toContain('31 كانون الأول 2025');
        expect(html).toContain('«نهاية 2025»');
        expect(html).toContain('تأجّل مرة واحدة');
    });

    it('renders plural postponement text for multiple delays', () => {
        const promiseMultipleDelays: PromiseDetailData = {
            ...baseDetail,
            originalDeadlineDate: '2025-06-30',
            originalDeadlineWording: null,
            postponedCount: 3,
        };

        const html = renderToStaticMarkup(createElement(PromiseShow, { promise: promiseMultipleDelays }));

        expect(html).toContain('الموعد الأصلي قبل التأجيل');
        expect(html).toContain('تأجّل 3 مرات');
    });

    it('renders related promises card when relatedPromises array is provided', () => {
        const promiseWithRelated: PromiseDetailData = {
            ...baseDetail,
            relatedPromises: [
                {
                    number: 101,
                    title: 'ترميم البنية التحتية للمدينة',
                    state: 'fulfilled',
                    speakerName: 'محافظ المدينة',
                    statementDate: '2024-05-01',
                    deadlineDate: '2025-01-01',
                },
                {
                    number: 102,
                    title: 'تأهيل شبكة المياه',
                    state: 'in_progress',
                    speakerName: 'مدير مؤسسة المياه',
                    statementDate: '2024-08-10',
                    deadlineDate: null,
                },
            ],
        };

        const html = renderToStaticMarkup(createElement(PromiseShow, { promise: promiseWithRelated }));

        expect(html).toContain('وعود مرتبطة بهذا الملف (2)');
        expect(html).toContain('الوعد رقم 101 — ترميم البنية التحتية للمدينة');
        expect(html).toContain('href="/promises/101"');
        expect(html).toContain('محافظ المدينة');
        expect(html).toContain('الموعد 1 كانون الثاني 2025');

        expect(html).toContain('الوعد رقم 102 — تأهيل شبكة المياه');
        expect(html).toContain('href="/promises/102"');
        expect(html).toContain('مدير مؤسسة المياه');
    });

    it('does not render related promises card when relatedPromises is empty or missing', () => {
        const html = renderToStaticMarkup(createElement(PromiseShow, { promise: baseDetail }));
        expect(html).not.toContain('وعود مرتبطة بهذا الملف');
    });

    it('puts the countdown before the text of the promise, and the vote after its sources', () => {
        const html = renderToStaticMarkup(createElement(PromiseShow, { promise: baseDetail }));
        const order = ['aria-label="العداد"', 'نص الوعد', 'المصادر (1)', 'aria-label="التفاعل"'].map((part) => html.indexOf(part));

        expect(order).not.toContain(-1);
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    /** The countdown card as text; the sentence in it is for screen readers, the rest is the drawn line. */
    const countdownCard = (promise: PromiseDetailData) => {
        const html = renderToStaticMarkup(createElement(PromiseShow, { promise }));
        const card = html.slice(html.indexOf('aria-label="العداد"'));
        return card.slice(card.indexOf('>') + 1, card.indexOf('</section>')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    };

    it('draws an open promise from its launch, through today, to its deadline', () => {
        expect(countdownCard(baseDetail)).toMatch(/أُطلق في 1 كانون الثاني 2025 · الموعد 31 كانون الأول 2026 اليوم أُطلق 1 كانون الثاني 2025 الموعد 31 كانون الأول 2026$/);
    });

    it('puts the deadline before today once a promise is late', () => {
        const late: PromiseDetailData = { ...baseDetail, state: 'overdue', counter: { mode: 'overdue', value: 20 } };
        expect(countdownCard(late)).toMatch(/الموعد 31 كانون الأول 2026 أُطلق 1 كانون الثاني 2025 اليوم$/);
    });

    it.each<[string, Partial<PromiseDetailData>, RegExp]>([
        ['early', { state: 'broken', counter: { mode: 'early', value: 30 }, resolvedAt: '2026-12-01' }, /لم يتحقق 1 كانون الأول 2026 أُطلق 1 كانون الثاني 2025 الموعد 31 كانون الأول 2026$/],
        ['late', { state: 'fulfilled', counter: { mode: 'late', value: 5 }, resolvedAt: '2027-01-05' }, /الموعد 31 كانون الأول 2026 أُطلق 1 كانون الثاني 2025 تحقق 5 كانون الثاني 2027$/],
        ['on the day', { state: 'broken', counter: { mode: 'ontime', value: null }, resolvedAt: '2026-12-31' }, /أُطلق 1 كانون الثاني 2025 لم يتحقق في يوم الموعد 31 كانون الأول 2026$/],
    ])('shows the verdict and its date when it came %s', (_when, verdict, expected) => {
        const text = countdownCard({ ...baseDetail, ...verdict });
        expect(text).toMatch(expected);
        expect(text).not.toContain('اليوم');
    });

    it('marks the end of the line as the deadline while time is left, and as today once late', () => {
        const markAtTheEnd = (promise: PromiseDetailData) =>
            /inset-inline-start:100%"><span[^>]*class="([^"]*)"/.exec(renderToStaticMarkup(createElement(PromiseShow, { promise })))?.[1];

        expect(markAtTheEnd(baseDetail)).toContain('border-sz-orbit');
        expect(markAtTheEnd({ ...baseDetail, state: 'overdue', counter: { mode: 'overdue', value: 20 } })).toContain('bg-sz-node');
    });

    it('says the deadline is today on the day itself', () => {
        expect(countdownCard({ ...baseDetail, counter: { mode: 'today', value: 0 } })).toMatch(/الموعد اليوم 31 كانون الأول 2026$/);
    });

    it('keeps the plain sentence when there is no deadline to draw', () => {
        const open: PromiseDetailData = { ...baseDetail, deadlineDate: null, counter: { mode: 'since', value: 100 } };
        expect(countdownCard(open)).toMatch(/منذ إطلاق الوعد أُطلق في 1 كانون الثاني 2025$/);
    });
});
