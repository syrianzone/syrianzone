import { describe, expect, it } from 'vitest';
import { SWEET_NAME } from './arbaa';
import { bothNames, toName, toThe } from './cast';
import { COLOUR_NAME } from './chess';

describe('names in a sentence', () => {
  it('joins an Arabic name and stands before a Latin one', () => {
    expect(toName('مكدوس')).toBe('لمكدوس');
    expect(toName('rana')).toBe('لـ rana');
    expect(bothNames('أنت', 'نور')).toBe('أنت ونور');
  });

  it('drops the first letter of the article after «ل»', () => {
    expect(toThe(COLOUR_NAME.w)).toBe('للأبيض');
    expect(toThe(SWEET_NAME[2])).toBe('للغريبة');
  });
});
