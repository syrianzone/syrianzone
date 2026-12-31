import { describe, expect, it } from 'vitest';
import { NEW_HERE } from './kept';
import { Scene } from './scene';
import { mark } from './useHouse';

/** A page that writes down what is set on it, and where. */
function pageOf(): { root: HTMLElement; written: { on: string; name: string; value: string }[] } {
  const written: { on: string; name: string; value: string }[] = [];
  const made = new Map<string, HTMLElement>();
  const part = (on: string): HTMLElement => {
    const values = new Map<string, string>();
    const style = {
      getPropertyValue: (name: string): string => values.get(name) ?? '',
      setProperty: (name: string, value: string): void => {
        values.set(name, value);
        written.push({ on, name, value });
      },
    };
    const querySelector = (selector: string): HTMLElement => {
      if (!made.has(selector)) made.set(selector, part(selector));
      return made.get(selector)!;
    };
    return { style, querySelector } as unknown as HTMLElement;
  };
  return { root: part('root'), written };
}

describe('what changes on every frame', () => {
  const night = (): Scene => new Scene({ kept: NEW_HERE, keep: () => undefined });

  it('is written on the parts that show it, never on the whole house', () => {
    const { root, written } = pageOf();
    mark(root, night());
    expect(written.filter(({ on }) => on === 'root')).toEqual([]);
    expect(written.map(({ on, name }) => `${on} ${name}`)).toEqual(expect.arrayContaining(['.sz-kah__moon --moon', '.sz-kah__panel --heat', '[data-place="battery"] --work']));
  });

  it('is written once while it stays the same', () => {
    const { root, written } = pageOf();
    const scene = night();
    mark(root, scene);
    const first = written.length;
    mark(root, scene);
    expect(written).toHaveLength(first);
  });
});
