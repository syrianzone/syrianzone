import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CompassApp from './CompassApp';
import CompassResult from './CompassResult';

describe('CompassApp', () => {
  it('stops a scroll to the quiz below the 65 px sticky site header', () => {
    const html = renderToStaticMarkup(<CompassApp isLoggedIn={false} figures={[]} personas={[]} />);
    const root = html.match(/^<div class="([^"]*)"/);

    expect(root).not.toBeNull();
    // scroll-mt-20 is 80 px: the header plus a little air above the question counter.
    expect(root![1].split(' ')).toContain('scroll-mt-20');
  });
});

describe('sharing a result with the public statistics', () => {
  const result = (readOnly: boolean) =>
    renderToStaticMarkup(
      <CompassResult answers={{}} version="short" isLoggedIn={false} onRestart={() => undefined} readOnly={readOnly} />,
    );

  it('is offered as a choice, and not on a saved result', () => {
    expect(result(false)).toContain('شارك نتيجتي في الإحصاءات');
    expect(result(false)).not.toContain('إزالة مشاركتي المجهولة');
    expect(result(true)).not.toContain('شارك نتيجتي في الإحصاءات');
  });

  // /compass/stats promises results «التي اختار أصحابها مشاركتها».
  it('sends nothing before the reader presses the button', () => {
    const source = readFileSync(new URL('./CompassResult.tsx', import.meta.url), 'utf8');
    const calls = [...source.matchAll(/handleStatsToggle\((?!on\b)[^)]*\)/g)].map((match) => match[0]);

    expect(calls).toEqual(['handleStatsToggle(!statsShared)']);
    expect(source).toContain('onClick={() => handleStatsToggle(!statsShared)}');
    // The button is also the only way to the request itself.
    expect([...source.matchAll(/submitStats\(/g)]).toHaveLength(1);
  });
});
