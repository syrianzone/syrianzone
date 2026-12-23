import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HandoverStrip from './HandoverStrip';
import type { GovtMovementItem } from './types';

const before = { official_slug: 'before', official_name_ar: 'سامر الأول' };
const after = { official_slug: 'after', official_name_ar: 'ليلى الثالثة' };

function render(neighbours: Pick<GovtMovementItem, 'predecessor' | 'successor'>): string {
    const movement = { official_name_ar: 'هند قبوات', official_portrait_url: null, ...neighbours };
    return renderToStaticMarkup(
        createElement(HandoverStrip, { movement: movement as GovtMovementItem, portraits: new Map() }),
    );
}

describe('HandoverStrip', () => {
    it('stands the official between the predecessor and the successor', () => {
        const html = render({ predecessor: before, successor: after });
        const order = ['href="/govtcvs/before"', 'border-primary', 'href="/govtcvs/after"'].map((part) => html.indexOf(part));

        expect(order).not.toContain(-1);
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('shows only the neighbour that is known', () => {
        const html = render({ predecessor: null, successor: after });

        expect(html).toContain('الخلف');
        expect(html).not.toContain('السلف');
        expect(html).not.toContain('border-primary');
    });

    it('renders nothing when neither neighbour is known', () => {
        expect(render({ predecessor: null, successor: null })).toBe('');
    });
});
