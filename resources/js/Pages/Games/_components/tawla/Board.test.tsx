import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Kind, Side } from '../../_lib/tawla/board';
import { newMatch, offered, thrown, tossed } from '../../_lib/tawla/match';
import { Board } from './Board';

const drawn = (kind: Kind): string => {
  const match = thrown(tossed(newMatch(kind), [5, 2]), [6, 5]);
  return renderToStaticMarkup(<Board match={match} names={['أنت', 'هادي']} reader={0} settled moves={offered(match)} advice={null} onPlay={() => undefined} />);
};

/** The board on the second side's turn, as a reader of either side hears it. */
const heard = (reader: Side): string => {
  const match = thrown(tossed(newMatch('mahbouseh'), [2, 5]), [6, 5]);
  return renderToStaticMarkup(<Board match={match} names={['أنت', 'هادي']} reader={reader} settled moves={reader === 1 ? offered(match) : []} advice={null} onPlay={() => undefined} />);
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

  it('keeps the numbers of the reader while the computer plays, and gives them to a friend with the turn', () => {
    expect(heard(0)).toContain('aria-label="الخانة 1، هادي 15"');
    expect(heard(1)).toContain('aria-label="من الخانة 24، هادي 15"');
  });

  it('says how many are off the board', () => {
    expect(drawn('franjieh')).toContain('أنت: 0 لبرّا. هادي: 0 لبرّا.');
  });

  it('writes how many stand where fifteen do', () => {
    expect(drawn('mahbouseh').match(/<b>15<\/b>/g)).toHaveLength(2);
  });
});
