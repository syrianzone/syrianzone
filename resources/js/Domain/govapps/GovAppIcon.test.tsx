import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GovAppIcon from './GovAppIcon';
import { DEFAULT_GOVAPP_ICON, govAppIconSrc } from './media';

const OWN_ICON = 'https://media.example/govapps/civic/icon.webp';

describe('govAppIconSrc', () => {
    it('tries the app icon, then the default icon, then gives up', () => {
        expect(govAppIconSrc(OWN_ICON, 0)).toBe(OWN_ICON);
        expect(govAppIconSrc(OWN_ICON, 1)).toBe(DEFAULT_GOVAPP_ICON);
        expect(govAppIconSrc(OWN_ICON, 2)).toBeNull();
    });

    it('tries the default icon once when the app has no icon', () => {
        expect(govAppIconSrc(null, 0)).toBe(DEFAULT_GOVAPP_ICON);
        expect(govAppIconSrc(undefined, 0)).toBe(DEFAULT_GOVAPP_ICON);
        expect(govAppIconSrc('', 0)).toBe(DEFAULT_GOVAPP_ICON);
        expect(govAppIconSrc(null, 1)).toBeNull();
    });

    it('does not request the default icon twice when it is the app icon', () => {
        expect(govAppIconSrc(DEFAULT_GOVAPP_ICON, 0)).toBe(DEFAULT_GOVAPP_ICON);
        expect(govAppIconSrc(DEFAULT_GOVAPP_ICON, 1)).toBeNull();
    });

    it('never retries a failed address: it ends after a few failures', () => {
        for (const icon of [OWN_ICON, null, DEFAULT_GOVAPP_ICON]) {
            let previous: string | null = null;
            let failures = 0;
            for (let src = govAppIconSrc(icon, failures); src !== null; src = govAppIconSrc(icon, ++failures)) {
                expect(src).not.toBe(previous);
                previous = src;
            }
            expect(failures).toBeLessThanOrEqual(2);
        }
    });
});

describe('GovAppIcon', () => {
    it('renders the app icon first, decorative by default', () => {
        const html = renderToStaticMarkup(<GovAppIcon icon={OWN_ICON} className="h-full w-full" />);

        expect(html).toContain(`src="${OWN_ICON}"`);
        expect(html).toContain('alt=""');
        expect(html).toContain('class="h-full w-full"');
    });

    it('renders the default icon when the app has none', () => {
        const html = renderToStaticMarkup(<GovAppIcon icon={null} />);

        expect(html).toContain(`src="${DEFAULT_GOVAPP_ICON}"`);
    });

    it('passes the alt text through when the icon names the app', () => {
        const html = renderToStaticMarkup(<GovAppIcon icon={OWN_ICON} alt="سجل مدني" />);

        expect(html).toContain('alt="سجل مدني"');
    });
});
