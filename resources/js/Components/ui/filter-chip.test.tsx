import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilterChip } from './filter-chip';

describe('FilterChip', () => {
    // docs/guidelines/accessibility.md, "Touch targets".
    it('is at least 36 px tall, also where a page asks for less', () => {
        const html = renderToStaticMarkup(<FilterChip className="h-7 px-2">الكل</FilterChip>);

        expect(/class="([^"]*)"/.exec(html)![1].split(' ')).toContain('min-h-9');
    });
});
