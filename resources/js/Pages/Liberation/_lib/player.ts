import { loadTowns, type Town } from '@/Domain/atlas/towns';
import { HOURS_URL, hourOfDay, LAND_URL } from '@/Domain/liberation/clock';
import { fateOf, freedOverTime, sharesOverTime, unpackHours, type Hours, type Shares } from '@/Domain/liberation/hours';
import { BEATS, CHAPTERS, currentIndex, LAND_OUTLINE, LANDMARKS, momentAr, WAYS } from '@/Domain/liberation/story';
import { TELLINGS } from '@/Domain/liberation/voice';
import { AT_REST, between, dragged, type View } from './camera';
import { endOf, FILM_SECONDS, filmAt, filmWith, secondAt, startOf } from './film';
import type { LandmarkId } from './landmarks';
import { Names } from './names';
import { Narrator } from './narrator';
import { readPalette } from './palette';
import { Scene } from './scene';
import { FIRST_STATUS, type Status } from './status';

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from: number, to: number, value: number) => {
    const k = clamp((value - from) / (to - from));
    return k * k * (3 - 2 * k);
};
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
/** A little past its place, then back: how a landmark comes to stand. */
const spring = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-6 * k) * Math.cos(k * 7));

async function gunzip(response: Response): Promise<Uint8Array> {
    if (!response.ok || !response.body) throw new Error(`The hours could not be read (${response.status}).`);
    return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** The relief is four pictures in one file. They are taken apart here, so none is larger than any device can hold. */
async function pictures(response: Response): Promise<ImageBitmap[]> {
    if (!response.ok) throw new Error(`The land could not be read (${response.status}).`);
    const as = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as const;
    const sheet = await createImageBitmap(await response.blob(), as);
    const tall = Math.floor(sheet.height / 4);
    const parts = await Promise.all([0, 1, 2, 3].map((i) => createImageBitmap(sheet, 0, i * tall, sheet.width, tall, as)));
    sheet.close();
    return parts;
}

/** Tells the story on the stage: one clock moves the land, the camera, the names and the captions. */
export class Player {
    private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    private readonly listeners = new Set<() => void>();
    private status = FIRST_STATUS;
    private scene: Scene | null = null;
    private names: Names | null = null;
    private readonly narrator = new Narrator(TELLINGS, () => this.pause());
    private towns: Town[] = [];
    private hours: Hours | null = null;
    private sharesAt: (t: number) => Shares = () => FIRST_STATUS.shares;
    private freedAt: (t: number) => number = () => 0;
    private second = 0;
    private frame = 0;
    private last = 0;
    private wind = 0;
    private visible = true;
    private dirty = true;
    /** What the visitor's hand added to the camera; `x` and `y` in halves of the canvas. */
    private hand = AT_REST;
    private holding = false;
    private visit: { from: { t: number; view: View }; to: Town; at: number; began: number } | null = null;
    private opening: [number, number] = [0, 0];
    private place: [number, number] = [0, 0];
    /** How much of the stage is free above the closing verse, 0..1. */
    private above = 1;
    /** When the film ended, on the wind's clock. */
    private ended = 0;
    private now: { t: number; view: View } = filmAt(0);
    private ratio = 2;
    private slow = 0;
    private readonly watchers: { disconnect(): void }[] = [];
    private closed = false;

    constructor(private readonly stage: HTMLElement, private readonly canvas: HTMLCanvasElement, private readonly layer: HTMLElement) {
        this.status = { ...this.status, voice: this.narrator.on };
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };
    snapshot = (): Status => this.status;

    private tell(change: Partial<Status>): void {
        const next = { ...this.status, ...change };
        if ((Object.keys(change) as (keyof Status)[]).every((key) => this.status[key] === next[key])) return;
        this.status = next;
        for (const listener of this.listeners) listener();
    }

    async load(): Promise<void> {
        try {
            const [relief, bytes, towns] = await Promise.all([fetch(LAND_URL).then(pictures), fetch(HOURS_URL).then(gunzip), loadTowns()]);
            if (this.closed) return;
            const hours = unpackHours(bytes);
            this.hours = hours;
            this.towns = towns;
            this.scene = new Scene(this.canvas, readPalette(this.stage), hours, {
                relief,
                outline: LAND_OUTLINE,
                towns: towns.map(({ x, y, population }) => ({ x, y, size: clamp((Math.log10(Math.max(population, 40)) - 1.6) / 4) })),
                ways: WAYS,
                stands: LANDMARKS.map(({ id, x, y, size }) => ({ id: id as LandmarkId, x, y, size })),
                fine: window.matchMedia('(min-width: 768px)').matches,
            });
            for (const part of relief) part.close();
            this.names = new Names(this.layer);
            this.sharesAt = sharesOverTime(hours);
            this.freedAt = freedOverTime(hours, towns);
            this.watch();
            this.tell({ phase: 'intro' });
            this.settle();
            this.frame = requestAnimationFrame(this.tick);
        } catch (error) {
            console.error(error);
            this.tell({ phase: 'failed' });
        }
    }

    private watch(): void {
        const seen = new IntersectionObserver(([entry]) => {
            this.visible = entry.isIntersecting;
            if (!this.visible) this.narrator.rest();
        });
        seen.observe(this.canvas);
        // In a tab that is not shown no frame runs, and the voice would go on alone.
        const away = () => {
            if (document.hidden) this.narrator.rest();
        };
        document.addEventListener('visibilitychange', away);
        const size = new ResizeObserver(() => { this.dirty = true; this.names?.measure(); });
        size.observe(this.canvas);
        const theme = new MutationObserver(() => { this.scene?.repaint(readPalette(this.stage)); this.dirty = true; });
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-scheme'] });
        const lost = (event: Event) => {
            event.preventDefault();
            cancelAnimationFrame(this.frame);
            this.narrator.rest();
            if (!this.closed) this.tell({ phase: 'failed', playing: false });
        };
        this.canvas.addEventListener('webglcontextlost', lost);
        // A pinch on a trackpad arrives as a wheel with Ctrl: it zooms the land, not the page. A plain wheel scrolls.
        const pinch = (event: WheelEvent) => {
            if (!event.ctrlKey) return;
            event.preventDefault();
            this.zoom(Math.exp(event.deltaY * 0.01));
        };
        this.canvas.addEventListener('wheel', pinch, { passive: false });
        this.watchers.push(seen, size, theme, {
            disconnect: () => {
                document.removeEventListener('visibilitychange', away);
                this.canvas.removeEventListener('webglcontextlost', lost);
                this.canvas.removeEventListener('wheel', pinch);
            },
        });
    }

    dispose(): void {
        this.closed = true;
        cancelAnimationFrame(this.frame);
        for (const watcher of this.watchers) watcher.disconnect();
        this.scene?.dispose();
        this.narrator.dispose();
        this.layer.replaceChildren();
    }

    play = (): void => {
        if (!this.scene) return;
        if (this.status.phase === 'end') {
            this.second = 0;
            this.narrator.jump();
        }
        this.leaveTown();
        this.tell({ phase: 'film', playing: true });
    };
    pause = (): void => this.tell({ playing: false });
    pace = (speed: number): void => this.tell({ speed });
    narrate = (voice: boolean): void => {
        this.narrator.turn(voice);
        this.tell({ voice });
    };

    seek = (second: number): void => {
        this.second = clamp(second, 0, FILM_SECONDS);
        this.narrator.jump();
        this.leaveTown();
        this.tell({ phase: 'film' });
        this.dirty = true;
    };
    openChapter = (index: number): void => {
        this.seek(secondAt(CHAPTERS[clamp(index, 0, CHAPTERS.length - 1)].t) + 0.05);
        this.hand = AT_REST;
        this.tell({ playing: true });
    };

    private leaveTown(): void {
        if (!this.visit) return;
        this.visit = null;
        this.names?.hold(null);
        this.tell({ town: null });
    }

    /** Flies to a town and plays the hours in which it was freed. */
    open = (town: Town): void => {
        if (!this.hours) return;
        const fate = fateOf(this.hours, town.x, town.y);
        const at = 'at' in fate ? fate.at : this.now.t;
        this.hand = AT_REST;
        this.visit = { from: this.now, to: town, at, began: performance.now() };
        this.names?.hold(town);
        this.tell({ phase: 'town', playing: false, town: { town, fate } });
    };

    /** The town under a point of the canvas, if a finger or a pointer could mean one. */
    townAt(x: number, y: number): Town | null {
        if (!this.scene) return null;
        const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
        let best: Town | null = null;
        let least = 26;
        for (const town of this.towns) {
            const at = this.scene.locate(town.x, town.y);
            if (!at) continue;
            // Of two that are close, the larger one is meant.
            const away = Math.hypot(at.x * w - x, at.y * h - y) - Math.log10(Math.max(town.population, 10)) * 2;
            if (away < least) [best, least] = [town, away];
        }
        return best;
    }

    hold(on: boolean): void {
        this.holding = on;
    }
    zoom(by: number): void {
        this.hand = { ...this.hand, zoom: clamp(this.hand.zoom * by, 0.35, 2.4) };
        this.dirty = true;
    }
    drag(dx: number, dy: number): void {
        this.hand = dragged(this.hand, dx, dy, this.canvas.clientWidth, this.canvas.clientHeight);
        this.dirty = true;
    }

    /** Pictures of the story at other hours, drawn on the stage's own canvas between two frames. */
    shots(targets: readonly { t: number; view: View; canvas: HTMLCanvasElement }[]): void {
        if (!this.scene) return;
        for (const { t, view, canvas } of targets) {
            this.scene.shift = [0, 0];
            this.paint(t, view);
            const [w, h] = [this.canvas.width, this.canvas.height];
            const shape = canvas.width / canvas.height;
            const [cw, ch] = w / h > shape ? [h * shape, h] : [w, w / shape];
            const context = canvas.getContext('2d');
            context?.clearRect(0, 0, canvas.width, canvas.height);
            context?.drawImage(this.canvas, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
        }
        this.settle();
    }

    /** The parts of the stage that names must leave free, and where the land sits between them. */
    private blocked: { left: number; right: number; top: number; bottom: number }[] = [];
    private settle(): void {
        const box = this.stage.getBoundingClientRect();
        const style = getComputedStyle(this.stage);
        this.opening = [Number(style.getPropertyValue('--opening-x')), Number(style.getPropertyValue('--opening-y'))];
        const verse = this.stage.querySelector('.liberation-verse');
        this.above = verse ? (verse.getBoundingClientRect().top - box.top) / box.height : 1;
        this.blocked = [...this.stage.querySelectorAll('[data-over]')].map((element) => {
            const { left, right, top, bottom } = element.getBoundingClientRect();
            return { left: left - box.left - 6, right: right - box.left + 6, top: top - box.top - 6, bottom: bottom - box.top + 6 };
        });
    }

    /** The land's middle sits between the clock and the caption; before the film it also leaves room for the title. */
    private aim(phase: Status['phase']): void {
        if (!this.scene) return;
        const wide = this.canvas.clientWidth >= 768;
        if (phase === 'intro') {
            // Where the still picture that waits for the scene already shows it.
            this.place = this.opening;
        } else {
            // The whole country needs more room beside the clock than one front does.
            const whole = smooth(480, 860, this.now.view.far);
            const goal = phase === 'end' ? [0, 1 - this.above] : wide ? [-0.03 - 0.09 * whole, 0.14 + 0.08 * whole] : [0, 0.12];
            const k = this.still ? 1 : 0.05;
            this.place = [this.place[0] + (goal[0] - this.place[0]) * k, this.place[1] + (goal[1] - this.place[1]) * k];
        }
        this.scene.shift = [this.place[0] + this.hand.x, this.place[1] + this.hand.y];
    }

    private paint(t: number, view: View): void {
        // During the twelve days the sun follows the clock; the months before and after are told by daylight.
        const day = smooth(-30, -20, t) * (1 - smooth(335, 352, t));
        const real = hourOfDay(t);
        const hour = day >= 1 ? real : day <= 0 ? 10 : 10 + (real - 10) * day;
        this.scene?.draw({
            t, view, hour, wind: this.wind,
            cloud: t < 7 ? 0.34 + 0.4 * smooth(-26, 2, t) : 0.74 - 0.58 * smooth(7, 26, t) - 0.12 * smooth(560, 620, t),
            seams: smooth(606, 626, t),
            stands: LANDMARKS.map((mark) => spring((t - mark.t) / 7)),
        });
    }

    private readonly tick = (time: number): void => {
        this.frame = requestAnimationFrame(this.tick);
        const passed = Math.min(0.1, (time - this.last) / 1000 || 0);
        this.last = time;
        if (!this.visible || document.hidden || !this.scene) return;
        const { phase, playing } = this.status;
        if (!this.still) this.wind += passed;

        if (playing && !this.holding) this.second = this.onward(passed, time);
        // While the film runs, the camera comes back from where a hand turned it.
        if (playing && !this.holding) {
            const back = Math.exp(-passed * 0.8);
            const { turn, pitch, zoom, x, y } = this.hand;
            this.hand = { turn: turn * back, pitch: pitch * back, zoom: zoom ** back, x: x * back, y: y * back };
        }

        let { t, view } = filmAt(this.second, this.still && phase !== 'intro');
        if (phase === 'intro') view = { ...view, turn: view.turn + Math.sin(this.wind * 0.12) * 7 };
        // At the end the whole country draws back above the closing verse.
        if (phase === 'end') {
            const past = this.still ? 99 : this.wind - this.ended;
            const back = this.canvas.clientWidth >= 768 ? 0.5 : 0.24;
            view = { ...view, far: view.far * (1 + back * smooth(0, 3, past)), turn: view.turn + (this.still ? 0 : Math.sin(past * 0.1) * 6) };
        }
        // A visit to a town shows other hours; the voice stays with the film.
        const told = currentIndex(BEATS, t);
        if (this.visit) ({ t, view } = this.visiting(time));
        this.now = { t, view };
        const seen = { ...view, far: view.far * this.hand.zoom, pitch: clamp(view.pitch + this.hand.pitch, 14, 88), turn: view.turn + this.hand.turn };

        if (this.scene.resize(this.ratio) || this.dirty) this.settle();
        this.dirty = false;
        this.aim(phase);
        this.paint(t, seen);
        this.names?.draw(this.scene, t, seen.far, this.blocked);
        this.stage.style.setProperty('--film', String(this.second / FILM_SECONDS));
        this.lighten(passed);

        const moment = momentAr(t);
        const shares = this.sharesAt(t);
        const same = Math.abs(shares.free - this.status.shares.free) < 0.002 && Math.abs(shares.sdf - this.status.shares.sdf) < 0.002;
        const chapter = currentIndex(CHAPTERS, t);
        const beat = currentIndex(BEATS, t);
        if (beat !== this.status.beat) this.dirty = true;
        if (this.narrator.follow(told, this.second - startOf(told), playing && !this.holding && phase === 'film', this.status.speed, time)) this.second = startOf(told);
        this.tell({
            ...moment, chapter, beat,
            second: Math.floor(this.second),
            shares: same ? this.status.shares : shares,
            freed: Math.floor(this.freedAt(t) / 10) * 10,
            ...(phase === 'film' && this.second >= FILM_SECONDS ? { phase: 'end' as const, playing: false } : {}),
        });
        if (this.status.phase !== 'end') this.ended = this.wind;
        else if (phase !== 'end') this.dirty = true;
    };

    /** The voice leads, and the film goes with it. Without a voice it keeps its own time. */
    private onward(passed: number, time: number): number {
        const { speed } = this.status;
        const place = this.narrator.reads(speed) ? this.narrator.place : null;
        if (!place) return this.narrator.waits(speed, time) ? this.second : Math.min(FILM_SECONDS, this.second + passed * speed);
        const { telling, at } = place;
        const { second, pace } = filmWith(telling, at);
        // Some browsers tell a sound's time in steps, so the film runs at the voice's pace and is only drawn towards it.
        const own = this.second + passed * speed * pace;
        const next = Math.abs(second - own) > 0.7 ? second : own + (second - own) * 0.12;
        return Math.min(next, endOf(telling.first + telling.starts.length - 1) - 0.02);
    }

    private visiting(time: number): { t: number; view: View } {
        const { from, to, at, began } = this.visit as NonNullable<Player['visit']>;
        const passed = this.still ? 99 : (time - began) / 1000;
        const near: View = { x: to.x, y: to.y, far: 92, pitch: 34, turn: -10 + (this.still ? 0 : Math.max(0, passed - 2.6) * 1.1) };
        const k = ease(clamp(passed / 2.8));
        // Out and in again when the way is long, so the country is seen on the way.
        const way = Math.hypot(to.x - from.view.x, to.y - from.view.y);
        const view = between(from.view, near, k);
        view.far += Math.sin(k * Math.PI) * way * 0.7;
        const before = at - 9;
        const t = passed < 2.8 ? from.t + (before - from.t) * k : before + Math.min(1, (passed - 2.8) / 4.5) * 17;
        return { t: from.t === at ? at : t, view };
    }

    /** Fewer pixels when the device cannot keep up. */
    private lighten(passed: number): void {
        this.slow = this.slow * 0.96 + (passed > 0.03 ? 1 : 0) * 0.04;
        if (this.slow < 0.6 || this.ratio <= 0.8) return;
        this.ratio = Math.max(0.8, Math.min(this.ratio, window.devicePixelRatio || 1) * 0.8);
        this.slow = 0;
    }
}
