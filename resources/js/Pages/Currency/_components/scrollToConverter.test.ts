import { afterEach, describe, expect, it, vi } from 'vitest';
import { scrollToConverter } from './scrollToConverter';

function stubMotion(reduce: boolean) {
    vi.stubGlobal('window', {
        matchMedia: (query: string) => ({ matches: reduce && query === '(prefers-reduced-motion: reduce)' }),
    });
}

describe('scrollToConverter', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('glides the converter to the middle of the screen', () => {
        stubMotion(false);
        const element = { scrollIntoView: vi.fn() };
        scrollToConverter(element as unknown as Element);
        expect(element.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    });

    it('jumps without animation when the visitor asked for less motion', () => {
        stubMotion(true);
        const element = { scrollIntoView: vi.fn() };
        scrollToConverter(element as unknown as Element);
        expect(element.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'center' });
    });

    it('does nothing before the converter is on the page', () => {
        stubMotion(false);
        expect(() => scrollToConverter(null)).not.toThrow();
    });
});
