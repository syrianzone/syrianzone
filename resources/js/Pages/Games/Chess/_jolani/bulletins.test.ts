import { describe, expect, it } from 'vitest';
import { replay } from '../../_lib/chess';
import { bulletin } from './bulletins';

describe('the palace bulletin', () => {
  it.each([
    ['e2e4', 'عقلية الدولة'],
    ['d2d4 d7d5', 'المعاملة بالمثل'],
    ['g1f3 b8c6 f3g1', 'البـ*اغماتية'],
    ['e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7', 'كش مات · انتهت الجلسة'],
    ['e2e4 d7d5 e4d5', 'تسوية محليّة'],
    ['e2e4 h7h6 e4e5 d7d5 e5d6', 'ضبط عالحدود'],
    ['e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1', 'تغيير مقرّ الإقامة'],
    ['e2e4 d7d5 f1b5', 'كش · اجتماع طارئ'],
  ])('reacts to %s', (moves, title) => {
    const { history, outcome, illegalAt } = replay(moves.split(' '));
    expect(illegalAt).toBeNull();
    expect(bulletin({ history, ending: outcome?.reason })[1]).toBe(title);
  });

  it('distinguishes promotions and gives server decisions priority', () => {
    const fen = '8/P7/8/8/8/8/4k3/K7 w - - 0 1';
    const { history } = replay(['a7a8q'], fen);
    expect(bulletin({ history })[1]).toBe('مرسوم تعيين');
    expect(bulletin({ history: replay(['a7a8r'], fen).history })[1]).toBe('رفض الحقيبة الوزارية');
    expect(bulletin({ history, ending: 'timeout', drawOffer: true })[1]).toBe('خلص الوقت');
  });
});
