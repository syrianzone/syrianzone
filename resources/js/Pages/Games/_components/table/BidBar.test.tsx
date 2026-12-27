import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import BidBar from './BidBar';

type Parts = ReactElement<{ children?: ReactNode; label?: ReactNode }>;

/** The part of the band under a label, wherever it stands. */
function partOf(node: ReactNode, label: string): Parts | undefined {
  if (Array.isArray(node)) return node.map((child) => partOf(child, label)).find(Boolean);
  if (!isValidElement(node)) return undefined;
  const part = node as Parts;
  return part.props.label === label ? part : partOf(part.props.children, label);
}

const own = (score: number): Parts | undefined =>
  partOf(BidBar({ score, bid: 3, taken: 0, gone: 0, said: 11, trump: null }), 'أنت');

describe('the band over طرنيب 41', () => {
  it('keeps the reader’s own line on the page when the score changes, so it slides to the new one', () => {
    expect(own(5)).toBeDefined();
    expect(own(25)?.key).toBe(own(5)?.key);
  });
});
