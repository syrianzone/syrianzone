import { describe, expect, it } from 'vitest';
import { focusWordIndex } from './quranText';

const flat = [
  { ayah: 1, position: 1 },
  { ayah: 1, position: 2 },
  { ayah: 2, position: 1 },
  { ayah: 2, position: 2 },
];

describe('focusWordIndex', () => {
  it('rests on the word being recited, even when it opens the next ayah early', () => {
    const active = { surah: 112, ayah: 2, position: 1 };
    expect(focusWordIndex(flat, { surah: 112, ayah: 1 }, active, active)).toBe(2);
  });

  it('holds the last word heard in the gap between two words', () => {
    expect(focusWordIndex(flat, { surah: 112, ayah: 2 }, null, { surah: 112, ayah: 2, position: 2 })).toBe(3);
  });

  it('opens on the ayah itself when no word was heard yet', () => {
    // paused before this page opened, or a recitation without word timings
    expect(focusWordIndex(flat, { surah: 112, ayah: 2 }, null, null)).toBe(2);
  });

  it('ignores a word held from another surah or another ayah', () => {
    expect(focusWordIndex(flat, { surah: 113, ayah: 1 }, null, { surah: 112, ayah: 2, position: 2 })).toBe(0);
    expect(focusWordIndex(flat, { surah: 112, ayah: 2 }, null, { surah: 112, ayah: 1, position: 2 })).toBe(2);
  });

  it('has nothing to show before the text or without a recitation', () => {
    expect(focusWordIndex([], { surah: 112, ayah: 1 }, null, null)).toBe(-1);
    expect(focusWordIndex(flat, null, null, null)).toBe(-1);
  });
});
