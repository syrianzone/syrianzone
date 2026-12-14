import { describe, expect, it } from 'vitest';
import { replay } from './chess';
import { capturedMaterial } from './chessMaterial';

describe('player strip material', () => {
  it('shows the captures at the reviewed ply, including en passant', () => {
    const { history } = replay(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6', 'e7d6']);
    expect(capturedMaterial(history.slice(0, 5), 'w')).toEqual({ pieces: ['p'], advantage: 1 });
    expect(capturedMaterial(history, 'b')).toEqual({ pieces: ['p'], advantage: 0 });
  });

  it('counts both the capture and the pawn replaced on promotion', () => {
    const { history } = replay(['b7a8q'], 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
    expect(capturedMaterial(history, 'w')).toEqual({ pieces: ['r'], advantage: 13 });
    expect(capturedMaterial(history, 'b')).toEqual({ pieces: [], advantage: -13 });
  });
});
