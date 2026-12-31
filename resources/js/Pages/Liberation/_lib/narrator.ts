import { CHAPTER_OF, type Telling } from '@/Domain/liberation/voice';

const STORAGE_KEY = 'sz-liberation-voice';
/** Below half speed a voice can no longer be understood. */
const SLOWEST = 0.5;
/** After a jump the voice waits this long, so dragging along the film is quiet. */
const SETTLE_MS = 220;
/** How long the film waits for a recording that is still on its way. */
const PATIENCE_MS = 2500;
/** A recording lost on the way is asked for again, this often and after this long. */
const TRIES = 3;
const AGAIN_MS = 300;

function remembered(): boolean {
    try {
        return window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
        return true;
    }
}

/** A sound with nothing in it: 8 kHz, one byte of silence. */
const silence = () => new Blob([new Uint8Array([82, 73, 70, 70, 37, 0, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32, 16, 0, 0, 0, 1, 0, 1, 0, 64, 31, 0, 0, 64, 31, 0, 0, 1, 0, 8, 0, 100, 97, 116, 97, 1, 0, 0, 0, 128])], { type: 'audio/wav' });

/**
 * Tells the story, one recording for each chapter. The film follows its clock.
 * A single audio element plays them all, because phones allow sound to the element a finger has started.
 */
export class Narrator {
    on = remembered();
    private readonly audio = new Audio();
    /** The recordings that are here, and `null` for those on their way or missing. */
    private readonly clips = new Map<number, string | null>();
    private readonly lost = new Map<number, number>();
    private chapter = -1;
    private state: 'quiet' | 'speaking' | 'told' = 'quiet';
    /** Where in the recording it began; before that the element is still finding the place. */
    private from = 0;
    private since = 0;
    private moved = true;
    /** The caption that ran too slowly to be spoken; the voice comes back after it. */
    private skipped = -1;
    /** Whether it was stopped halfway, to go on from there. */
    private held = false;
    private closed = false;

    /** `onStopped` is told when something other than the page stops the voice: a headset's button, a call, another app. */
    constructor(private readonly tellings: readonly (Telling | null)[], private readonly onStopped: () => void) {
        this.audio.preload = 'auto';
        this.audio.addEventListener('ended', this.finished);
        this.audio.addEventListener('pause', this.stopped);
        this.audio.addEventListener('error', this.broken);
        document.addEventListener('click', this.wake, { capture: true });
    }

    /** The chapter being told and the second of its recording, or null while nothing is said. */
    get place(): { telling: Telling; at: number } | null {
        const telling = this.tellings[this.chapter];
        if (!this.on || !telling || this.state !== 'speaking' || this.audio.currentTime < this.from - 0.05) return null;
        return { telling, at: this.audio.currentTime };
    }

    /** Whether the film should run at the voice's pace. */
    reads(speed: number): boolean {
        return this.on && speed >= SLOWEST;
    }

    /** Whether the film stands still for a moment, because the voice is about to begin. */
    waits(speed: number, now: number): boolean {
        return this.reads(speed) && this.state === 'quiet' && now - this.since < PATIENCE_MS && Boolean(this.tellings[this.chapter]);
    }

    turn(on: boolean): void {
        this.on = on;
        this.jump();
        try {
            window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
        } catch {
            // The choice still holds for this visit.
        }
    }

    /** The visitor went to another place in the film. */
    jump(): void {
        this.hush();
        this.moved = true;
        this.skipped = -1;
    }

    /** The film stands still: the voice stops where it is, and goes on from there with the next frame that runs. */
    rest(): void {
        if (this.state !== 'speaking' || this.held) return;
        this.held = true;
        this.audio.pause();
    }

    /**
     * Called with every frame: the caption that is shown, how long it has been shown, and whether the film runs.
     * Returns true when the voice begins with this caption; the film then goes to its start.
     */
    follow(beat: number, shown: number, playing: boolean, speed: number, now: number): boolean {
        const chapter = CHAPTER_OF[beat];
        if (this.moved || chapter !== this.chapter) {
            this.hush();
            this.since = this.moved ? now : now - SETTLE_MS;
            this.chapter = chapter;
            this.moved = false;
        }
        if (!playing) {
            this.rest();
            // The film waits for a recording from the moment it runs, not from the moment its title was shown.
            if (this.state === 'quiet') this.since = now - (beat === this.skipped ? PATIENCE_MS : SETTLE_MS);
            return false;
        }
        if (!this.reads(speed)) {
            // The film goes on without the voice, which comes back with the next caption and never leads the film back.
            this.hush();
            this.skipped = beat;
            this.since = now - PATIENCE_MS;
            return false;
        }
        if (this.audio.playbackRate !== speed) this.audio.playbackRate = speed;
        // Only what was held goes on. An element that has just ended looks paused too, and would begin again.
        if (this.state === 'speaking' && this.held) {
            this.held = false;
            this.start();
        }
        if (this.state !== 'quiet' || now - this.since < SETTLE_MS) return false;
        const telling = this.tellings[chapter];
        const url = telling && this.clip(chapter);
        // A recording that came late begins with the next caption, not in the middle of this one.
        if (!url || beat === this.skipped || (now - this.since > PATIENCE_MS && shown > 1)) return false;
        this.tell(url, telling.starts[beat - telling.first]);
        this.clip(chapter + 1);
        return true;
    }

    dispose(): void {
        this.closed = true;
        this.hush();
        document.removeEventListener('click', this.wake, { capture: true });
        this.audio.removeEventListener('ended', this.finished);
        this.audio.removeEventListener('pause', this.stopped);
        this.audio.removeEventListener('error', this.broken);
        for (const url of this.clips.values()) if (url) URL.revokeObjectURL(url);
    }

    private readonly finished = (): void => {
        if (this.state === 'speaking') this.state = 'told';
    };

    private readonly broken = (): void => {
        if (this.state !== 'speaking') return;
        this.state = 'told';
        console.error(new Error(`The narrator's chapter ${this.chapter + 1} broke off (${this.audio.error?.message ?? 'no reason given'}).`));
    };

    private readonly stopped = (): void => {
        if (this.state !== 'speaking' || this.held || this.audio.ended || !this.audio.paused) return;
        this.held = true;
        this.onStopped();
    };

    private hush(): void {
        this.audio.pause();
        this.held = false;
        this.state = 'quiet';
    }

    /** The first click on the page starts the element with silence; from then on it may speak by itself. */
    private readonly wake = (): void => {
        document.removeEventListener('click', this.wake, { capture: true });
        if (this.state === 'speaking') return;
        const url = URL.createObjectURL(silence());
        this.audio.src = url;
        this.audio.play().catch(() => {}).finally(() => URL.revokeObjectURL(url));
    };

    private tell(url: string, from: number): void {
        this.from = from;
        this.state = 'speaking';
        if (this.audio.src !== url) this.audio.src = url;
        // Some browsers only accept a place once they know how long the recording is.
        if (this.audio.readyState > 0) this.audio.currentTime = from;
        else this.audio.addEventListener('loadedmetadata', () => { this.audio.currentTime = this.from; }, { once: true });
        this.start();
    }

    private start(): void {
        this.audio.play().catch((error: unknown) => {
            if (!(error instanceof DOMException) || error.name === 'AbortError') return;
            // The browser wants a click first. The film goes on, and the voice comes with the next chapter.
            this.state = 'told';
            document.addEventListener('click', this.wake, { capture: true });
        });
    }

    /** A recording as a whole. A stream would be asked for in parts, which the site's offline copy cannot answer. */
    private clip(chapter: number): string | null {
        const telling = this.tellings[chapter];
        const known = this.clips.get(chapter);
        if (!telling || known !== undefined) return known ?? null;
        this.clips.set(chapter, null);
        fetch(telling.url).then(async (response) => {
            if (!response.ok) throw new Error(`The narrator's chapter ${chapter + 1} could not be read (${response.status}).`);
            const url = URL.createObjectURL(await response.blob());
            if (this.closed) URL.revokeObjectURL(url);
            else this.clips.set(chapter, url);
        }).catch((error: unknown) => {
            const lost = (this.lost.get(chapter) ?? 0) + 1;
            this.lost.set(chapter, lost);
            // Without its sound the film is still complete: the captions are on the screen.
            if (lost === TRIES) console.error(error);
            else setTimeout(() => this.clips.delete(chapter), AGAIN_MS);
        });
        return null;
    }
}
