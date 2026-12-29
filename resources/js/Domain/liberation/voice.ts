import voice from '../../../data/liberation-voice.json';
import { BEATS, CHAPTERS, currentIndex } from './story';

/** A chapter told aloud in one recording. */
export interface Telling {
    url: string;
    seconds: number;
    /** The first caption of the chapter, and the second of the recording at which each of its captions is told. */
    first: number;
    starts: readonly number[];
}

/** The chapter each caption belongs to. */
export const CHAPTER_OF: readonly number[] = BEATS.map(({ t }) => currentIndex(CHAPTERS, t));

/** The narrator's recording of each chapter. A chapter whose captions were rewritten since is silent until it is told again. */
export const TELLINGS: readonly (Telling | null)[] = CHAPTERS.map(({ id }, chapter) => {
    const told = voice.chapters.find((one) => one.id === id);
    const first = CHAPTER_OF.indexOf(chapter);
    const captions = BEATS.filter((_, beat) => CHAPTER_OF[beat] === chapter).map(({ text }) => text);
    if (!told || told.lines.map(({ caption }) => caption).join('\n') !== captions.join('\n')) return null;
    return { url: `/assets/liberation/voice/${id}.mp3?v=${voice.version}`, seconds: told.seconds, first, starts: told.lines.map(({ at }) => at) };
});
