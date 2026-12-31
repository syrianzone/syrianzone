import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hadithCitation,
  SHAM_HADITH_GROUPS,
  SHAM_HADITHS,
  splitMentions,
  stripTashkeel,
} from './data';
import {
  clampTextSize,
  DEFAULT_HADITH_PREFS,
  HADITH_PREFS_KEY,
  HADITH_TEXT_SIZES,
  readHadithPrefs,
  writeHadithPrefs,
} from './prefs';

const bareLetters = (text: string) => stripTashkeel(text).replace(/[^\u0621-\u064A]/g, '');

describe('the al-Sham hadith collection', () => {
  it('gives every hadith a full reference and a page on dorar.net', () => {
    for (const hadith of SHAM_HADITHS) {
      for (const field of ['title', 'text', 'narrator', 'scholar', 'source', 'number'] as const) {
        expect(hadith[field].trim(), `${hadith.id}.${field}`).not.toBe('');
      }
      expect(hadith.url, hadith.id).toMatch(/^https:\/\/dorar\.net\/h\/[A-Za-z0-9]+$/);
    }
  });

  it('holds authentic rulings only', () => {
    for (const hadith of SHAM_HADITHS) {
      expect(['صحيح', 'صحيح جدا', 'إسناده صحيح'], hadith.id).toContain(hadith.grade);
    }
  });

  it('names al-Sham, Damascus or its Ghouta in every text, and in every excerpt', () => {
    for (const hadith of SHAM_HADITHS) {
      expect(splitMentions(hadith.text).some((part) => part.mention), hadith.id).toBe(true);
      if (!hadith.excerpt) continue;
      expect(hadith.text, hadith.id).toContain(hadith.excerpt);
      expect(splitMentions(hadith.excerpt).some((part) => part.mention), hadith.id).toBe(true);
    }
  });

  it('repeats no hadith', () => {
    expect(new Set(SHAM_HADITHS.map((hadith) => hadith.id)).size).toBe(SHAM_HADITHS.length);
    expect(new Set(SHAM_HADITHS.map((hadith) => hadith.url)).size).toBe(SHAM_HADITHS.length);
    expect(new Set(SHAM_HADITHS.map((hadith) => bareLetters(hadith.text))).size).toBe(SHAM_HADITHS.length);
  });

  it('places every hadith in one theme, numbered in page order', () => {
    const positions = SHAM_HADITH_GROUPS.flatMap((group) => group.hadiths.map((hadith) => hadith.position));
    expect(positions).toEqual(SHAM_HADITHS.map((_, index) => index + 1));
  });
});

describe('splitMentions', () => {
  it('marks whole words and loses no character', () => {
    for (const hadith of SHAM_HADITHS) {
      expect(splitMentions(hadith.text).map((part) => part.text).join('')).toBe(hadith.text);
    }
    expect(splitMentions('عليكُم بالشَّامِ.')).toEqual([
      { text: 'عليكُم ', mention: false },
      { text: 'بالشَّامِ', mention: true },
      { text: '.', mention: false },
    ]);
  });

  it('marks the same words without the tashkeel', () => {
    const words = (text: string) =>
      splitMentions(text).filter((part) => part.mention).map((part) => stripTashkeel(part.text));
    for (const hadith of SHAM_HADITHS) {
      expect(words(stripTashkeel(hadith.text)), hadith.id).toEqual(words(hadith.text));
    }
  });
});

describe('hadithCitation', () => {
  it('carries the full text and its reference, and skips a missing takhrij', () => {
    for (const hadith of SHAM_HADITHS) {
      const citation = hadithCitation(hadith);
      expect(citation).toContain(`«${hadith.text}»`);
      expect(citation).toContain(`${hadith.source} (${hadith.number})`);
      expect(citation.includes('التخريج')).toBe(hadith.takhrij !== null);
      expect(citation.endsWith(hadith.url)).toBe(true);
    }
  });
});

describe('reader preferences', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('remembers the text size and the tashkeel choice', () => {
    expect(readHadithPrefs()).toEqual(DEFAULT_HADITH_PREFS);
    writeHadithPrefs({ size: 5, tashkeel: false });
    expect(readHadithPrefs()).toEqual({ size: 5, tashkeel: false });
  });

  it('falls back to safe values for a damaged entry', () => {
    stored.set(HADITH_PREFS_KEY, '{oops');
    expect(readHadithPrefs()).toEqual(DEFAULT_HADITH_PREFS);
    stored.set(HADITH_PREFS_KEY, JSON.stringify({ size: 99, tashkeel: 'no' }));
    expect(readHadithPrefs()).toEqual({ size: HADITH_TEXT_SIZES.length - 1, tashkeel: true });
  });

  it('keeps the size inside the scale', () => {
    expect(clampTextSize(-1)).toBe(0);
    expect(clampTextSize(HADITH_TEXT_SIZES.length)).toBe(HADITH_TEXT_SIZES.length - 1);
  });
});
