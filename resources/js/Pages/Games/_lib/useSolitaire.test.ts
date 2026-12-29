import { describe, expect, it } from 'vitest';
import { hintFor, takeStep, type Deal, type Step } from './solitaire';
import { DEALS, WINNABLE, dealNumbered } from './solitaireDeals';
import { resume } from './useSolitaire';

const TODAY = '2026-12-25';

/** A deal played on by its own hints. */
function played(number: number, count: number): { steps: Step[]; board: Deal } {
  const steps: Step[] = [];
  let board = dealNumbered(number);
  while (steps.length < count) {
    const step = hintFor(board);
    if (!step) break;
    steps.push(step);
    board = takeStep(board, step);
  }
  return { steps, board };
}

describe('a saved deal', () => {
  const number = WINNABLE[5];
  const { steps, board } = played(number, 30);
  const saved = { number, day: null, steps, seconds: 74 };

  it('goes on where it was, with its whole way back', () => {
    const run = resume(JSON.parse(JSON.stringify(saved)), null);
    expect(run?.boards.at(-1)).toEqual(board);
    expect(run?.boards).toHaveLength(steps.length + 1);
    expect(run?.boards[0]).toEqual(dealNumbered(number));
    expect(run?.seconds).toBe(74);
  });

  it('goes on at its own level only', () => {
    const [hard] = DEALS.hard;
    const drawn = { level: 'hard', number: hard, day: null, steps: ['draw'], seconds: 1 };
    expect(resume(drawn, null, 'hard')?.boards.at(-1)?.waste).toHaveLength(3);
    expect(resume(drawn, null)).toBeNull();
    expect(resume(saved, null, 'hard')).toBeNull();
  });

  it('of the day goes on that day only', () => {
    expect(resume({ ...saved, day: TODAY }, TODAY)?.day).toBe(TODAY);
    expect(resume({ ...saved, day: '2026-12-24' }, TODAY)).toBeNull();
    expect(resume(saved, TODAY)).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['a word', 'deal'],
    ['a deal nobody has proven', { ...saved, number: [...Array(4_096).keys()].find((n) => !WINNABLE.includes(n)) }],
    ['a number that is not one', { ...saved, number: 1.5 }],
    ['no clock', { ...saved, seconds: 'long' }],
    ['a step that is not a move', { ...saved, steps: [{ from: { kind: 'waste' }, to: { kind: 'foundation', index: 0 } }] }],
    ['a step from nowhere', { ...saved, steps: [{ from: { kind: 'tableau', column: 9, cardIndex: 0 }, to: { kind: 'tableau', column: 1 } }] }],
    ['a step without a shape', { ...saved, steps: [7] }],
  ])('that is broken is not resumed: %s', (_, value) => {
    expect(resume(value, null)).toBeNull();
  });
});
