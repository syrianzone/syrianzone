import { describe, expect, it } from 'vitest';

import { SITE_LINKS } from '@/Lib/siteLinks';
import { siteModuleMatches } from './GlobalSearch';

const found = (query: string): Array<string | undefined> =>
    SITE_LINKS.filter((link) => siteModuleMatches(query, link)).map((link) => link.id);

describe('command palette: site tools', () => {
    it('finds a tool by its Arabic title', () => {
        expect(found('محول الليرة')).toContain('currency');
    });

    it('finds tools by English words people type', () => {
        expect(found('dollar')).toContain('currency');
        expect(found('Emergency')).toContain('phonebook');
        expect(found('border')).toContain('crossings');
        expect(found('prayer times')).toContain('muslim');
        expect(found('passport')).toContain('abroad');
    });

    it('finds tools by everyday Arabic words that are not in their titles', () => {
        expect(found('دولار')).toContain('currency');
        expect(found('وظائف')).toContain('jobs');
        expect(found('جواز')).toContain('abroad');
        expect(found('برلمان')).toContain('house');
        expect(found('إسعاف')).toContain('phonebook');
        expect(found('اذان')).toContain('muslim');
        expect(found('سرفيس')).toContain('transit');
    });

    it('finds a tool by Arabic-Indic digits in its text', () => {
        expect(found('٢٠٢٦')).toContain('house');
    });
});
