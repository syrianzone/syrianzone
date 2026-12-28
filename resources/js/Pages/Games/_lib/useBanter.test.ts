import { describe, expect, it } from 'vitest';
import { saidHere } from './useBanter';

describe('saidHere', () => {
  const line = { text: 'خلص، ثقة!', seat: 1, who: 1 };

  it('keeps a line beside whoever said it', () => {
    expect(saidHere(line, [0, 1])).toBe(line);
  });

  it('goes with them when somebody else is called to the seat', () => {
    expect(saidHere(line, [0, 3])).toBeNull();
  });

  it('is quiet when nobody has said anything', () => {
    expect(saidHere(null, [0, 1])).toBeNull();
  });
});
