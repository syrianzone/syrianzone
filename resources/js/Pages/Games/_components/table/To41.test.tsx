import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import To41 from './To41';

const filled = (score: number): string | undefined => renderToStaticMarkup(<To41 score={score} />).match(/scaleX\((.+?)\)/)?.[1];

describe('the road to 41', () => {
  it('fills with the score, and never past either end', () => {
    expect(Number(filled(20.5))).toBe(0.5);
    expect(filled(41)).toBe('1');
    expect(filled(46)).toBe('1');
    expect(filled(0)).toBe('0');
    expect(filled(-7)).toBe('0');
  });
});
