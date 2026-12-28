import { pictureUrl, shapeUrl, type Piece } from '@/Domain/museum/collection';

/** Where the eye stands, for a piece one unit tall. */
const FAR = 3.2;
const FOV = 0.44;
const GRID = 110;
const SIDES = 64;
const MOST = 3;
/** A photograph shows the sides of a vessel squeezed. Taking a little less of it keeps the pattern from smearing there. */
const WRAP = 0.84;

const TOOLS = `
vec3 open(vec3 c) { return pow(c, vec3(2.2)); }
vec3 show(vec3 c) { return pow(clamp(c / (1.0 + max(max(c.r, c.g), c.b) * 0.2) * 1.14, 0.0, 1.0), vec3(1.0 / 2.2)); }
const vec3 LAMP = vec3(-0.45, 0.66, 0.6);
`;

/** A thing raised from its photograph: a front and a back that meet at the outline. */
const FIGURE = {
    vertex: `#version 300 es
layout(location = 0) in vec2 aCorner;
uniform mat4 uView, uPlace;
uniform float uRatio, uDeep, uBack;
uniform sampler2D uShape;
out vec2 vUv; out vec3 vAt; out vec3 vFacing;
float rise(vec2 uv) {
    vec4 s = textureLod(uShape, uv, 0.0);
    return uBack > 0.5 ? -s.g : s.r;
}
void main() {
    vUv = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
    vec2 px = 1.6 / vec2(textureSize(uShape, 0));
    float dx = rise(vUv + vec2(px.x, 0.0)) - rise(vUv - vec2(px.x, 0.0));
    float dy = rise(vUv - vec2(0.0, px.y)) - rise(vUv + vec2(0.0, px.y));
    vec3 n = vec3(-dx * uDeep / (2.0 * px.x * uRatio), -dy * uDeep / (2.0 * px.y), 1.0);
    vec4 at = uPlace * vec4(aCorner * vec2(uRatio, 1.0), rise(vUv) * uDeep, 1.0);
    vAt = at.xyz;
    vFacing = mat3(uPlace) * (uBack > 0.5 ? -n : n);
    gl_Position = uView * at;
}`,
    fragment: `#version 300 es
precision highp float;
${TOOLS}
in vec2 vUv; in vec3 vAt; in vec3 vFacing;
uniform sampler2D uPicture;
uniform float uBack, uGleam, uEye;
out vec4 oColour;
void main() {
    vec4 t = texture(uPicture, vUv);
    if (t.a < 0.4) discard;
    vec3 n = normalize(vFacing), view = normalize(vec3(0.0, 0.0, uEye) - vAt), lamp = normalize(LAMP);
    float l = dot(n, lamp) * 0.5 + 0.5;
    vec3 paint = open(t.rgb);
    vec3 c = paint * mix(0.6, 1.24, l * l) * mix(1.0, 0.6, uBack);
    c += paint * pow(max(0.0, dot(n, normalize(lamp + view))), 26.0) * uGleam;
    float a = smoothstep(0.4, 0.7, t.a);
    oColour = vec4(show(c) * a, a);
}`,
};

/** A vessel turned on its axis, wearing its photograph on the front and, mirrored, on the back. */
const VESSEL = {
    vertex: `#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aFacing;
layout(location = 2) in vec2 aAlong;
uniform mat4 uView, uPlace;
out vec2 vUv; out vec3 vAt; out vec3 vFacing;
void main() {
    vUv = aAlong;
    vec4 at = uPlace * vec4(aAt, 1.0);
    vAt = at.xyz;
    vFacing = mat3(uPlace) * aFacing;
    gl_Position = uView * at;
}`,
    fragment: `#version 300 es
precision highp float;
${TOOLS}
in vec2 vUv; in vec3 vAt; in vec3 vFacing;
uniform sampler2D uPicture;
uniform float uGleam, uLit, uEye;
out vec4 oColour;
void main() {
    vec3 paint = open(texture(uPicture, vUv).rgb);
    vec3 n = normalize(vFacing), view = normalize(vec3(0.0, 0.0, uEye) - vAt), lamp = normalize(LAMP);
    if (dot(n, view) < 0.0) n = -n;
    float l = dot(n, lamp) * 0.5 + 0.5;
    vec3 c = paint * mix(0.6, 1.26, l * l);
    c += (paint + 0.05) * pow(max(0.0, dot(n, normalize(lamp + view))), 48.0) * uGleam;
    c += paint * vec3(1.0, 0.74, 0.42) * uLit;
    oColour = vec4(show(c), 1.0);
}`,
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

async function load(url: string): Promise<ImageBitmap> {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    return createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

/** How far a piece raised from one photograph may turn before the sides nobody photographed show: a statue less than a relief. */
export const reach = ({ rest }: Pick<Piece, 'rest'>) => (rest === 'stand' ? 0.4 : 0.72);

/** The corners of a turned vessel: place, facing and spot on the photograph. */
export function turned(outline: readonly number[], ratio: number): { corners: Float32Array; order: Uint16Array } {
    const rows = outline.length;
    const corners = new Float32Array(rows * (SIDES + 1) * 8), order = new Uint16Array((rows - 1) * SIDES * 6);
    for (let j = 0, k = 0; j < rows; j++) {
        const r = Math.max(0.001, outline[j]);
        const up = Math.max(0, j - 1), down = Math.min(rows - 1, j + 1);
        const slope = ((outline[down] - outline[up]) * (rows - 1)) / (down - up);
        const long = Math.hypot(1, slope);
        for (let i = 0; i <= SIDES; i++, k++) {
            const a = (Math.PI * 2 * i) / SIDES, s = Math.sin(a), c = Math.cos(a);
            const side = Math.asin(Math.min(1, Math.abs(s)));
            corners.set([s * r, 0.5 - j / (rows - 1), c * r, s / long, slope / long, c / long, 0.5 + (Math.sign(s) * Math.sin(side * WRAP) * r) / ratio, j / (rows - 1)], k * 8);
        }
    }
    for (let j = 0, k = 0; j + 1 < rows; j++) {
        for (let i = 0; i < SIDES; i++, k++) {
            const a = j * (SIDES + 1) + i, b = a + SIDES + 1;
            order.set([a, b, b + 1, a, b + 1, a + 1], k * 6);
        }
    }
    return { corners, order };
}

function flat(): { corners: Float32Array; order: Uint16Array } {
    const corners = new Float32Array((GRID + 1) ** 2 * 2), order = new Uint16Array(GRID * GRID * 6);
    for (let j = 0, k = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++, k++) corners.set([i / GRID - 0.5, j / GRID - 0.5], k * 2);
    for (let j = 0, k = 0; j < GRID; j++) {
        for (let i = 0; i < GRID; i++, k++) {
            const a = j * (GRID + 1) + i, b = a + GRID + 1;
            order.set([a, a + 1, b + 1, a, b + 1, b], k * 6);
        }
    }
    return { corners, order };
}

/** One piece that turns under the hand. It draws only while something moves, and lets go of everything when closed. */
export class Turntable {
    private readonly gl: WebGL2RenderingContext;
    private count = 0;
    private at: (name: string) => WebGLUniformLocation | null = () => null;
    private frame = 0;
    private last = 0;
    private passed = 0;
    private turn = 0;
    private lean = 0;
    private pace = 0;
    private zoom = 1;
    private zoomTo = 1;
    /** The first slow turn, which shows that the piece is not flat. A hand ends it. */
    private greeting: boolean;
    private gone = false;
    private readonly round: boolean;
    private readonly most: number;
    private readonly watch: ResizeObserver;

    constructor(private readonly canvas: HTMLCanvasElement, private readonly piece: Piece, still: boolean) {
        const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
        if (!gl) throw new Error('WebGL2 is not available.');
        this.gl = gl;
        this.greeting = !still;
        this.round = piece.form !== 'figure';
        this.most = this.round ? 0.9 : reach(piece);
        this.watch = new ResizeObserver(() => this.wake());
    }

    async open() {
        const { gl, piece } = this;
        const [picture, shape] = await Promise.all([load(pictureUrl(piece.id, true)), this.round ? null : load(shapeUrl(piece.id))]);
        if (this.gone) return;
        const id = this.compile(this.round ? VESSEL : FIGURE);
        gl.useProgram(id);
        this.at = (name) => gl.getUniformLocation(id, name);
        this.texture(0, picture, true);
        if (shape) this.texture(1, shape, false);
        picture.close();
        shape?.close();
        const { corners, order } = this.round ? turned(piece.outline ?? [0.3, 0.3], piece.ratio) : flat();
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
        for (const [slot, size, from] of this.round ? [[0, 3, 0], [1, 3, 12], [2, 2, 24]] : [[0, 2, 0]]) {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, this.round ? 32 : 8, from);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
        this.count = order.length;
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(this.at('uPicture'), 0);
        gl.uniform1i(this.at('uShape'), 1);
        gl.uniform1f(this.at('uRatio'), piece.ratio);
        gl.uniform1f(this.at('uDeep'), piece.deep ?? 0.25);
        gl.uniform1f(this.at('uGleam'), piece.gleam ?? (this.round ? 0.5 : 0.12));
        gl.uniform1f(this.at('uLit'), piece.form === 'lamp' ? 0.5 : 0);
        this.watch.observe(this.canvas);
        this.wake();
    }

    /** Turns with the hand, in pixels. */
    drag(dx: number, dy: number) {
        const k = 3.2 / Math.max(1, this.canvas.clientWidth);
        this.greeting = false;
        this.turnTo(this.turn + dx * k);
        this.lean = clamp(this.lean + dy * k * 0.6, -this.most / 2, this.most / 2);
        this.pace = this.pace * 0.6 + dx * k * 0.4 * 60;
        this.wake();
    }

    /** The hand is on the piece: it stops gliding. */
    hold() {
        this.greeting = false;
        this.pace = 0;
    }

    closer(step: number) {
        this.zoomTo = clamp(this.zoomTo * step, 1, MOST);
        this.wake();
    }

    close() {
        this.gone = true;
        cancelAnimationFrame(this.frame);
        this.watch.disconnect();
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    private turnTo(turn: number) {
        this.turn = this.round ? turn : clamp(turn, -this.most, this.most);
    }

    private wake() {
        if (this.frame || this.gone || !this.count) return;
        this.last = performance.now();
        this.frame = requestAnimationFrame(this.tick);
    }

    private readonly tick = (now: number) => {
        this.frame = 0;
        if (this.gone) return;
        const seconds = Math.min(0.05, (now - this.last) / 1000);
        this.last = now;
        if (this.greeting) {
            this.passed += seconds;
            const t = Math.min(1, this.passed / (this.round ? 6 : 4.5));
            if (this.round) this.turn = -Math.PI * 2 * (1 - t) ** 3;
            else this.turn = -0.9 * this.most * Math.cos(t * Math.PI * 2) * (1 - t) ** 1.3;
            if (t >= 1) this.greeting = false;
        } else if (Math.abs(this.pace) > 0.01) {
            this.turnTo(this.turn + this.pace * seconds);
            this.pace *= Math.exp(-seconds * 4);
        } else this.pace = 0;
        const gap = this.zoomTo - this.zoom;
        this.zoom = Math.abs(gap) < 0.002 ? this.zoomTo : this.zoom + gap * (1 - Math.exp(-seconds * 9));
        this.draw();
        if (this.greeting || this.pace || this.zoom !== this.zoomTo) this.frame = requestAnimationFrame(this.tick);
    };

    private draw() {
        const { gl, canvas } = this;
        const k = Math.min(window.devicePixelRatio || 1, 2);
        const wide = Math.max(1, Math.round(canvas.clientWidth * k)), tall = Math.max(1, Math.round(canvas.clientHeight * k));
        if (canvas.width !== wide || canvas.height !== tall) Object.assign(canvas, { width: wide, height: tall });
        const aspect = wide / tall;
        const f = 1 / Math.tan(FOV / 2);
        // Far enough to see the whole piece, whatever the shape of the screen.
        const eye = Math.max(FAR, (this.piece.ratio * 0.62 * f) / aspect) / this.zoom + 0.25;
        const near = 0.05, far = 20, a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
        gl.viewport(0, 0, wide, tall);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(this.at('uView'), false, [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, a, -1, 0, 0, -a * eye + b, eye]);
        gl.uniform1f(this.at('uEye'), eye);
        const c = Math.cos(this.turn), s = Math.sin(this.turn), cl = Math.cos(this.lean), sl = Math.sin(this.lean);
        gl.uniformMatrix4fv(this.at('uPlace'), false, [c, s * sl, -s * cl, 0, 0, cl, sl, 0, s, -c * sl, c * cl, 0, 0, 0, 0, 1]);
        for (const back of this.round ? [0] : [1, 0]) {
            gl.uniform1f(this.at('uBack'), back);
            gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
        }
    }

    private compile({ vertex, fragment }: { vertex: string; fragment: string }) {
        const gl = this.gl;
        const id = gl.createProgram();
        for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, text);
            gl.compileShader(shader);
            gl.attachShader(id, shader);
        }
        gl.linkProgram(id);
        if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id) ?? 'The shaders did not link.');
        return id;
    }

    private texture(slot: number, source: TexImageSource, fine: boolean) {
        const gl = this.gl;
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        if (fine) gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fine ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
}
