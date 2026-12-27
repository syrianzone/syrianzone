import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Mirror } from './Things';

describe('the driver\'s mirror', () => {
  it('keeps its three trees, and dries one for each life gone', () => {
    for (const lives of [3, 2, 1, 0]) {
      const drawn = renderToStaticMarkup(<Mirror lives={lives} mood="calm" />);
      expect(drawn.match(/class="sz-bus__tree/g)).toHaveLength(3);
      expect(drawn.match(/sz-bus__tree--gone/g) ?? []).toHaveLength(3 - lives);
    }
  });
});
