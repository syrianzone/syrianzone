import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClientHintsProvider, clientHintsFrom, DEFAULT_CLIENT_HINTS, type ClientHints } from '@/Lib/clientHints';
import { useIsMac } from '@/Lib/platform';
import { useColorScheme, useThemeId, useThemePreference } from '@/Lib/theme';
import { useFontPreference } from '@/Lib/font';
import { useIsMobile } from '@/Lib/useIsMobile';

// The server render (and the hydrating render, which uses the same server
// snapshot) must show what the request said the browser has, not a fixed guess:
// a fixed guess is what made "Ctrl K" turn into "⌘ K" right after load.
function Probe() {
    return (
        <p>
            {[
                useIsMac() ? '⌘ K' : 'Ctrl K',
                useThemePreference(),
                useThemeId(),
                useColorScheme(),
                useFontPreference(),
                useIsMobile() ? 'narrow' : 'wide',
            ].join('|')}
        </p>
    );
}

function renderWith(hints?: Partial<ClientHints>): string[] {
    const tree = hints ? (
        <ClientHintsProvider value={{ ...DEFAULT_CLIENT_HINTS, ...hints }}>
            <Probe />
        </ClientHintsProvider>
    ) : (
        <Probe />
    );
    return renderToString(tree).replace(/<\/?p>/g, '').split('|');
}

describe('client hints as the server snapshot', () => {
    it('falls back to the old guesses without hints', () => {
        expect(renderWith()).toEqual(['Ctrl K', 'system', 'nili', 'light', 'ibm-plex', 'wide']);
    });

    it('renders the platform, theme, font and viewport the request reported', () => {
        expect(renderWith({ platform: 'mac', theme: 'basalt', font: 'system', mobile: true })).toEqual([
            '⌘ K',
            'basalt',
            'basalt',
            'dark',
            'system',
            'narrow',
        ]);
    });

    it('keeps the light default for the applied theme under the system preference', () => {
        expect(renderWith({ theme: 'system' }).slice(1, 4)).toEqual(['system', 'nili', 'light']);
    });

    it('ignores an unknown theme or font for the applied values', () => {
        expect(renderWith({ theme: 'nope', font: 'comic-sans' }).slice(2, 5)).toEqual(['nili', 'light', 'ibm-plex']);
    });
});

describe('clientHintsFrom', () => {
    it('reads the `client` page prop over the defaults', () => {
        expect(clientHintsFrom({ client: { platform: 'mac' } })).toEqual({ ...DEFAULT_CLIENT_HINTS, platform: 'mac' });
    });

    it('returns the defaults when the prop is missing', () => {
        expect(clientHintsFrom({})).toBe(DEFAULT_CLIENT_HINTS);
        expect(clientHintsFrom(undefined)).toBe(DEFAULT_CLIENT_HINTS);
    });
});
