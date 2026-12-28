import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAPTER_OF, type Telling } from '@/Domain/liberation/voice';
import { Narrator } from './narrator';

/** An audio element as far as the narrator uses one. */
class FakeAudio extends EventTarget {
    src = '';
    preload = '';
    paused = true;
    ended = false;
    plays = 0;
    playbackRate = 1;
    readyState = 4;
    currentTime = 0;
    refuse: DOMException | null = null;
    constructor() {
        super();
        audio = this;
    }
    play(): Promise<void> {
        if (this.refuse) return Promise.reject(this.refuse);
        this.paused = this.ended = false;
        this.plays += 1;
        return Promise.resolve();
    }
    pause(): void {
        this.paused = true;
    }
    /** As a browser does it: the sound is over some time before the page is told. */
    end(): void {
        this.paused = this.ended = true;
    }
    tell(): void {
        this.dispatchEvent(new Event('pause'));
        if (this.ended) this.dispatchEvent(new Event('ended'));
    }
}

let audio: FakeAudio;
let stored: string | null;
let page: EventTarget;
let missing: string | null;
const stopped = vi.fn();
/** The first captions of the first three chapters. */
const [ONE, TWO, THREE] = [0, 1, 2].map((chapter) => CHAPTER_OF.indexOf(chapter));
const TELLINGS: (Telling | null)[] = [ONE, TWO, THREE].map((first, i) => ({ url: `/${i + 1}`, seconds: 20, first, starts: [0, 5, 10] }));
const settled = () => vi.advanceTimersByTimeAsync(0);

/** The film shows a caption from a moment on, in frames. Says whether the voice began. */
async function show(narrator: Narrator, beat: number, { from = 0, shown = 0, playing = true, speed = 1 } = {}): Promise<boolean> {
    let began = false;
    for (let now = from; now <= from + 600; now += 100) {
        began = narrator.follow(beat, shown, playing, speed, now) || began;
        await vi.advanceTimersByTimeAsync(100);
    }
    return began;
}

beforeEach(() => {
    vi.useFakeTimers();
    stored = missing = null;
    stopped.mockClear();
    page = new EventTarget();
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', { localStorage: { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } } });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: url !== missing, status: url === missing ? 404 : 200, blob: async () => url })));
    vi.stubGlobal('URL', { createObjectURL: (blob: unknown) => (typeof blob === 'string' ? `blob:${blob}` : 'blob:silence'), revokeObjectURL: () => undefined });
    return () => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    };
});

describe('the narrator', () => {
    it('tells a chapter in one go while its captions change, and has the next one ready', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        expect(await show(narrator, ONE)).toBe(true);
        expect(audio.src).toBe('blob:/1');
        audio.currentTime = 6;
        expect(await show(narrator, ONE + 1, { from: 1000 })).toBe(false);
        expect(audio.plays).toBe(1);
        expect(narrator.place?.at).toBe(6);
        expect(fetch).toHaveBeenCalledWith('/2');
        expect(narrator.follow(TWO, 0, true, 1, 9000)).toBe(true);
        expect(audio.src).toBe('blob:/2');
    });

    it('does not begin again when it has ended', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        audio.end();
        narrator.follow(ONE + 2, 3, true, 1, 1000);
        audio.tell();
        await show(narrator, ONE + 2, { from: 1100 });
        expect(narrator.place).toBeNull();
        expect(audio.plays).toBe(1);
    });

    it('goes to the caption the visitor chose, and the film waits for it', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        narrator.jump();
        // The film must not be led by the old place for even one more frame, or it goes back there.
        expect(narrator.place).toBeNull();
        expect(audio.paused).toBe(true);
        expect(narrator.follow(TWO + 1, 2, true, 1, 1000)).toBe(false);
        expect(narrator.waits(1, 1100)).toBe(true);
        expect(await show(narrator, TWO + 1, { from: 1100, shown: 2 })).toBe(true);
        expect(audio.currentTime).toBe(5);
        expect(narrator.waits(1, 2000)).toBe(false);
    });

    it('stays quiet while the film flies past under a finger', () => {
        const narrator = new Narrator(TELLINGS, stopped);
        for (let i = 0; i < 6; i++) {
            narrator.jump();
            narrator.follow([ONE, TWO, THREE][i % 3], 0, true, 1, i * 60);
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    it('says nothing of its place until the element has found it', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        audio.readyState = 0;
        await show(narrator, ONE + 2);
        expect(narrator.place).toBeNull();
        audio.dispatchEvent(new Event('loadedmetadata'));
        expect(narrator.place?.at).toBe(10);
    });

    it('stops with the film and goes on where it stopped', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        narrator.follow(ONE, 1, false, 1, 1000);
        audio.tell();
        expect(audio.paused).toBe(true);
        expect(stopped).not.toHaveBeenCalled();
        narrator.follow(ONE, 1, true, 1, 1100);
        expect(audio.paused).toBe(false);
        expect(audio.currentTime).toBe(0);
    });

    it('stops the film when a headset or a call stops the voice', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        audio.pause();
        audio.tell();
        expect(stopped).toHaveBeenCalledOnce();
    });

    it('keeps the visitor\'s choice of silence, and speaks from the caption on the screen when it is turned on', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        narrator.turn(false);
        expect([audio.paused, narrator.place, narrator.reads(1), stored]).toEqual([true, null, false, 'off']);
        expect(new Narrator(TELLINGS, stopped).on).toBe(false);
        const again = new Narrator(TELLINGS, stopped);
        await show(again, ONE + 1);
        expect(audio.plays).toBe(0);
        again.turn(true);
        expect(await show(again, ONE + 1, { from: 1000 })).toBe(true);
        expect(audio.currentTime).toBe(5);
    });

    it('is silent below half speed, where nobody would understand it', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE, { speed: 0.25 });
        expect(fetch).not.toHaveBeenCalled();
        await show(narrator, ONE, { speed: 1.5, from: 1000 });
        expect(audio.playbackRate).toBe(1.5);
    });

    it('lets the film go on when a recording is missing', async () => {
        const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        missing = '/1';
        const narrator = new Narrator(TELLINGS, stopped);
        expect(await show(narrator, ONE)).toBe(false);
        expect(await show(narrator, ONE, { from: 700, shown: 1 })).toBe(false);
        expect(narrator.waits(1, 9000)).toBe(false);
        expect(report).toHaveBeenCalledOnce();
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(await show(narrator, TWO, { from: 9000 })).toBe(true);
        report.mockRestore();
    });

    it('asks again for a recording that was lost on the way', async () => {
        vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const narrator = new Narrator(TELLINGS, stopped);
        expect(await show(narrator, ONE)).toBe(false);
        expect(await show(narrator, ONE, { from: 700 })).toBe(true);
        expect(audio.src).toBe('blob:/1');
    });

    it('rests while nobody sees the film, and goes on where it stopped', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        audio.currentTime = 4;
        narrator.rest();
        audio.tell();
        expect(audio.paused).toBe(true);
        expect(stopped).not.toHaveBeenCalled();
        narrator.follow(ONE, 4, true, 1, 60_000);
        expect([audio.paused, narrator.place?.at]).toEqual([false, 4]);
    });

    it('comes back with the next caption after a quarter of the speed, and never leads the film back', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        audio.currentTime = 4;
        await show(narrator, ONE + 1, { from: 1000, speed: 0.25 });
        expect(narrator.place).toBeNull();
        expect(narrator.waits(1, 1700)).toBe(false);
        expect(await show(narrator, ONE + 1, { from: 1700, shown: 3 })).toBe(false);
        expect(await show(narrator, ONE + 2, { from: 2400 })).toBe(true);
        expect(audio.currentTime).toBe(10);
    });

    it('leaves out the caption that ran at a quarter of the speed, also when the film was stopped in between', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        await show(narrator, ONE + 1, { from: 1000, speed: 0.25 });
        await show(narrator, ONE + 1, { from: 1700, shown: 0.5, playing: false });
        // The film must neither go back nor stand still for a voice that does not come.
        expect(narrator.waits(1, 2400)).toBe(false);
        expect(await show(narrator, ONE + 1, { from: 2400, shown: 0.5 })).toBe(false);
        expect(await show(narrator, ONE + 2, { from: 3100 })).toBe(true);
    });

    it('lets the film go on when a recording breaks while it is told', async () => {
        const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const narrator = new Narrator(TELLINGS, stopped);
        await show(narrator, ONE);
        audio.dispatchEvent(new Event('error'));
        expect(narrator.place).toBeNull();
        expect(report).toHaveBeenCalledOnce();
        expect(await show(narrator, TWO, { from: 1000 })).toBe(true);
        report.mockRestore();
    });

    it('lets the film wait for the first recording from the moment it is started, however long the title was read', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        narrator.follow(ONE, 0, false, 1, 0);
        narrator.follow(ONE, 0, false, 1, 30_000);
        expect(narrator.waits(1, 30_016)).toBe(true);
        narrator.follow(ONE, 0, true, 1, 30_016);
        expect(fetch).toHaveBeenCalledWith('/1');
        expect(narrator.waits(1, 31_500)).toBe(true);
    });

    it('begins with the next caption, not in the middle of one, when a recording comes late', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        narrator.follow(ONE, 0, true, 1, 0);
        expect(narrator.follow(ONE, 3, true, 1, 3000)).toBe(false);
        await settled();
        expect(narrator.follow(ONE, 4, true, 1, 4000)).toBe(false);
        expect(narrator.follow(ONE + 1, 0, true, 1, 5000)).toBe(true);
    });

    it('waits for a click when the browser wants one, and speaks from the next chapter on', async () => {
        const narrator = new Narrator(TELLINGS, stopped);
        page.dispatchEvent(new Event('click'));
        expect(audio.src).toBe('blob:silence');
        audio.refuse = new DOMException('no gesture', 'NotAllowedError');
        await show(narrator, ONE);
        expect(narrator.place).toBeNull();
        audio.refuse = null;
        page.dispatchEvent(new Event('click'));
        expect(await show(narrator, TWO, { from: 1000 })).toBe(true);
    });
});
