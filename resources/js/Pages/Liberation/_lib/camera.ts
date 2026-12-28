/** The camera over the relief: where it looks, from how far, how steeply and from which side. */
export interface View {
    /** The point it looks at, in drawing units. */
    x: number;
    y: number;
    /** From the point to the eye, in drawing units. */
    far: number;
    /** Degrees above the ground: 90 looks straight down. */
    pitch: number;
    /** Degrees the land is turned. */
    turn: number;
}

export type Mat4 = Float32Array;

const RAD = Math.PI / 180;
export const FIELD = 30 * RAD;

/** World to clip space for a view; `shift` moves the picture by parts of the canvas, to keep it clear of what lies over it. */
export function viewMatrix(view: View, middle: readonly [number, number], aspect: number, shift: readonly [number, number] = [0, 0]): Mat4 {
    const up = view.pitch * RAD;
    const turn = view.turn * RAD;
    const target = [view.x - middle[0], 0, view.y - middle[1]];
    // From the eye to the target, then the axes of the picture.
    const back = [Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)];
    const right = [Math.cos(turn), 0, -Math.sin(turn)];
    const top = [back[1] * right[2], back[2] * right[0] - back[0] * right[2], -back[1] * right[0]];
    const eye = target.map((v, i) => v + back[i] * view.far);
    const dot = (a: number[]) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    const near = Math.max(1, view.far * 0.05);
    const end = view.far * 4 + 900;
    const fy = 1 / Math.tan(FIELD / 2);
    // Held upright, the width decides.
    const fit = Math.min(1, aspect / 1.15);
    const fx = (fy * fit) / aspect;
    const f = fy * fit;
    const a = (end + near) / (near - end);
    const b = (2 * end * near) / (near - end);
    const [sx, sy] = shift;
    const out = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
        const r = i < 3 ? right[i] : dot(right);
        const t = i < 3 ? top[i] : dot(top);
        const k = i < 3 ? back[i] : dot(back);
        out[i * 4] = fx * r - sx * k;
        out[i * 4 + 1] = f * t - sy * k;
        out[i * 4 + 2] = a * k + (i === 3 ? b : 0);
        out[i * 4 + 3] = -k;
    }
    return out;
}

/** Where a point of the world is on the canvas, in parts of it, and its distance; behind the eye it is null. */
export function onScreen(m: Mat4, x: number, y: number, z: number): { x: number; y: number; w: number } | null {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return null;
    return {
        x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5,
        y: 0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5,
        w,
    };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function between(a: View, b: View, k: number): View {
    return {
        x: mix(a.x, b.x, k),
        y: mix(a.y, b.y, k),
        far: Math.exp(mix(Math.log(a.far), Math.log(b.far), k)),
        pitch: mix(a.pitch, b.pitch, k),
        turn: mix(a.turn, b.turn, k),
    };
}

/** What a visitor's hand added to the camera: degrees, a zoom, and a slide in halves of the canvas. */
export interface Hand {
    turn: number;
    pitch: number;
    zoom: number;
    x: number;
    y: number;
}

export const AT_REST: Hand = { turn: 0, pitch: 0, zoom: 1, x: 0, y: 0 };

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** A drag in pixels turns and tilts the land and slides it along, so no part of it goes against the hand. */
export const dragged = (hand: Hand, dx: number, dy: number, width: number, height: number): Hand => ({
    ...hand,
    turn: hand.turn - dx * 0.13,
    pitch: within(hand.pitch + dy * 0.12, -40, 45),
    x: within(hand.x + (1.55 * dx) / width, -0.8, 0.8),
    y: within(hand.y - dy / height, -0.7, 0.7),
});
