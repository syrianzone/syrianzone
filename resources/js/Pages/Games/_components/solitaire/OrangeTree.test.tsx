import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import OrangeTree from './OrangeTree';

const pot = (suit: 'S' | 'H' | 'D' | 'C'): string => renderToStaticMarkup(<OrangeTree suit={suit} count={13} still />);

// The games page draws the trees too, without the solitaire styles.
describe('the suit on the pot', () => {
  it('is red for hearts and diamonds and dark for the other two, on any page', () => {
    expect(pot('H')).toContain('color="#c02626"');
    expect(pot('D')).toContain('color="#c02626"');
    expect(pot('S')).toContain('color="#17324d"');
    expect(pot('C')).toContain('color="#17324d"');
  });
});
