import raw from '../../../data/sham-hadiths.json';

export type ShamThemeKey = 'virtue' | 'people' | 'conquest' | 'end';

export interface ShamTheme {
  key: ShamThemeKey;
  title: string;
}

export interface ShamHadith {
  /** Stable URL fragment: `/muslim/sham#<id>`. */
  id: string;
  theme: ShamThemeKey;
  title: string;
  /** The narration as dorar.net prints it, fully vowelled. */
  text: string;
  /** Only on long narrations: an exact passage of `text` that names al-Sham. */
  excerpt?: string;
  narrator: string;
  /** The scholar whose ruling `grade` is. */
  scholar: string;
  source: string;
  /** Hadith number, or volume/page where the source is cited that way. */
  number: string;
  grade: string;
  takhrij: string | null;
  url: string;
}

export interface NumberedHadith extends ShamHadith {
  /** Position in the whole collection, so a filter never renumbers a hadith. */
  position: number;
}

export interface ShamHadithGroup extends ShamTheme {
  hadiths: readonly NumberedHadith[];
}

export const SHAM_HADITH_SOURCE = raw.source;
export const SHAM_THEMES = raw.themes as readonly ShamTheme[];

export const SHAM_HADITHS: readonly NumberedHadith[] = (raw.hadiths as ShamHadith[]).map(
  (hadith, index) => ({ ...hadith, position: index + 1 }),
);

export const SHAM_HADITH_GROUPS: readonly ShamHadithGroup[] = SHAM_THEMES.map((theme) => ({
  ...theme,
  hadiths: SHAM_HADITHS.filter((hadith) => hadith.theme === theme.key),
}));

const TASHKEEL = /[\u064B-\u0652\u0670]/g;
const ARABIC_WORD = /[\u0621-\u0652\u0670]+/g;
const SHAM_NAMES = /شام|شأم|دمشق|غوطة/;

export function stripTashkeel(text: string): string {
  return text.replace(TASHKEEL, '');
}

export interface TextSegment {
  text: string;
  mention: boolean;
}

/**
 * Splits a text into plain runs and the words that name al-Sham, Damascus or
 * its Ghouta. Whole words only, so Arabic letters keep their joined shapes.
 */
export function splitMentions(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(ARABIC_WORD)) {
    if (!SHAM_NAMES.test(stripTashkeel(match[0]))) continue;
    if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index), mention: false });
    segments.push({ text: match[0], mention: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), mention: false });
  return segments;
}

/** The text and its full reference, ready to paste. Always the vowelled text. */
export function hadithCitation(hadith: ShamHadith): string {
  const reference = [
    `الراوي: ${hadith.narrator}`,
    `المحدّث: ${hadith.scholar}`,
    `المصدر: ${hadith.source} (${hadith.number})`,
    `الحكم: ${hadith.grade}`,
  ].join(' | ');
  return [
    `«${hadith.text}»`,
    reference,
    ...(hadith.takhrij ? [`التخريج: ${hadith.takhrij}`] : []),
    hadith.url,
  ].join('\n');
}
