import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GovernmentEra, MinistryHolder, MinistrySummary } from '@/Domain/ministries/types';
import { GovernmentTimeline } from './GovernmentTimeline';

const era = {
    id: 'transitional_2025',
    label_ar: 'الحكومة الانتقالية',
    short_label_ar: 'الانتقالية',
    period_ar: '',
    start_date: '2025-03-29',
    end_date: '2026-05-09',
    summary_ar: '',
    source_url: 'https://example.com',
} as GovernmentEra;

const render = (holder: Partial<MinistryHolder>) =>
    renderToStaticMarkup(
        <GovernmentTimeline
            eras={[era]}
            restructurings={[]}
            ministries={[
                {
                    slug: 'social-affairs',
                    name_ar: 'وزارة الشؤون الاجتماعية',
                    kind: 'ministry',
                    status: 'current',
                    holders: [
                        { name: 'هند قبوات', title: 'وزيرة', era: era.id, start_date: '2025-03-29', end_date: null, ...holder },
                    ],
                } as unknown as MinistrySummary,
            ]}
        />,
    );

describe('GovernmentTimeline', () => {
    it('says "now" only for the person in office', () => {
        expect(render({ is_current: true })).toContain('الآن');

        const replaced = render({ is_current: false });
        expect(replaced).not.toContain('الآن');
        expect(replaced).toContain('غير محدد');
    });

    it('opens on the government in office and keeps the earlier ones in the page', () => {
        const current = { ...era, id: 'current_2026', label_ar: 'التشكيل الحالي', start_date: '2026-05-09', end_date: null } as GovernmentEra;
        const html = renderToStaticMarkup(<GovernmentTimeline eras={[era, current]} ministries={[]} restructurings={[]} />);
        const [earlier, inOffice] = html.split('<li ').slice(1);

        expect(earlier).toContain('الحكومة الانتقالية');
        expect(earlier).toMatch(/^class="[^"]*\bhidden\b/);
        expect(inOffice).toContain('التشكيل الحالي');
        expect(inOffice).not.toMatch(/^class="[^"]*\bhidden\b/);
    });
});
