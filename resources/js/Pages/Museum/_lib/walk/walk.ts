import { reach } from '../turntable';
import { clamp, len, mix, smooth, sub, type V } from './maths';
import { closeOf, fovOf, halls, stops, swayOf, viewOf, type Thing, type View } from './plan';
import { Scene } from './scene';
import { FIRST_STATUS, type WalkStatus } from './status';

/** Seconds a tour stays at one stop. */
const HOLD = 7;
/** Seconds without a hand or a tour before the halls stop moving. */
const REST = 20;
/** What a tired device gives up, step by step: sharpness, then the mirror in the floor. */
const LEVELS = [{ sharp: 1, mirrors: true }, { sharp: 0.8, mirrors: true }, { sharp: 0.8, mirrors: false }, { sharp: 0.62, mirrors: false }];

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const blend = (a: number, b: number, t: number) => a + (b - a) * t;

/** How far a hand may turn a piece: a vessel all the way, a wide carving less, so that it stays on the screen. */
const reachOf = ({ piece, wide }: Thing) => (piece.outline ? Infinity : Math.min(reach(piece), 0.9 / wide));

/** The walk through the halls: where the visitor stands, what moves, and when it rests. */
export class Walk {
    private status = FIRST_STATUS;
    private readonly listeners = new Set<() => void>();
    private readonly scene: Scene;
    /** Still views that fade into each other, for whoever asks for less motion and for devices that cannot keep up. */
    private still: boolean;
    private level = 0;
    private readonly sharpest: number;
    private readonly watches: { disconnect: () => void }[];

    private view: View;
    private from: View;
    private crossing = false;
    private outdoors = true;
    private walked = 1;
    private span = 3;
    private held = 0;
    private trip = 0;

    private readonly doors = halls.map(() => 0);
    private readonly doorTo = halls.map(() => 0);
    private day: number;
    private dayTo: number;
    private look = { x: 0, y: 0 };
    private lookTo = { x: 0, y: 0 };
    private holding = false;
    private readonly turns = new Map<Thing, { turn: number; lean: number }>();
    private pace = 0;
    private touched = false;
    private near = 0;
    private zoom = 1;
    private zoomTo = 1;
    private slide: [number, number] = [0, 0];
    private hovered: Thing | null = null;
    private named: Thing | null = null;
    private told = 0;

    private clock = 0;
    private frame = 0;
    private last = 0;
    private idle = 0;
    private stale = true;
    private seen = true;
    private slow = 0;
    private crawl = 0;
    private capped = false;
    private begun = 0;
    private gone = false;

    constructor(private readonly stage: HTMLElement, private readonly canvas: HTMLCanvasElement, private readonly spot: HTMLElement, private readonly fill: HTMLElement, options: { dark: boolean; still: boolean }) {
        this.scene = new Scene(canvas, this.wake);
        this.still = options.still || !this.scene.strong;
        this.sharpest = this.scene.sharp;
        this.day = this.dayTo = options.dark ? 0 : 1;
        this.view = this.from = viewOf(stops[0], this.scene.aspect);
        const sight = new IntersectionObserver(([entry]) => {
            this.seen = entry.isIntersecting;
            this.wake();
        });
        const size = new ResizeObserver(() => this.wake());
        sight.observe(canvas);
        size.observe(canvas);
        this.watches = [sight, size];
        document.addEventListener('visibilitychange', this.wake);
        canvas.addEventListener('webglcontextlost', this.lost);
    }

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };
    snapshot = () => this.status;

    private tell(news: Partial<WalkStatus>) {
        this.status = { ...this.status, ...news };
        this.listeners.forEach((listener) => listener());
    }

    async load() {
        try {
            void this.wake();
            await Promise.all([document.fonts.load('700 40px Amiri', 'كنوز'), this.scene.open()]);
            await Promise.all([this.scene.load(-1), this.scene.load(0)]);
            if (this.gone) return;
            this.tell({ phase: 'front', there: true });
            this.wake();
            void this.scene.load(1).catch(() => {});
        } catch {
            if (!this.gone) this.tell({ phase: 'failed' });
        }
    }

    // ——— What the visitor asks for ———

    enter(touring = true) {
        if (this.status.phase !== 'front') return;
        this.tell({ phase: 'inside', touring: touring && !this.still });
        this.go(1);
    }

    step(way: 1 | -1) {
        const { at, story } = this.status;
        let to = at + way;
        // From story to story the entrances are passed by.
        while (story && stops[to] && !stops[to].thing) to += way;
        if (way < 0) this.tell({ touring: false });
        this.go(to);
    }

    go(to: number) {
        const { at, phase } = this.status;
        if (phase !== 'inside' || to < 1 || to >= stops.length || to === at) return;
        const [here, there] = [stops[at].hall, stops[to].hall];
        const trip = ++this.trip;
        this.held = 0;
        this.zoomTo = 1;
        this.touched = false;
        this.pace = 0;
        this.hovered = null;
        this.tell({ at: to, there: false });
        if (this.still || Math.abs(there - here) > 1) return void this.fade(to, trip);
        void this.scene.load(there).then(() => {
            if (trip !== this.trip || this.gone) return;
            this.from = this.view;
            this.outdoors = here < 0;
            this.crossing = here !== there;
            if (this.crossing) this.doorTo[Math.max(here, there)] = 1;
            const goal = viewOf(stops[to], this.scene.aspect), far = len(sub(goal.pos, this.from.pos));
            this.span = this.outdoors ? 5.4 : clamp(1.5 + far * 0.3 + Math.abs(goal.yaw - this.from.yaw) * 0.22, 2, 4.6);
            this.walked = 0;
            this.wake();
        }).catch(() => this.fail(trip));
    }

    /** Without a walk: the view fades out, and in again at the new place. */
    private async fade(to: number, trip: number) {
        this.stage.dataset.between = '';
        const ready = this.scene.load(stops[to].hall);
        try {
            await Promise.all([ready, new Promise((done) => window.setTimeout(done, 380))]);
        } catch {
            return this.fail(trip);
        }
        if (trip !== this.trip || this.gone) return;
        this.doors.fill(0);
        this.doorTo.fill(0);
        this.walked = 1;
        this.near = this.status.story ? 1 : 0;
        this.slide = [0, 0];
        this.zoom = 1;
        this.look = { x: 0, y: 0 };
        this.lookTo = { x: 0, y: 0 };
        this.arrive();
        window.setTimeout(() => delete this.stage.dataset.between, 60);
    }

    private fail(trip: number) {
        if (trip === this.trip && !this.gone) this.tell({ phase: 'failed' });
    }

    tour(on: boolean) {
        const end = this.status.at === stops.length - 1;
        this.held = 0;
        this.tell({ touring: on });
        if (on && end) this.go(1);
        this.wake();
    }

    /** Opens or closes the story of the piece one stands before. */
    read(open: boolean) {
        if (open && !stops[this.status.at].thing) return;
        this.held = 0;
        this.zoomTo = 1;
        this.touched = false;
        this.pace = 0;
        this.tell({ story: open });
        this.wake();
    }

    /** A press on the canvas: the piece under it tells its story. */
    press(x: number, y: number) {
        if (this.status.phase !== 'inside') return this.enter();
        const thing = this.scene.pick(x, y);
        if (!thing) return;
        const to = stops.findIndex((stop) => stop.thing === thing);
        if (to !== this.status.at) this.go(to);
        this.read(true);
    }

    hover(x: number, y: number) {
        if (this.status.phase !== 'inside' || this.walked < 1) return;
        const thing = this.scene.pick(x, y);
        if (thing === this.hovered) return;
        this.hovered = thing;
        this.canvas.dataset.over = thing ? 'piece' : '';
        this.wake();
    }

    leave() {
        this.hovered = null;
        this.wake();
    }

    hold(on: boolean) {
        this.holding = on;
        if (on) this.pace = 0;
        this.wake();
    }

    /** The hand moves over the canvas, in pixels: it looks round the hall, or turns the open piece. */
    drag(dx: number, dy: number, touch: boolean) {
        const { thing } = stops[this.status.at], tall = Math.max(1, this.canvas.clientHeight);
        if (!this.status.story || !thing) {
            const k = fovOf(this.scene.aspect) / tall;
            this.lookTo = { x: clamp(this.lookTo.x - dx * k, -0.9, 0.9), y: touch ? 0 : clamp(this.lookTo.y + dy * k, -0.4, 0.4) };
        } else if (thing.kind === 'frame') {
            const k = (2 * Math.tan(fovOf(this.scene.aspect) / 2) * len(sub(this.view.pos, thing.mid))) / tall;
            this.move(thing, -dx * k, dy * k);
        } else {
            const turned = this.turnOf(thing), most = reachOf(thing), low = thing.kind === 'relief' ? 0.32 : 0.18, k = 3 / Math.min(tall, this.canvas.clientWidth);
            this.touched = true;
            turned.turn = clamp(turned.turn + dx * k, -most, most);
            turned.lean = clamp(turned.lean + dy * k * 0.5, -low, low);
            this.pace = this.pace * 0.6 + dx * k * 24;
        }
        this.wake();
    }

    private move(thing: Thing, x: number, y: number) {
        const [w, h] = [(thing.wide / 2) * (1 - 1 / this.zoomTo), (thing.tall / 2) * (1 - 1 / this.zoomTo)];
        this.slide = [clamp(this.slide[0] + x, -w, w), clamp(this.slide[1] + y, -h, h)];
    }

    closer(step: number) {
        this.zoomTo = clamp(this.zoomTo * step, 1, 3.4);
        const { thing } = stops[this.status.at];
        if (thing) this.move(thing, 0, 0);
        this.wake();
    }

    light(dark: boolean) {
        this.dayTo = dark ? 0 : 1;
        if (this.still) this.day = this.dayTo;
        this.wake();
    }

    close() {
        this.gone = true;
        cancelAnimationFrame(this.frame);
        this.watches.forEach((watch) => watch.disconnect());
        document.removeEventListener('visibilitychange', this.wake);
        this.canvas.removeEventListener('webglcontextlost', this.lost);
        this.scene.close();
    }

    // ——— Moving ———

    private readonly lost = (event: Event) => {
        event.preventDefault();
        if (!this.gone) this.tell({ phase: 'failed' });
    };

    private readonly wake = () => {
        this.idle = 0;
        this.stale = true;
        if (this.frame || this.gone) return;
        this.last = performance.now();
        this.frame = requestAnimationFrame(this.tick);
    };

    private arrive() {
        const { hall } = stops[this.status.at];
        this.held = 0;
        this.crossing = false;
        this.doorTo.fill(0);
        this.scene.keep([hall - 1, hall, hall + 1]);
        for (const next of [hall + 1, hall - 1]) if (next >= 0 && next < halls.length) void this.scene.load(next).catch(() => {});
        this.tell({ there: true, touring: this.status.touring && this.status.at < stops.length });
        this.wake();
    }

    private turnOf = (thing: Thing) => {
        let turned = this.turns.get(thing);
        if (!turned) this.turns.set(thing, (turned = { turn: 0, lean: 0 }));
        return turned;
    };

    private advance(d: number) {
        const aspect = this.scene.aspect, stop = stops[this.status.at], { story, touring, phase } = this.status;
        this.clock += d;
        this.day += (this.dayTo - this.day) * Math.min(1, d * 3);
        if (Math.abs(this.dayTo - this.day) < 0.003) this.day = this.dayTo;
        if (!this.holding && !story) this.lookTo = { x: this.lookTo.x * Math.max(0, 1 - d * 1.6), y: this.lookTo.y * Math.max(0, 1 - d * 1.6) };
        const back = this.walked < 1 || story ? 0 : 1, k = Math.min(1, d * 7);
        this.look = { x: this.look.x + (this.lookTo.x * back - this.look.x) * k, y: this.look.y + (this.lookTo.y * back - this.look.y) * k };
        this.doors.forEach((open, i) => {
            const to = this.doorTo[i];
            if (open !== to) this.doors[i] = to ? Math.min(1, open + d / (i ? 1.1 : 2)) : Math.max(0, open - d / 1.1);
        });

        const goal = viewOf(stop, aspect);
        let view = goal;
        if (this.walked < 1) {
            this.walked = Math.min(1, this.walked + d / this.span);
            view = this.between(goal);
            if (this.walked === 1) this.arrive();
        } else {
            if (phase === 'inside' && !story && !this.holding) this.held += d;
            if (stop.thing && !this.still) {
                // Standing still, the head still moves a little.
                const r = Math.sin(this.clock * 0.33) * 0.14 * Math.min(1, this.held / 2.5), pos: V = [goal.pos[0] + Math.cos(goal.yaw) * r, goal.pos[1], goal.pos[2] + Math.sin(goal.yaw) * r], l = sub(stop.thing.mid, pos);
                view = { ...goal, pos, yaw: Math.atan2(l[0], -l[2]), pitch: Math.atan2(l[1], Math.hypot(l[0], l[2])) };
            }
        }
        this.approach(d, stop.thing, story);
        if (this.near > 0 && stop.thing) {
            const close = closeOf(stop.thing, aspect, this.zoom, this.slide), t = ease(this.near);
            view = this.toward(view, close, t);
        }
        this.view = { ...view, yaw: view.yaw + this.look.x, pitch: view.pitch + this.look.y };
        this.turn(d, stop.thing);
        // The words on the screen name the piece: its card fades meanwhile.
        if (this.named !== (stop.thing ?? null) && this.told <= 0) this.named = stop.thing ?? null;
        const telling = this.named && this.named === stop.thing && this.walked >= 1;
        this.told = this.still ? (telling ? 1 : 0) : clamp(this.told + (telling ? d : -d) * 2.5);
        if (touring && this.walked >= 1 && this.held > HOLD && !story) {
            if (this.status.at + 1 < stops.length) this.go(this.status.at + 1);
            else this.tell({ touring: false });
        }
    }

    private toward(a: View, b: View, t: number): View {
        const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
        return { pos: mix(a.pos, b.pos, t), yaw: a.yaw + turn * t, pitch: blend(a.pitch, b.pitch, t), shift: [blend(a.shift[0], b.shift[0], t), blend(a.shift[1], b.shift[1], t)] };
    }

    /** On the way: to the middle of the hall first when a door is ahead, eyes forward, then to the piece. */
    private between(goal: View): View {
        const { from, walked: t } = this, e = ease(t), across = this.crossing ? smooth(0, 0.6, e) : e, along = this.outdoors ? smooth(0.1, 1, e) : e;
        const sway = Math.sin(e * len(sub(goal.pos, from.pos)) * 4.1) * 0.012 * Math.sin(Math.PI * t);
        const pos: V = [blend(from.pos[0], goal.pos[0], across), blend(from.pos[1], goal.pos[1], e) + sway, blend(from.pos[2], goal.pos[2], along)];
        const away = 1 - smooth(0, 0.5, t), on = smooth(0.42, 1, t), ahead = goal.pos[2] - from.pos[2] < -1.2 && Math.sign(from.yaw) !== Math.sign(goal.yaw);
        return {
            pos,
            yaw: ahead ? from.yaw * away + goal.yaw * on : blend(from.yaw, goal.yaw, e),
            pitch: from.pitch * away + goal.pitch * on,
            shift: [from.shift[0] * away + goal.shift[0] * on, from.shift[1] * away + goal.shift[1] * on],
        };
    }

    /** Glides closer when a story opens, and back out before walking on. */
    private approach(d: number, thing: Thing | undefined, story: boolean) {
        const to = story && thing && this.walked > 0.72 ? 1 : 0;
        if (this.near !== to) this.near = this.still ? to : to ? Math.min(1, this.near + d / 1.15) : Math.max(0, this.near - d / 0.95);
        const gap = this.zoomTo - this.zoom;
        this.zoom = Math.abs(gap) < 0.003 ? this.zoomTo : this.zoom + gap * (this.still ? 1 : 1 - Math.exp(-d * 8));
        if (!to && this.zoomTo === 1) this.slide = [this.slide[0] * Math.max(0, 1 - d * 4), this.slide[1] * Math.max(0, 1 - d * 4)];
    }

    private turn(d: number, now: Thing | undefined) {
        if (now && !this.still && this.walked > 0.7) this.turnOf(now);
        for (const [thing, turned] of this.turns) {
            const own = thing === now, round = !!thing.piece.outline;
            if (own && this.touched && this.status.story) {
                if (!this.holding && Math.abs(this.pace) > 0.01) {
                    const most = reachOf(thing);
                    turned.turn = clamp(turned.turn + this.pace * d, -most, most);
                    this.pace *= Math.exp(-d * 4);
                }
                continue;
            }
            const rate = Math.min(1, d * 2.4);
            turned.lean -= turned.lean * rate;
            if (round) {
                if (own && !this.still && this.walked >= 1) turned.turn += d * 0.35;
                continue;
            }
            const sway = own && !this.still ? swayOf(thing) * (Math.sin(this.held * 0.75) + (this.status.story ? Math.sin(this.clock * 0.75) : 0)) : 0;
            turned.turn += (sway - turned.turn) * rate;
            if (!own && Math.abs(turned.turn) < 0.001) this.turns.delete(thing);
        }
    }

    private readonly tick = (now: number) => {
        // `frame` stays set meanwhile, so that waking here does not start a second loop.
        if (this.gone || !this.seen || document.hidden) return void (this.frame = 0);
        const gap = now - this.last, d = Math.min(0.05, gap / 1000);
        this.last = now;
        const waiting = this.scene.work(this.walked < 1 ? 2 : 6);
        if (this.status.phase !== 'loading' || this.scene.has(-1)) {
            this.begun += gap;
            if (!this.still && this.begun > 1500) this.measure(gap);
            const was = this.day;
            this.advance(d);
            if (!this.still || this.stale || waiting || this.holding || was !== this.day || this.zoom !== this.zoomTo) {
                this.stale = false;
                this.scene.draw({ view: this.view, day: this.day, doors: this.doors, turnOf: this.turnOf, story: this.near > 0 ? stops[this.status.at].thing ?? null : null, focus: ease(this.near), hover: this.hovered, named: this.named, told: this.told });
                this.mark();
            }
        }
        const { phase, touring } = this.status, busy = phase === 'loading' || !this.status.there || waiting || touring || this.walked < 1 || this.holding || this.day !== this.dayTo;
        this.idle = busy ? 0 : this.idle + d;
        if (this.idle > (this.still || phase === 'front' ? 1 : REST)) return void (this.frame = 0);
        this.frame = requestAnimationFrame(this.tick);
    };

    /** The small sign beside a piece that can be pressed, and the time left at this stop. */
    private mark() {
        const { thing } = stops[this.status.at], { touring, there, story } = this.status, box = thing && there && !story ? this.scene.boxOf(thing) : null;
        this.fill.style.transform = `scaleX(${touring && there ? clamp(this.held / HOLD) : 0})`;
        this.spot.toggleAttribute('data-on', box !== null);
        if (!box) return;
        const x = clamp(box.right, 40, this.canvas.clientWidth - 40), y = clamp(box.top, 40, this.canvas.clientHeight - 40);
        this.spot.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }

    /** Gives up a little beauty when frames come late, and the walk itself when nothing else helps. */
    private measure(gap: number) {
        this.crawl = gap > 110 ? this.crawl + 1 : Math.max(0, this.crawl - 0.25);
        if (this.crawl > 3) return this.settle();
        this.slow = this.slow * 0.95 + (gap > (this.capped ? 42 : 24) ? 0.05 : 0);
        if (this.slow < 0.45) return;
        this.slow = 0;
        if (this.level < LEVELS.length - 1) this.level++;
        else if (gap > 45) return this.settle();
        else {
            // A saving mode that shows thirty frames a second whatever is drawn: draw them well.
            this.capped = true;
            this.level = 0;
        }
        this.scene.sharp = Math.max(0.6, this.sharpest * LEVELS[this.level].sharp);
        this.scene.mirrors = LEVELS[this.level].mirrors;
    }

    private settle() {
        this.still = true;
        this.scene.mirrors = false;
        this.scene.sharp = Math.min(this.scene.sharp, 0.8);
        this.walked = 1;
        this.near = this.status.story ? 1 : 0;
        this.tell({ touring: false });
        this.arrive();
    }

    /** For measuring from outside. */
    get state() {
        return { still: this.still, level: this.level, walked: this.walked, near: this.near, sharp: this.scene.sharp };
    }
}
