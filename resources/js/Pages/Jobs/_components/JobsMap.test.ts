import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { regionLabel } from '@/Domain/jobs/jobs';
import { JobsMap } from './JobsMap';

const REGIONS = [{ key: 'aleppo', count: 3 }, { key: 'homs', count: 2 }, { key: 'hama', count: 1 }];

function offered(counts: [string, number][], selected: string[] = []) {
    const html = renderToStaticMarkup(createElement(JobsMap, { regions: REGIONS, counts: new Map(counts), selected, onSelect: () => {} }));
    const [drawing, chips] = html.split('role="group"');
    return {
        drawn: REGIONS.filter(({ key }) => new RegExp(`data-region="${key}" class="[^"]*cursor-pointer`).test(drawing)).map(({ key }) => key),
        listed: REGIONS.filter(({ key }) => chips.includes(regionLabel(key))).map(({ key }) => key),
    };
}

describe('the map of the jobs', () => {
    it('offers the same places on the drawing and under it', () => {
        expect(offered([['aleppo', 3], ['homs', 2], ['hama', 1]])).toEqual({ drawn: ['aleppo', 'homs', 'hama'], listed: ['aleppo', 'homs', 'hama'] });
        expect(offered([['homs', 1]])).toEqual({ drawn: ['homs'], listed: ['homs'] });
    });

    it('keeps a chosen place within reach when the other filters empty it', () => {
        expect(offered([['homs', 1]], ['aleppo'])).toEqual({ drawn: ['aleppo', 'homs'], listed: ['aleppo', 'homs'] });
    });
});
