import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Kind } from '../../_lib/tawla/board';
import { newMatch, offered, thrown, tossed } from '../../_lib/tawla/match';
import { Board } from './Board';

const drawn = (kind: Kind): string => {
  const match = thrown(tossed(newMatch(kind), [5, 2]), [6, 5]);
  return renderToStaticMarkup(<Board match={match} names={['أنت', 'هادي']} settled moves={offered(match)} advice={null} onPlay={() => undefined} />);
};

describe('the open box', () => {
  it.each(['mahbouseh', 'franjieh'] as const)('names all twenty-four points of %s and draws thirty checkers', (kind) => {
    const html = drawn(kind);
    expect(html.match(/data-point=/g)).toHaveLength(24);
    expect(html.match(/class="sz-tawla__piece[ "]/g)).toHaveLength(30);
  });

  it('opens only what can move, says where from, and calls the throw', () => {
    const html = drawn('franjieh');
    const open = [...html.matchAll(/<button[^>]*data-point="(\d+)"[^>]*>/g)].filter(([tag]) => !tag.includes('disabled')).map(([, point]) => Number(point));
    expect(open.sort((a, b) => a - b)).toEqual([8, 13, 24]);
    expect(html).toContain('aria-label="من الخانة 24، أنت 2"');
    expect(html).toContain('شيش بيش');
  });

  it('says how many are off the board', () => {
    expect(drawn('franjieh')).toContain('أنت: 0 لبرّا. هادي: 0 لبرّا.');
  });

  it('writes how many stand where fifteen do', () => {
    expect(drawn('mahbouseh').match(/<b>15<\/b>/g)).toHaveLength(2);
  });
});
