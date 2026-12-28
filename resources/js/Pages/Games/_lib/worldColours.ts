const NAMES = ['ground', 'raised', 'ink', 'soft', 'lamp', 'lampInk'] as const;

/** A world's colours as plain values. A picture is drawn outside the page, where the world's variables mean nothing. */
export type WorldColours = Record<(typeof NAMES)[number], string>;

export function worldColours(inside: Element): WorldColours {
  const style = getComputedStyle(inside);
  const colour = (name: string): string => `hsl(${style.getPropertyValue(`--world-${name === 'lampInk' ? 'lamp-ink' : name}`).trim()})`;
  return Object.fromEntries(NAMES.map((name) => [name, colour(name)])) as WorldColours;
}
