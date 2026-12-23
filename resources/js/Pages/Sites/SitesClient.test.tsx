import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import SitesClient from './SitesClient';
import type { Website } from './types';

// The dialog needs a live Inertia page; the cards do not.
vi.mock('@/Domain/suggestions/DirectorySuggestionDialog', () => ({ default: () => null }));

const site: Website = {
    id: '1',
    name: 'موقع تجريبي',
    url: 'https://example.com/',
    type: 'شركة',
    description: 'وصف قصير',
};

const linksTo = (html: string, href: string) =>
    [...html.matchAll(/<a [^>]*>.*?<\/a>/g)].map(([link]) => link).filter((link) => link.includes(`href="${href}"`));

describe('SitesClient cards', () => {
    it('opens the site from its icon as well as its name', () => {
        const [icon, name, ...rest] = linksTo(renderToStaticMarkup(<SitesClient initialWebsites={[site]} />), site.url);

        expect(icon).toContain('<img');
        expect(icon).toContain('target="_blank"');
        expect(icon).toContain('rel="noopener noreferrer"');
        expect(name).toContain(site.name);
        expect(rest).toEqual([]);
    });

    it('keeps the icon link out of the tab order and away from screen readers', () => {
        const [icon, name] = linksTo(renderToStaticMarkup(<SitesClient initialWebsites={[site]} />), site.url);

        expect(icon).toMatch(/^<a [^>]*tabindex="-1"[^>]*aria-hidden="true"/i);
        expect(name).not.toMatch(/tabindex|aria-hidden/i);
    });

    it('links nothing when the address is not a web address', () => {
        const html = renderToStaticMarkup(<SitesClient initialWebsites={[{ ...site, url: 'javascript:alert(1)' }]} />);

        expect(html).toContain(site.name);
        expect(html).not.toContain('target="_blank"');
        expect(html).not.toContain('javascript:');
    });
});
