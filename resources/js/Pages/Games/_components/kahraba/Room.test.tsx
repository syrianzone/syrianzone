import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NEW_HERE } from '../../_lib/kahraba/kept';
import { Scene, type View } from '../../_lib/kahraba/scene';
import { THINGS, THING_IDS } from '../../_lib/kahraba/things';
import { Needs } from './Needs';
import { Meter, Panel } from './Panel';
import { Rooms } from './Room';

/** The first night, with everything it needs. */
const view = (change: Partial<View> = {}): View => ({ ...new Scene({ kept: NEW_HERE, keep: () => undefined }).view(), ...change });
const placesOf = (html: string): string[] => [...html.matchAll(/<button[^>]*data-place="([a-z]+)"/g)].map(([, place]) => place);

describe('the rooms', () => {
  it('make a button only of what somebody needs', () => {
    const { needs } = view();
    expect(placesOf(renderToStaticMarkup(<Rooms view={view()} />)).sort()).toEqual([...needs].sort());
  });

  it('draw every thing, needed or not', () => {
    const html = renderToStaticMarkup(<Rooms view={view()} />);
    for (const id of THING_IDS) expect(html).toContain(`sz-kah__thing--${id}`);
  });

  it('say the name of a thing and what it does', () => {
    const { needs, things } = view();
    const [first] = needs;
    const on = view({ things: { ...things, [first]: { ...things[first], on: true, runs: true } } });
    expect(renderToStaticMarkup(<Rooms view={on} />)).toContain(`aria-label="${THINGS[first].name}، شغّال"`);
  });

  it('open the door to the neighbour when he asks', () => {
    expect(placesOf(renderToStaticMarkup(<Rooms view={view({ cable: 'asks' })} />))).toContain('cable');
  });
});

describe('the bars', () => {
  it('have a part for each thing the night needs, and say how many are done', () => {
    const { needs, things } = view();
    const done = { ...things, [needs[0]]: { ...things[needs[0]], done: true } };
    const html = renderToStaticMarkup(<Needs needs={needs} things={done} />);
    expect(html.match(/data-need=/g)).toHaveLength(needs.length);
    expect(html.match(/sz-kah__need--done/g)).toHaveLength(1);
    expect(html).toContain(`خلص 1 من ${needs.length}`);
  });

  it('light a cell for each amp, and turn red over the limit', () => {
    const cells = (amps: number): string => renderToStaticMarkup(<Meter amps={amps} live />);
    expect(cells(7).match(/sz-kah__cell--on/g)).toHaveLength(7);
    expect(cells(7)).not.toContain('sz-kah__meter--over');
    expect(cells(13)).toContain('sz-kah__meter--over');
    expect(cells(13)).toContain('aria-valuenow="10"');
  });

  it('name the switch by where it is', () => {
    expect(renderToStaticMarkup(<Panel view={view({ breaker: 'down' })} />)).toContain('القاطع نازل');
  });
});
