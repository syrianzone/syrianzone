import { pictureUrl, shapeUrl, wallTexture } from '@/Domain/museum/collection';
import { turned } from '../turntable';
import { lampOf } from './light';
import { add, clamp, cross, dot, len, sub, type V } from './maths';
import { SURFACE, VEIL, type Chunk, type Material, type Mesh, type Veil } from './mesh';
import { DOOR, fovOf, front, hallAt, halls, roomFor, WALL, type Thing, type View } from './plan';
import { FIGURE, ROOM, SIGN, SKY, VEILS, VESSEL } from './shaders';

/** What to draw: where the eye stands, how light it is, and what is moving. */
export interface Frame {
    view: View;
    /** 1 by day, 0 by night. */
    day: number;
    /** How far the door into each hall is open. */
    doors: readonly number[];
    /** How a piece is turned, in radians. */
    turnOf: (thing: Thing) => { turn: number; lean: number };
    /** The piece whose story is open, and how much the room has stepped back for it. */
    story: Thing | null;
    focus: number;
    hover: Thing | null;
    /** The piece whose name is being told beside it: its card steps back that far. */
    named: Thing | null;
    told: number;
}

type Program = ((name: string) => WebGLUniformLocation | null) & { id: WebGLProgram };
interface Drawn {
    vao: WebGLVertexArrayObject;
    buffers: WebGLBuffer[];
    count: number;
}
interface Sign extends Drawn {
    picture: WebGLTexture;
    /** By day and by night. */
    tint: [number[], number[]];
    thing?: Thing;
}
interface Part {
    surfaces: [Material, Drawn][];
    floor: Drawn;
    door: Drawn;
    veils: [Veil, Drawn][];
    pictures: Map<string, Drawn>;
    vessels: Map<string, Drawn>;
    textures: Map<string, WebGLTexture>;
    signs: Sign[];
    gone: boolean;
}

const NEAR = 0.08, FAR = 170;
const VEIL_KIND: Record<Veil, number> = { shade: 0, beam: 1, glass: 2, halo: 3 };
/** How far a raised statue may turn away from the eye: nobody photographed its back. */
const LEEWAY = { plinth: 0.36, case: 0.58, relief: 0, frame: 0, lamp: 0 };
/** Enough points for the largest screens; more only heats the device. */
const MOST_POINTS = 3.6e6;

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

export class Scene {
    /** False without a graphics chip: such a device shows still views. */
    readonly strong: boolean;
    mirrors: boolean;
    sharp: number;
    private readonly gl: WebGL2RenderingContext;
    private readonly fine: EXT_texture_filter_anisotropic | null;
    private readonly room: Program;
    private readonly figure: Program;
    private readonly vessel: Program;
    private readonly sign: Program;
    private readonly veil: Program;
    private readonly sky: Program;
    private readonly nets: { near: Drawn; far: Drawn };
    private readonly screen: Drawn;
    private readonly shared = new Map<Material, WebGLTexture>();
    private readonly parts = new Map<number, Part>();
    private readonly loading = new Map<number, Promise<void>>();
    private jobs: (() => void)[] = [];
    private worker: Worker | null = null;
    private readonly waiting = new Map<number, (chunk: Chunk) => void>();
    private view: View = { pos: [0, 0, 0], yaw: 0, pitch: 0, shift: [0, 0] };
    private closed = false;

    /** `wanted` is called when there is something to hand to the graphics chip. */
    constructor(private readonly canvas: HTMLCanvasElement, private readonly wanted: () => void) {
        const wish = { alpha: false, antialias: true, powerPreference: 'low-power' } as const;
        const strong = canvas.getContext('webgl2', { ...wish, failIfMajorPerformanceCaveat: true });
        const gl = strong ?? canvas.getContext('webgl2', { ...wish, antialias: false });
        if (!gl) throw new Error('WebGL2 is not available.');
        this.gl = gl;
        this.strong = this.mirrors = strong !== null;
        this.sharp = Math.min(window.devicePixelRatio || 1, strong ? 2 : 1);
        this.fine = gl.getExtension('EXT_texture_filter_anisotropic');
        [this.room, this.figure, this.vessel, this.sign, this.veil, this.sky] = [ROOM, FIGURE, VESSEL, SIGN, VEILS, SKY].map((text) => this.program(text));
        this.nets = { near: this.net(90), far: this.net(34) };
        this.screen = this.net(1);
        this.shared.set('plain', this.texture(new ImageData(new Uint8ClampedArray([255, 255, 255, 255]), 1, 1)));
        try {
            this.worker = new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' });
            this.worker.onmessage = ({ data }: MessageEvent<{ hall: number; chunk: Chunk }>) => this.waiting.get(data.hall)?.(data.chunk);
            this.worker.onerror = () => this.bakeHere();
        } catch {
            this.worker = null;
        }
    }

    // ——— Loading: one part of the building at a time, a little in each frame ———

    /** The surfaces every hall shares. */
    async open() {
        await Promise.all((['slab', 'panel', 'plaster'] as const).map(async (name) => {
            const picture = await this.picture(wallTexture(name));
            this.later(() => {
                this.shared.set(name, this.texture(picture, true));
                picture.close();
            });
        }));
    }

    has = (hall: number) => this.parts.has(hall);

    load(hall: number): Promise<void> {
        let task = this.loading.get(hall);
        if (!task) {
            task = this.make(hall);
            task.catch(() => this.loading.delete(hall));
            this.loading.set(hall, task);
        }
        return task;
    }

    /** Lets go of every part but these. */
    keep(wanted: readonly number[]) {
        for (const [hall, part] of this.parts) {
            if (wanted.includes(hall)) continue;
            this.free(part);
            this.parts.delete(hall);
            this.loading.delete(hall);
        }
    }

    private later(job: () => void) {
        this.jobs.push(job);
        this.wanted();
    }

    /** Hands a few finished pictures to the graphics chip. Says whether more are waiting. */
    work(milliseconds: number): boolean {
        const end = performance.now() + milliseconds;
        do this.jobs.shift()?.();
        while (this.jobs.length && performance.now() < end);
        return this.jobs.length > 0;
    }

    private bake(hall: number): Promise<Chunk> {
        return new Promise((done, fail) => {
            this.waiting.set(hall, (chunk) => {
                this.waiting.delete(hall);
                done(chunk);
            });
            if (this.worker) this.worker.postMessage(hall);
            else import('./build').then(({ build }) => this.waiting.get(hall)?.(build(hall))).catch(fail);
        });
    }

    /** Where workers are not allowed, the page works the light out itself. */
    private bakeHere() {
        this.worker?.terminate();
        this.worker = null;
        void import('./build').then(async ({ build }) => {
            for (const [hall, done] of [...this.waiting]) {
                await nextFrame();
                done(build(hall));
            }
        });
    }

    private async make(hall: number) {
        const chunk = await this.bake(hall);
        if (this.closed) return;
        await new Promise<void>((done) => {
            const surface = (mesh: Mesh) => this.mesh(mesh.corners, mesh.order, SURFACE, [[3, 0], [2, 3], [3, 5], [3, 8], [1, 11]]);
            const list = <K extends string>(meshes: Partial<Record<K, Mesh>>, make: (mesh: Mesh) => Drawn) => Object.entries<Mesh | undefined>(meshes).flatMap(([name, mesh]) => (mesh ? [[name as K, make(mesh)] as [K, Drawn]] : []));
            this.later(() => {
                const things = hall < 0 ? [] : halls[hall].things;
                const part: Part = {
                    surfaces: list(chunk.surfaces, surface),
                    floor: surface(chunk.floor),
                    door: surface(chunk.door),
                    pictures: new Map(list(chunk.pictures, surface)),
                    veils: list(chunk.veils, (mesh) => this.mesh(mesh.corners, mesh.order, VEIL, [[3, 0], [2, 3], [1, 5]])),
                    vessels: new Map(),
                    textures: new Map(),
                    signs: [],
                    gone: false,
                };
                this.parts.set(hall, part);
                this.name(part, hall);
                for (const thing of things) {
                    this.later(() => !part.gone && this.label(part, thing));
                    void this.dress(part, thing);
                }
                done();
            });
        });
    }

    private async dress(part: Part, { piece }: Thing) {
        const jobs: [string, string, boolean][] = [[piece.id, pictureUrl(piece.id, true), true]];
        if (piece.form === 'figure') jobs.push([`${piece.id}-shape`, shapeUrl(piece.id), false]);
        await Promise.all(jobs.map(async ([name, url, large]) => {
            const picture = await this.picture(url, large);
            this.later(() => {
                if (!part.gone) part.textures.set(name, this.texture(picture, false, large));
                picture.close();
            });
        })).catch(() => {});
        if (piece.outline) {
            const { corners, order } = turned(piece.outline, piece.ratio);
            this.later(() => !part.gone && part.vessels.set(piece.id, this.mesh(corners, new Uint32Array(order), 8, [[3, 0], [3, 3], [2, 6]])));
        }
    }

    private async picture(url: string, large = false) {
        const answer = await fetch(url);
        if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
        const file = await answer.blob(), plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;
        const picture = await createImageBitmap(file, plain);
        // A phone has little memory, and a small screen.
        if (!large || Math.min(window.innerWidth, window.innerHeight) > 500 || picture.width * picture.height < 5e5) return picture;
        const small = await createImageBitmap(picture, { ...plain, resizeWidth: Math.round(picture.width * 0.8), resizeHeight: Math.round(picture.height * 0.8), resizeQuality: 'medium' }).catch(() => null);
        if (!small) return picture;
        picture.close();
        return small;
    }

    // ——— Words in the halls ———

    private lettering(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void) {
        const sheet = document.createElement('canvas');
        Object.assign(sheet, { width, height });
        const pen = sheet.getContext('2d')!;
        pen.direction = 'rtl';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        draw(pen);
        return this.texture(sheet);
    }

    /** Raised metal letters over a door: the name of the museum, then of the hall behind it. */
    private name(part: Part, hall: number) {
        if (hall === halls.length - 1) return;
        const words = hall < 0 ? 'كنوز سوريا' : halls[hall + 1].era.name, z = hall < 0 ? 0.05 : halls[hall].to + 0.045, y = hall < 0 ? 5.62 : 4.5;
        const picture = this.lettering(1400, 380, (pen) => {
            let size = 250;
            do pen.font = `700 ${size}px Amiri, serif`;
            while (pen.measureText(words).width > 1330 && (size -= 6) > 60);
            for (const [d, colour] of [[9, 'rgb(0 0 0 / 0.16)'], [6, 'rgb(0 0 0 / 0.3)'], [3, '#6b6b6b']] as const) {
                pen.fillStyle = colour;
                pen.fillText(words, 700 + d * 0.6, 178 + d);
            }
            pen.fillStyle = '#fff';
            pen.fillText(words, 700, 178);
        });
        const w = hall < 0 ? 3.1 : 1.45, h = (w * 380) / 1400;
        part.signs.push({
            ...this.card([[-w, y - h, z], [w, y - h, z], [w, y + h, z], [-w, y + h, z]]),
            picture,
            tint: hall < 0 ? [[0.36, 0.27, 0.17, 1], [1, 0.84, 0.56, 1]] : [[0.24, 0.2, 0.16, 0.92], [1, 0.87, 0.66, 0.95]],
        });
    }

    /** The small card beside a piece. */
    private label(part: Part, thing: Thing) {
        const { piece, kind, mid, base, wide } = thing, f = front(thing), r: V = [f[2], 0, -f[0]];
        if (kind === 'lamp') return;
        const picture = this.lettering(384, 216, (pen) => {
            pen.fillStyle = '#fff';
            pen.fillRect(0, 0, 384, 216);
            pen.fillStyle = '#2b2521';
            let size = 62;
            do pen.font = `700 ${size}px Amiri, serif`;
            while (pen.measureText(piece.name).width > 340 && size-- > 22);
            pen.fillText(piece.name, 192, 86);
            pen.fillStyle = '#6f5a36';
            pen.font = `600 27px ${getComputedStyle(document.body).fontFamily}`;
            pen.fillText(piece.when, 192, 160, 340);
        });
        const at = (x: number, y: number, d: number): V => add(add([mid[0], y, mid[2]], r, x), f, d);
        const flat = kind === 'frame' || kind === 'relief', x = flat ? -wide / 2 - 0.52 : 0, y = flat ? 1.35 : Math.max(0.24, base - 0.22);
        const d = kind === 'frame' ? 0.02 : kind === 'relief' ? -0.07 : (wide > 1 ? Math.min(0.9, wide + 0.2) : Math.max(0.64, wide + 0.2)) / 2 + 0.006;
        part.signs.push({ ...this.card([at(x - 0.2, y - 0.1125, d), at(x + 0.2, y - 0.1125, d), at(x + 0.2, y + 0.1125, d), at(x - 0.2, y + 0.1125, d)]), picture, thing, tint: [[0.99, 0.985, 0.97, 1], [0.6, 0.55, 0.47, 1]] });
    }

    // ——— Drawing ———

    get aspect() {
        return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    }

    /** From the halls to the screen; `mirror` sees them upside down under the floor. */
    private matrix(mirror: boolean) {
        const { pos, yaw, pitch, shift } = this.view, k = 1 / Math.tan(fovOf(this.aspect) / 2), kx = k / this.aspect;
        const [right, up, ahead] = this.axes(yaw, pitch), a = (FAR + NEAR) / (FAR - NEAR), b = (2 * FAR * NEAR) / (FAR - NEAR);
        const m = new Float32Array(16);
        for (let c = 0; c < 4; c++) {
            const of = (axis: V) => (c < 3 ? axis[c] : -dot(axis, pos)) * (mirror && c === 1 ? -1 : 1), z = of(ahead);
            m.set([of(right) * kx + z * shift[0], of(up) * k + z * shift[1], z * a - (c === 3 ? b : 0), z], c * 4);
        }
        return m;
    }

    private axes(yaw: number, pitch: number): [V, V, V] {
        const ahead: V = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], right: V = [Math.cos(yaw), 0, Math.sin(yaw)];
        return [right, cross(right, ahead), ahead];
    }

    /** Whether a ball round this place can be on the screen. */
    private inView(at: V, r: number) {
        const { pos, yaw, pitch } = this.view, l = sub(at, pos), d = len(l);
        if (d < r + 0.5) return true;
        const half = Math.atan(Math.tan(fovOf(this.aspect) / 2) * Math.hypot(1.55, 1.38 * this.aspect));
        return Math.acos(clamp(dot(l, this.axes(yaw, pitch)[2]) / d, -1, 1)) < half + Math.asin(Math.min(1, r / d));
    }

    draw(frame: Frame) {
        const { gl, canvas } = this, { clientWidth, clientHeight } = canvas;
        const k = Math.min(this.sharp, Math.sqrt(MOST_POINTS / Math.max(1, clientWidth * clientHeight)));
        const wide = Math.max(1, Math.round(clientWidth * k)), high = Math.max(1, Math.round(clientHeight * k));
        if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
        this.view = frame.view;
        gl.viewport(0, 0, wide, high);
        const { day } = frame;
        gl.clearColor(0.05 + 0.86 * day, 0.05 + 0.84 * day, 0.06 + 0.78 * day, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.activeTexture(gl.TEXTURE0);

        const here = hallAt(frame.view.pos[2]);
        // Part n ends with the door into hall n + 1.
        const gate = (n: number) => this.inView([0, DOOR.high / 2, (n < 0 ? 0 : halls[n].to) - WALL / 2], 2.6);
        const seen = [here, ...(here + 1 < halls.length && frame.doors[here + 1] > 0.01 && gate(here) ? [here + 1] : []), ...(here >= 0 && gate(here - 1) ? [here - 1] : [])];
        const parts = seen.flatMap((n) => {
            const part = this.parts.get(n);
            return part ? [[n, part] as const] : [];
        });
        if (here < 0) this.paintSky(false, day);
        if (this.mirrors) this.pass(true, frame, parts);
        this.pass(false, frame, parts);
    }

    private paintSky(mirror: boolean, day: number) {
        const { gl, sky } = this, { yaw, pitch, shift } = this.view, k = 1 / Math.tan(fovOf(this.aspect) / 2), kx = k / this.aspect;
        const [r, u, a] = this.axes(yaw, pitch), s = mirror ? -1 : 1;
        gl.useProgram(sky.id);
        gl.depthMask(false);
        gl.disable(gl.BLEND);
        const last = [0, 1, 2].map((i) => a[i] - (r[i] * shift[0]) / kx - (u[i] * shift[1]) / k);
        gl.uniformMatrix3fv(sky('uRay'), false, [r[0] / kx, (r[1] / kx) * s, r[2] / kx, u[0] / k, (u[1] / k) * s, u[2] / k, last[0], last[1] * s, last[2]]);
        gl.uniform1f(sky('uDay'), day);
        this.show(this.screen);
        gl.depthMask(true);
    }

    private show({ vao, count }: Drawn) {
        this.gl.bindVertexArray(vao);
        this.gl.drawElements(this.gl.TRIANGLES, count, this.gl.UNSIGNED_INT, 0);
    }

    private pass(mirror: boolean, frame: Frame, parts: (readonly [number, Part])[]) {
        const { gl, room, veil, sign } = this, { day, focus, view } = frame, matrix = this.matrix(mirror), mood = (mirror ? 0.8 : 1) * (1 - (0.52 - 0.2 * day) * focus);
        gl.useProgram(room.id);
        gl.uniformMatrix4fv(room('uView'), false, matrix);
        gl.uniform3f(room('uSlide'), 0, 0, 1);
        gl.uniform1f(room('uDay'), day);
        gl.uniform1f(room('uMood'), mood);
        gl.uniform3fv(room('uEye'), view.pos);
        gl.uniform1f(room('uGlass'), 0);
        gl.disable(gl.BLEND);
        for (const [, part] of parts) {
            for (const [name, drawn] of part.surfaces) {
                const texture = this.shared.get(name);
                if (!texture) continue;
                gl.bindTexture(gl.TEXTURE_2D, texture);
                this.show(drawn);
            }
        }
        for (const [hall, part] of parts) {
            for (const thing of hall < 0 ? [] : halls[hall].things) {
                const drawn = part.pictures.get(thing.piece.id), texture = part.textures.get(thing.piece.id);
                if (!drawn || !texture || !this.inView(thing.mid, Math.hypot(thing.wide, thing.tall) / 2)) continue;
                gl.uniform1f(room('uMood'), thing === frame.story ? 1 : mood * (thing === frame.hover ? 1.14 : 1));
                gl.bindTexture(gl.TEXTURE_2D, texture);
                this.show(drawn);
            }
        }
        gl.uniform1f(room('uMood'), mood);
        gl.bindTexture(gl.TEXTURE_2D, this.shared.get('plain')!);
        for (const [n, part] of parts) {
            if (n === halls.length - 1) continue;
            const slide = frame.doors[n + 1] * DOOR.half * 0.98, z = (n < 0 ? 0 : halls[n].to) - WALL / 2;
            for (const side of [1, -1]) {
                gl.uniform3f(room('uSlide'), side * slide, z, side);
                this.show(part.door);
            }
        }
        gl.uniform3f(room('uSlide'), 0, 0, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (!mirror) {
            // Under the open sky the water mirrors the sky too.
            gl.uniform1f(room('uGlass'), this.mirrors ? 0.56 - 0.14 * day : 0);
            gl.bindTexture(gl.TEXTURE_2D, this.shared.get('slab') ?? this.shared.get('plain')!);
            for (const [, part] of parts) this.show(part.floor);
        }

        const laid = (kind: Veil, tint: [number, number, number, number]) => {
            gl.useProgram(veil.id);
            gl.uniformMatrix4fv(veil('uView'), false, matrix);
            gl.uniform1i(veil('uKind'), VEIL_KIND[kind]);
            gl.uniform4fv(veil('uTint'), tint);
            for (const [, part] of parts) for (const [name, drawn] of part.veils) if (name === kind) this.show(drawn);
        };
        gl.depthMask(false);
        laid('shade', [0, 0, 0, (0.95 - 0.35 * day) * (1 - 0.4 * focus)]);
        gl.useProgram(sign.id);
        gl.uniformMatrix4fv(sign('uView'), false, matrix);
        for (const [, part] of parts) {
            for (const drawn of part.signs) {
                const [light, dark] = drawn.tint, k = 1 - 0.5 * focus, seen = drawn.thing && drawn.thing === frame.named ? 1 - frame.told : 1;
                if (seen <= 0) continue;
                gl.uniform4f(sign('uTint'), (dark[0] + (light[0] - dark[0]) * day) * k, (dark[1] + (light[1] - dark[1]) * day) * k, (dark[2] + (light[2] - dark[2]) * day) * k, (dark[3] + (light[3] - dark[3]) * day) * seen);
                gl.bindTexture(gl.TEXTURE_2D, drawn.picture);
                this.show(drawn);
            }
        }
        gl.depthMask(true);
        for (const [hall, part] of parts) for (const thing of hall < 0 ? [] : halls[hall].things) if (thing.kind !== 'frame') this.stand(thing, part, frame, matrix, mirror, mood);
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE);
        if (day < 0.97) laid('beam', [1, 0.8, 0.54, 0.085 * (1 - day) * (1 - 0.6 * focus)]);
        laid('halo', [1, 0.72, 0.36, 0.5 - 0.32 * day]);
        laid('glass', [1, 0.98, 0.94, 0.55 + 0.45 * day]);
        gl.depthMask(true);
    }

    /** A statue, a relief or a vessel in its place. */
    private stand(thing: Thing, part: Part, frame: Frame, matrix: Float32Array, mirror: boolean, mood: number) {
        const { gl } = this, { piece, mid, tall, kind } = thing, { view, day } = frame, picture = part.textures.get(piece.id), shape = part.textures.get(`${piece.id}-shape`), pot = part.vessels.get(piece.id);
        if (!picture || (piece.outline ? !pot : !shape) || !this.inView(mid, Math.max(thing.wide, tall) / 1.6)) return;
        const { turn, lean } = frame.turnOf(thing), eye = Math.atan2(view.pos[0] - mid[0], view.pos[2] - mid[2]);
        let away = thing.face - eye;
        away = Math.atan2(Math.sin(away), Math.cos(away));
        const a = (kind === 'relief' || piece.outline ? thing.face : eye + clamp(away, -LEEWAY[kind], LEEWAY[kind]) * 0.92) + turn;
        // Turned on its own axis, then leant towards the eye or away from it.
        const ce = Math.cos(eye), se = Math.sin(eye), cb = Math.cos(a - eye), sb = Math.sin(a - eye), cl = Math.cos(lean), sl = Math.sin(lean);
        const place = [[cb, sb * sl, -sb * cl], [0, cl, sl], [sb, -cb * sl, cb * cl]].flatMap(([x, y, z]) => [(x * ce + z * se) * tall, y * tall, (z * ce - x * se) * tall, 0]);
        const program = piece.outline ? this.vessel : this.figure, own = thing === frame.story;
        // Beside its story a relief comes off the wall a little, to have room to turn.
        const room = roomFor(thing, a - thing.face, lean), out = Math.max(room.out, kind === 'relief' && own ? 0.5 * frame.focus : 0), f = front(thing);
        gl.useProgram(program.id);
        gl.uniformMatrix4fv(program('uView'), false, matrix);
        gl.uniformMatrix4fv(program('uPlace'), false, [...place, mid[0] + f[0] * out, mid[1] + room.up - (kind === 'plinth' || kind === 'case' ? 0.008 : 0), mid[2] + f[2] * out, 1]);
        gl.uniform3fv(program('uEye'), view.pos);
        gl.uniform3fv(program('uLamp'), lampOf(thing).at);
        gl.uniform3f(program('uTint'), 1.1 + 0.05 * day, 1.0 + 0.12 * day, 0.86 + 0.23 * day);
        gl.uniform1f(program('uMood'), own ? 1 : mood * (thing === frame.hover ? 1.16 : 1));
        gl.uniform1f(program('uGleam'), piece.gleam ?? (piece.outline ? 0.5 : 0.12));
        gl.bindTexture(gl.TEXTURE_2D, picture);
        if (pot) {
            gl.uniform1f(program('uLit'), kind === 'lamp' ? 1.15 - 0.5 * day : 0);
            this.show(pot);
            return;
        }
        gl.uniform1f(program('uRatio'), piece.ratio);
        gl.uniform1f(program('uDeep'), piece.deep ?? 0.25);
        gl.uniform1i(program('uShape'), 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, shape!);
        gl.activeTexture(gl.TEXTURE0);
        const net = !mirror && len(sub(mid, view.pos)) < 5.5 ? this.nets.near : this.nets.far;
        for (const back of mirror ? [0] : [1, 0]) {
            gl.uniform1f(program('uBack'), back);
            this.show(net);
        }
    }

    // ——— Finding a piece on the screen ———

    /** The box a piece fills on the canvas, in its own pixels. */
    boxOf({ mid, wide, tall, face }: Thing) {
        const m = this.matrix(false), { clientWidth, clientHeight } = this.canvas;
        let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const x of [-wide / 2, wide / 2]) {
            for (const y of [-tall / 2, tall / 2]) {
                const p = [mid[0] + Math.cos(face) * x, mid[1] + y, mid[2] - Math.sin(face) * x, 1];
                const [sx, sy, , w] = [0, 1, 2, 3].map((row) => p.reduce((sum, v, c) => sum + v * m[c * 4 + row], 0));
                if (w < 0.2) return null;
                const [px, py] = [((sx / w + 1) * clientWidth) / 2, ((1 - sy / w) * clientHeight) / 2];
                [left, top, right, bottom] = [Math.min(left, px), Math.min(top, py), Math.max(right, px), Math.max(bottom, py)];
            }
        }
        return { left, top, right, bottom };
    }

    /** The nearest piece under a point of the canvas. */
    pick(x: number, y: number): Thing | null {
        const here = hallAt(this.view.pos[2]), pad = 10;
        const hit = (here < 0 ? [] : halls[here].things).filter((thing) => {
            const box = this.boxOf(thing);
            return box && x > box.left - pad && x < box.right + pad && y > box.top - pad && y < box.bottom + pad;
        });
        const far = ({ mid }: Thing) => len(sub(mid, this.view.pos));
        return hit.sort((a, b) => far(a) - far(b))[0] ?? null;
    }

    // ——— The graphics chip ———

    close() {
        this.closed = true;
        this.jobs = [];
        this.worker?.terminate();
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    private free(part: Part) {
        const { gl } = this;
        part.gone = true;
        for (const { vao, buffers } of [...part.surfaces.map(([, d]) => d), part.floor, part.door, ...part.veils.map(([, d]) => d), ...part.pictures.values(), ...part.vessels.values(), ...part.signs]) {
            gl.deleteVertexArray(vao);
            buffers.forEach((buffer) => gl.deleteBuffer(buffer));
        }
        for (const texture of [...part.textures.values(), ...part.signs.map(({ picture }) => picture)]) gl.deleteTexture(texture);
    }

    private program([vertex, fragment]: readonly [string, string]): Program {
        const { gl } = this, id = gl.createProgram(), known = new Map<string, WebGLUniformLocation | null>();
        for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, text);
            gl.compileShader(shader);
            gl.attachShader(id, shader);
        }
        gl.linkProgram(id);
        if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id) ?? 'The shaders did not link.');
        const find = (name: string) => {
            if (!known.has(name)) known.set(name, gl.getUniformLocation(id, name));
            return known.get(name) ?? null;
        };
        return Object.assign(find, { id });
    }

    private mesh(corners: Float32Array, order: Uint32Array, stride: number, slots: [size: number, from: number][]): Drawn {
        const { gl } = this, vao = gl.createVertexArray(), buffers = [gl.createBuffer(), gl.createBuffer()];
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
        gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
        slots.forEach(([size, from], slot) => {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride * 4, from * 4);
        });
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return { vao, buffers, count: order.length };
    }

    private card(c: V[]) {
        const uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
        return this.mesh(new Float32Array(c.flatMap((p, i) => [...p, ...uv[i]])), new Uint32Array([0, 1, 2, 0, 2, 3]), 5, [[3, 0], [2, 3]]);
    }

    /** A square net of points, for the shapes raised from photographs. */
    private net(size: number) {
        const corners: number[] = [], order: number[] = [];
        for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) corners.push(i / size - 0.5, j / size - 0.5);
        for (let j = 0; j < size; j++) {
            for (let i = 0; i < size; i++) {
                const a = j * (size + 1) + i, b = a + size + 1;
                order.push(a, a + 1, b + 1, a, b + 1, b);
            }
        }
        return this.mesh(new Float32Array(corners), new Uint32Array(order), 2, [[2, 0]]);
    }

    private texture(source: TexImageSource, repeat = false, smooth = true) {
        const { gl, fine } = this, texture = gl.createTexture(), way = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        if (smooth) gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, way);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, way);
        if (fine && smooth) gl.texParameteri(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        return texture;
    }
}
