import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TimeseriesChart } from './TimeseriesChart';

describe('the leaderboard chart', () => {
    it('writes its days as the site does, with the month in words', () => {
        const point = (date: string) => ({ date, votes: 3, score: 12 });
        const html = renderToStaticMarkup(createElement(TimeseriesChart, {
            title: 'التقدم',
            candidates: [{ candidateId: 'a', name: 'الأول' }],
            history: { a: [point('2026-12-05'), point('2026-12-25')] },
        }));
        // The table for screen readers carries the same dates as the axis.
        expect([...html.matchAll(/<th scope="row">([^<]*)</g)].map(([, day]) => day)).toEqual(['5 كانون الأول 2026', '25 كانون الأول 2026']);
    });
});
