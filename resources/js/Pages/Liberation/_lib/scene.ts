import { LAND_BOX } from '@/Domain/liberation/clock';
import { nearCell, readGrid, type Hours } from '@/Domain/liberation/hours';
import { onScreen, viewMatrix, type Mat4, type View } from './camera';
import { buildLandmark, MODEL_STRIDE, type LandmarkId } from './landmarks';
import { CLOUDS, COMPOSE, HOURS_MIDDLE, LAND, MODELS, SHADOW, TOWNS, WALL, WAYS } from './shaders';

export type Rgb = readonly [number, number, number];

/** What the scene is painted with, from the theme; each colour is 0..1. */
export interface Palette {
    free: readonly [Rgb, Rgb];
    held: readonly [Rgb, Rgb];
    sdf: readonly [Rgb, Rgb];
    rock: readonly [Rgb, Rgb];
    fire: Rgb;
    ember: Rgb;
    gold: Rgb;
    apart: Rgb;
    way: Rgb;
    lamp: Rgb;
    stone: Rgb;
    cloud: Rgb;
    air: Rgb;
    cast: readonly [number, number, number, number];
    day: Rgb;
    dawn: Rgb;
    dusk: Rgb;
    sky: Rgb;
    nightSky: Rgb;
    /** 1 lets light add to the picture, 0 paints it on: a pale page has no room for added light. */
    shine: number;
}

export interface Way {
    /** In drawing units. */
    points: readonly (readonly [number, number])[];
    from: number;
    to: number;
    wide?: number;
}

export interface Town {
    x: number;
    y: number;
    /** 0..1 by its people. */
    size: number;
}

export interface Stand {
    id: LandmarkId;
    x: number;
    y: number;
    size: number;
}

export interface Moment {
    t: number;
    view: View;
    /** Seconds since the scene began, for wind, water and light. */
    wind: number;
    /** 0..24 */
    hour: number;
    /** How thick the low cloud is, 0..1. */
    cloud: number;
    /** How bright the healed seams are, 0..1. */
    seams: number;
    /** How far each landmark has risen, 0..1. */
    stands: readonly number[];
}

export const HIGH = 25;
export const LIFT = 4.2;
const DEEP = 22;
const MIDDLE = [LAND_BOX[0] + LAND_BOX[2] / 2, LAND_BOX[1] + LAND_BOX[3] / 2] as const;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from: number, to: number, value: number) => {
    const k = clamp((value - from) / (to - from));
    return k * k * (3 - 2 * k);
};
const mix3 = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** The outline's points, from the atlas path data (moves and relative lines). */
function ringsOf(path: string): [number, number][][] {
    return path.split(/(?=[Mm])/).filter(Boolean).map((part) => {
        const ring: [number, number][] = [];
        let at: [number, number] = [0, 0];
        for (const [, command, body] of part.matchAll(/([MmLl])([^MmLlZz]*)/g)) {
            const n = [...body.matchAll(/-?\d*\.?\d+/g)].map(Number);
            for (let i = 0; i + 1 < n.length; i += 2) {
                at = command === 'M' || command === 'L' ? [n[i], n[i + 1]] : [at[0] + n[i], at[1] + n[i + 1]];
                ring.push(at);
            }
        }
        return ring;
    });
}

interface Program {
    id: WebGLProgram;
    at: (name: string) => WebGLUniformLocation | null;
}

export class Scene {
    private readonly gl: WebGL2RenderingContext;
    private readonly programs: Record<'land' | 'wall' | 'shadow' | 'towns' | 'ways' | 'models' | 'clouds', Program>;
    private readonly textures: { land: WebGLTexture; hours: WebGLTexture; zones: WebGLTexture; shape: WebGLTexture; noise: WebGLTexture };
    private readonly grid: { vao: WebGLVertexArrayObject; count: number };
    private readonly quad: WebGLVertexArrayObject;
    private readonly wall: { vao: WebGLVertexArrayObject; count: number };
    private readonly towns: { vao: WebGLVertexArrayObject; count: number };
    private readonly ways: { vao: WebGLVertexArrayObject; count: number };
    private readonly models: { vao: WebGLVertexArrayObject; count: number; stand: Stand }[];
    private matrix: Mat4 = new Float32Array(16);
    private moment: Moment | null = null;
    /** Which part of the canvas the land should be centred on, from its middle. */
    shift: readonly [number, number] = [0, 0];

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private palette: Palette,
        private readonly hours: Hours,
        parts: { relief: readonly ImageBitmap[]; outline: string; towns: readonly Town[]; ways: readonly Way[]; stands: readonly Stand[]; fine: boolean },
    ) {
        const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
        if (!gl) throw new Error('WebGL2 is not available.');
        this.gl = gl;
        this.programs = {
            land: this.compile(LAND), wall: this.compile(WALL), shadow: this.compile(SHADOW), towns: this.compile(TOWNS),
            ways: this.compile(WAYS), models: this.compile(MODELS), clouds: this.compile(CLOUDS),
        };
        const rings = ringsOf(parts.outline);
        this.textures = { land: this.landTexture(parts.relief), hours: this.hoursTexture(), zones: this.zonesTexture(), shape: this.shapeTexture(parts.outline), noise: this.noiseTexture() };
        this.grid = this.gridOf(parts.fine ? 460 : 260);
        this.quad = this.vao([{ data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), sizes: [2], names: ['a_uv'] }], [this.programs.shadow, this.programs.clouds]);
        this.wall = this.wallOf(rings);
        this.towns = this.townsOf(parts.towns);
        this.ways = this.waysOf(parts.ways);
        this.models = parts.stands.map((stand) => {
            const data = buildLandmark(stand.id);
            return { stand, count: data.length / MODEL_STRIDE, vao: this.vao([{ data, sizes: [3, 3, 2], names: ['a_at', 'a_normal', 'a_hub'] }], [this.programs.models]) };
        });
    }

    repaint(palette: Palette): void {
        this.palette = palette;
    }

    /** Fits the canvas to its box; true if its size changed. */
    resize(limit: number): boolean {
        const ratio = Math.min(window.devicePixelRatio || 1, limit);
        const [w, h] = [Math.round(this.canvas.clientWidth * ratio), Math.round(this.canvas.clientHeight * ratio)];
        if (this.canvas.width === w && this.canvas.height === h) return false;
        this.canvas.width = w;
        this.canvas.height = h;
        return true;
    }

    /** How far the land at a point has risen at this moment. */
    private risen(x: number, y: number, t: number): number {
        const i = nearCell(this.hours, x, y);
        const free = smooth(0, 7, t - this.hours.fallen[i]);
        const sdf = smooth(0, 4, t - this.hours.taken[i]) * (1 - smooth(-1, 7, t - this.hours.joined[i]));
        return free + (0.55 - free) * sdf;
    }

    /** Where a point of the land, `over` units above it, is on the canvas, in parts of it. */
    locate(x: number, y: number, over = 0): { x: number; y: number; w: number } | null {
        const high = readGrid(this.hours, this.hours.high, x, y) / 255;
        const up = high * high * HIGH + this.risen(x, y, this.moment?.t ?? 0) * LIFT + over;
        return onScreen(this.matrix, x - MIDDLE[0], up, y - MIDDLE[1]);
    }

    draw(moment: Moment): void {
        const { gl, programs, palette } = this;
        const { width, height } = this.canvas;
        if (!width || !height) return;
        this.moment = moment;
        this.matrix = viewMatrix(moment.view, MIDDLE, width / height, this.shift);
        const px = window.devicePixelRatio ? width / this.canvas.clientWidth : 1;

        // The sun goes over the south, low and warm at both ends of the day; at night the moon stands in its place.
        const day = smooth(5.4, 7.6, moment.hour) * (1 - smooth(16.2, 18.2, moment.hour));
        const arc = clamp((moment.hour - 5.6) / 12.2);
        const low = 1 - Math.sin(arc * Math.PI);
        const bearing = (0.86 - arc * 1.62) * 1.05 + 0.32;
        const steep = day > 0.02 ? 0.26 + 0.62 * Math.sin(arc * Math.PI) : 0.62;
        // From the north-west the land reads as raised, whatever the hour: the light stays on that side and swings with the day.
        const angle = Math.PI * 1.22 + bearing * 0.62;
        const flat = Math.cos(steep);
        const sun: Rgb = [Math.cos(angle) * flat, Math.sin(steep), Math.sin(angle) * flat];
        const sunColor = mix3(mix3(palette.dusk, palette.dawn, arc < 0.5 ? 1 : 0), palette.day, smooth(0.95, 0.35, low));
        const nightLight: Rgb = [palette.nightSky[0] * 0.9, palette.nightSky[1] * 0.9, palette.nightSky[2] * 0.9];
        const light = mix3(nightLight, sunColor, day);
        const sky = mix3(palette.nightSky, palette.sky, day);
        const night = 1 - day;

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        [this.textures.land, this.textures.hours, this.textures.noise, this.textures.shape, this.textures.zones].forEach((texture, i) => {
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, texture);
        });

        const start = (program: Program): Program['at'] => {
            const { at } = program;
            gl.useProgram(program.id);
            gl.uniformMatrix4fv(at('u_view'), false, this.matrix);
            gl.uniform4f(at('u_box'), ...LAND_BOX);
            gl.uniform2f(at('u_middle'), MIDDLE[0], MIDDLE[1]);
            // Before the battle the lines stand where they stood on its eve.
            gl.uniform1f(at('u_t'), Math.max(0, moment.t));
            gl.uniform1f(at('u_wind'), moment.wind);
            gl.uniform1f(at('u_high'), HIGH);
            gl.uniform1f(at('u_lift'), LIFT);
            gl.uniform1f(at('u_deep'), DEEP);
            ['u_land', 'u_hours', 'u_noise', 'u_shape', 'u_zones'].forEach((name, i) => gl.uniform1i(at(name), i));
            gl.uniform3fv(at('u_sun'), sun);
            gl.uniform3fv(at('u_sun_color'), light);
            gl.uniform3fv(at('u_sky'), sky);
            gl.uniform3fv(at('u_air'), palette.air);
            gl.uniform1f(at('u_night'), night);
            gl.uniform1f(at('u_shine'), 1 - palette.shine);
            for (const name of ['fire', 'ember', 'gold', 'apart', 'way', 'lamp', 'stone'] as const) gl.uniform3fv(at(`u_${name}`), palette[name]);
            return at;
        };

        let at = start(programs.shadow);
        gl.uniform4f(at('u_cast'), ...palette.cast);
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(this.quad);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.enable(gl.DEPTH_TEST);
        at = start(programs.wall);
        gl.uniform3fv(at('u_rock'), palette.rock.flat());
        gl.bindVertexArray(this.wall.vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.wall.count);

        at = start(programs.land);
        gl.uniform3fv(at('u_free'), palette.free.flat());
        gl.uniform3fv(at('u_held'), palette.held.flat());
        gl.uniform3fv(at('u_sdf'), palette.sdf.flat());
        gl.uniform1f(at('u_px'), px);
        gl.uniform1f(at('u_seams'), moment.seams);
        gl.uniform1f(at('u_glow'), 0.55 + 0.45 * palette.shine);
        gl.bindVertexArray(this.grid.vao);
        gl.drawElements(gl.TRIANGLES, this.grid.count, gl.UNSIGNED_INT, 0);

        at = start(programs.models);
        gl.uniform1f(at('u_turn'), moment.wind * 0.35);
        for (const [i, model] of this.models.entries()) {
            if (!(moment.stands[i] > 0.01)) continue;
            // Seen from afar a landmark keeps enough size to be known.
            gl.uniform4f(at('u_stand'), model.stand.x, model.stand.y, model.stand.size * clamp(moment.view.far / 330, 0.75, 2.6), moment.stands[i]);
            gl.bindVertexArray(model.vao);
            gl.drawArrays(gl.TRIANGLES, 0, model.count);
        }

        // Light is laid over the land without hiding what stands before it.
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        at = start(programs.towns);
        gl.uniform1f(at('u_scale'), height * 3.4);
        gl.bindVertexArray(this.towns.vao);
        gl.drawArrays(gl.POINTS, 0, this.towns.count);

        at = start(programs.ways);
        gl.uniform1f(at('u_wide'), 0.0085);
        gl.bindVertexArray(this.ways.vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.ways.count);

        if (moment.cloud > 0.01) {
            at = start(programs.clouds);
            gl.uniform4f(at('u_cloud'), ...palette.cloud, moment.cloud);
            gl.uniform1f(at('u_cloud_high'), HIGH + 9);
            gl.bindVertexArray(this.quad);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.depthMask(true);
        gl.bindVertexArray(null);
    }

    dispose(): void {
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    private compile([vertex, fragment]: readonly [string, string]): Program {
        const { gl } = this;
        const id = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
            const shader = gl.createShader(type) as WebGLShader;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(id, shader);
        }
        gl.linkProgram(id);
        if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
            const logs = (gl.getAttachedShaders(id) ?? []).map((shader) => gl.getShaderInfoLog(shader)).join(' ');
            throw new Error(`The scene could not be built. ${gl.getProgramInfoLog(id) ?? ''} ${logs}`);
        }
        const found = new Map<string, WebGLUniformLocation | null>();
        return {
            id,
            at: (name) => {
                if (!found.has(name)) found.set(name, gl.getUniformLocation(id, name));
                return found.get(name) ?? null;
            },
        };
    }

    private texture(set: () => void, { repeat = false, mips = false } = {}): WebGLTexture {
        const { gl } = this;
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        set();
        if (mips) gl.generateMipmap(gl.TEXTURE_2D);
        const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        return texture;
    }

    /** The four pictures of the relief as the channels of one. */
    private landTexture(relief: readonly ImageBitmap[]): WebGLTexture {
        const { gl } = this;
        const sources = relief.map((part) => this.texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, part)));
        const { width: w, height: h } = relief[0];
        const target = this.texture(() => gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h));
        const frame = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
        const compose = this.compile(COMPOSE);
        gl.useProgram(compose.id);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        sources.forEach((source, i) => {
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, source);
        });
        gl.uniform1iv(compose.at('u_parts'), [0, 1, 2, 3]);
        gl.bindVertexArray(gl.createVertexArray());
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(frame);
        for (const source of sources) gl.deleteTexture(source);
        // Without its relief the map says nothing; the page then offers the written story.
        if (gl.getError() !== gl.NO_ERROR) throw new Error('The relief could not be loaded.');
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, target);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
        if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        return target;
    }

    private hoursTexture(): WebGLTexture {
        const { gl, hours } = this;
        const size = hours.cols * hours.rows;
        const data = new Float32Array(size * 4);
        const scaled = (value: number) => (clamp(value, -60, 720) - HOURS_MIDDLE) / HOURS_MIDDLE;
        for (let i = 0; i < size; i++) {
            data[i * 4] = scaled(hours.fallen[i]);
            data[i * 4 + 1] = scaled(hours.taken[i]);
            data[i * 4 + 2] = scaled(hours.joined[i]);
            data[i * 4 + 3] = hours.seams[i] / 256;
        }
        return this.texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, hours.cols, hours.rows, 0, gl.RGBA, gl.FLOAT, data));
    }

    private zonesTexture(): WebGLTexture {
        const { gl, hours } = this;
        const data = new Uint8Array(hours.zones.length * 4);
        hours.zones.forEach((zone, i) => {
            if (zone && zone < 4) data[i * 4 + zone - 1] = 255;
        });
        return this.texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hours.cols, hours.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data));
    }

    /** The country's shape, drawn once from its outline. */
    private shapeTexture(outline: string): WebGLTexture {
        const { gl } = this;
        const canvas = document.createElement('canvas');
        canvas.width = 2048;
        canvas.height = Math.round((2048 * LAND_BOX[3]) / LAND_BOX[2]);
        const context = canvas.getContext('2d') as CanvasRenderingContext2D;
        context.scale(canvas.width / LAND_BOX[2], canvas.height / LAND_BOX[3]);
        context.translate(-LAND_BOX[0], -LAND_BOX[1]);
        context.fillStyle = 'white';
        context.fill(new Path2D(outline));
        return this.texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas), { mips: true });
    }

    /** Smooth noise that repeats without a seam. */
    private noiseTexture(): WebGLTexture {
        const { gl } = this;
        const size = 128;
        const data = new Uint8Array(size * size);
        let seed = 7;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const layers = [8, 16, 32].map((cells) => ({ cells, values: Float32Array.from({ length: cells * cells }, random) }));
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                let sum = 0;
                layers.forEach(({ cells, values }, n) => {
                    const [px, py] = [(x / size) * cells, (y / size) * cells];
                    const [ix, iy] = [Math.floor(px), Math.floor(py)];
                    const [fx, fy] = [smooth(0, 1, px - ix), smooth(0, 1, py - iy)];
                    const at = (dx: number, dy: number) => values[((iy + dy) % cells) * cells + ((ix + dx) % cells)];
                    sum += ((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy) * [0.57, 0.29, 0.14][n];
                });
                data[y * size + x] = clamp((sum - 0.5) * 1.35 + 0.5) * 255;
            }
        }
        return this.texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, data), { repeat: true });
    }

    private vao(buffers: { data: Float32Array; sizes: number[]; names: string[] }[], programs: Program[]): WebGLVertexArrayObject {
        const { gl } = this;
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        for (const { data, sizes, names } of buffers) {
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            const stride = sizes.reduce((sum, size) => sum + size, 0) * 4;
            let offset = 0;
            names.forEach((name, i) => {
                for (const { id } of programs) {
                    const slot = gl.getAttribLocation(id, name);
                    if (slot < 0) continue;
                    gl.enableVertexAttribArray(slot);
                    gl.vertexAttribPointer(slot, sizes[i], gl.FLOAT, false, stride, offset);
                }
                offset += sizes[i] * 4;
            });
        }
        return vao;
    }

    private gridOf(cols: number) {
        const { gl } = this;
        const rows = Math.round((cols * LAND_BOX[3]) / LAND_BOX[2]);
        const data = new Float32Array((cols + 1) * (rows + 1) * 2);
        for (let y = 0, i = 0; y <= rows; y++) {
            for (let x = 0; x <= cols; x++, i += 2) {
                data[i] = x / cols;
                data[i + 1] = y / rows;
            }
        }
        const index = new Uint32Array(cols * rows * 6);
        for (let y = 0, i = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++, i += 6) {
                const a = y * (cols + 1) + x;
                const b = a + cols + 1;
                index.set([a, b, a + 1, a + 1, b, b + 1], i);
            }
        }
        const vao = this.vao([{ data, sizes: [2], names: ['a_uv'] }], [this.programs.land]);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
        return { vao, count: index.length };
    }

    private wallOf(rings: [number, number][][]) {
        const data: number[] = [];
        for (const ring of rings) {
            let run = 0;
            for (let i = 0; i < ring.length; i++) {
                const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
                const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
                if (!length) continue;
                const parts = Math.max(1, Math.ceil(length / 2));
                const side = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
                for (let k = 0; k < parts; k++) {
                    const [p, q] = [k / parts, (k + 1) / parts].map((n) => [a[0] + (b[0] - a[0]) * n, a[1] + (b[1] - a[1]) * n, run + length * n]);
                    for (const [point, up] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] as const) data.push(...point, up, ...side);
                }
                run += length;
            }
        }
        return { count: data.length / 6, vao: this.vao([{ data: new Float32Array(data), sizes: [4, 2], names: ['a_wall', 'a_side'] }], [this.programs.wall]) };
    }

    private townsOf(towns: readonly Town[]) {
        const data = new Float32Array(towns.length * 6);
        towns.forEach(({ x, y, size }, i) => {
            const cell = nearCell(this.hours, x, y);
            data.set([x, y, size, this.hours.fallen[cell], this.hours.taken[cell], this.hours.joined[cell]], i * 6);
        });
        return { count: towns.length, vao: this.vao([{ data, sizes: [3, 3], names: ['a_town', 'a_when'] }], [this.programs.towns]) };
    }

    private waysOf(ways: readonly Way[]) {
        const data: number[] = [];
        for (const { points, from, to, wide = 1 } of ways) {
            const line = curve(points);
            const run = [0];
            for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
            const total = run[run.length - 1];
            const edge = line.map(([x, y], i) => {
                const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
                const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
                return { x, y, nx: -(b[1] - a[1]) / l, ny: (b[0] - a[0]) / l, along: run[i] / total };
            });
            for (let i = 1; i < edge.length; i++) {
                const [a, b] = [edge[i - 1], edge[i]];
                for (const [p, side] of [[a, 1], [b, 1], [b, -1], [a, 1], [b, -1], [a, -1]] as const) {
                    data.push(p.x, p.y, p.nx * side, p.ny * side, p.along, from, to, wide, side, total);
                }
            }
        }
        return { count: data.length / 10, vao: this.vao([{ data: new Float32Array(data), sizes: [4, 4, 2], names: ['a_way', 'a_run', 'a_side'] }], [this.programs.ways]) };
    }
}

/** A smooth line through the points (Catmull-Rom), a step every two units. */
export function curve(points: readonly (readonly [number, number])[]): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < points.length - 1; i++) {
        const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
        const steps = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2));
        for (let k = 0; k < steps; k++) {
            const t = k / steps;
            const at = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
            out.push([at(0), at(1)]);
        }
    }
    const last = points[points.length - 1];
    out.push([last[0], last[1]]);
    return out;
}
