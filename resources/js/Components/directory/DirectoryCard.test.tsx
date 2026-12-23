import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DirectoryCard } from './DirectoryCard';

const LONG = 'النافذة الإلكترونية الرسمية لوزارة الاقتصاد والصناعة، لتقديم الشكاوى ومتابعة المعاملات والاطلاع على القرارات والتعاميم الصادرة.';

describe('DirectoryCard', () => {
    it('shows the whole title and description, never cut', () => {
        const html = renderToStaticMarkup(
            <DirectoryCard media={<img src="/a.png" alt="" />} title="وزارة الاقتصاد والصناعة في الجمهورية العربية السورية" description={LONG} />,
        );
        expect(html).toContain(LONG);
        expect(html).not.toMatch(/line-clamp|truncate/);
    });

    it('names the entry with the requested heading level, language and direction', () => {
        const html = renderToStaticMarkup(
            <DirectoryCard as="h3" lang="en" dir="ltr" media={null} title="Ministry of Health" description="Official accounts" />,
        );
        expect(html).toMatch(/<h3 lang="en" dir="ltr"/);
        expect(html).toMatch(/<p lang="en" dir="ltr"/);
    });

    it('leaves out the parts an entry does not have', () => {
        const html = renderToStaticMarkup(<DirectoryCard media={null} title="تطبيق" />);
        expect(html).not.toContain('<p');
        expect(html).not.toContain('<button');
        expect(html).not.toContain('border-t');
    });

    it('offers the edit actions by name', () => {
        const html = renderToStaticMarkup(
            <DirectoryCard
                media={null}
                title="شام كاش"
                onSuggestEdit={vi.fn()}
                suggestLabel="اقتراح تعديل — شام كاش"
                editHref="/admin/govapps?edit=1"
                editLabel="تعديل شام كاش في لوحة التحكم"
            />,
        );
        expect(html).toContain('aria-label="اقتراح تعديل — شام كاش"');
        expect(html).toMatch(/<a href="\/admin\/govapps\?edit=1"[^>]*aria-label="تعديل شام كاش في لوحة التحكم"/);
    });
});
