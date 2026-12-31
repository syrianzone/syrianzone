import { describe, expect, it } from 'vitest';
import { formatArabicCount } from './arabicCount';

const MEMBER = { one: 'عضو واحد', two: 'عضوان', few: 'أعضاء', many: 'عضواً', hundred: 'عضو' };

describe('formatArabicCount', () => {
  it.each([
    [0, '0 عضو'],
    [1, 'عضو واحد'],
    [2, 'عضوان'],
    [3, '3 أعضاء'],
    [10, '10 أعضاء'],
    [11, '11 عضواً'],
    [47, '47 عضواً'],
    [99, '99 عضواً'],
    [100, '100 عضو'],
    [102, '102 عضو'],
    [207, '207 أعضاء'],
    [211, '211 عضواً'],
  ])('%i reads %s', (count, text) => {
    expect(formatArabicCount(count, MEMBER)).toBe(text);
  });

  it('uses the 11-99 form after whole hundreds when the noun has no separate one', () => {
    expect(formatArabicCount(100, { one: 'بطاقة واحدة', two: 'بطاقتان', few: 'بطاقات', many: 'بطاقة' })).toBe('100 بطاقة');
  });
});
