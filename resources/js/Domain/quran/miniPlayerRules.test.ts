import { describe, expect, it } from 'vitest';
import { hasPlayback, miniPlayerPlacement } from './miniPlayerRules';

const ayah = { surah: 2, ayah: 16 };

describe('hasPlayback', () => {
  it('counts audible audio even with no owner (the stop race we shipped a fix for)', () => {
    expect(hasPlayback({ source: null, current: ayah, playing: true, loading: false })).toBe(true);
  });

  it('counts a load in progress, before the first ayah is known', () => {
    expect(hasPlayback({ source: 'continuous', current: null, playing: false, loading: true })).toBe(true);
  });

  it('counts a paused position while an owner holds it', () => {
    expect(hasPlayback({ source: 'reader', current: ayah, playing: false, loading: false })).toBe(true);
  });

  it('is idle after a stop', () => {
    expect(hasPlayback({ source: null, current: null, playing: false, loading: false })).toBe(false);
  });
});

describe('miniPlayerPlacement', () => {
  it('hides on the page that owns the playback', () => {
    expect(miniPlayerPlacement('/muslim/quran', 'reader')).toBe('hidden');
    expect(miniPlayerPlacement('/muslim/radio', 'continuous')).toBe('hidden');
  });

  it('keeps the radio controllable in the reader, clear of its bottom bar', () => {
    expect(miniPlayerPlacement('/muslim/quran', 'continuous')).toBe('top');
  });

  it('shows the reader playback on the radio page (its controls drive the radio)', () => {
    expect(miniPlayerPlacement('/muslim/radio', 'reader')).toBe('shown');
  });

  it('never hides ownerless audio', () => {
    expect(miniPlayerPlacement('/', null)).toBe('shown');
    expect(miniPlayerPlacement('/muslim/radio', null)).toBe('shown');
    expect(miniPlayerPlacement('/muslim/quran', null)).toBe('top');
  });

  it('shows everywhere else, sub-paths and trailing slashes included', () => {
    expect(miniPlayerPlacement('/board', 'continuous')).toBe('shown');
    expect(miniPlayerPlacement('/muslim', 'reader')).toBe('shown');
    expect(miniPlayerPlacement('/muslim/quran/', 'reader')).toBe('hidden');
  });
});
