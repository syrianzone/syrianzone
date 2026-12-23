import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CompassApp from './CompassApp';

describe('CompassApp', () => {
  it('stops a scroll to the quiz below the 65 px sticky site header', () => {
    const html = renderToStaticMarkup(<CompassApp isLoggedIn={false} figures={[]} personas={[]} />);
    const root = html.match(/^<div class="([^"]*)"/);

    expect(root).not.toBeNull();
    // scroll-mt-20 is 80 px: the header plus a little air above the question counter.
    expect(root![1].split(' ')).toContain('scroll-mt-20');
  });
});
