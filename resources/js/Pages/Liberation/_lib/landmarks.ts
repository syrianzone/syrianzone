/**
 * Small models of the cities' landmarks, built from a few solids. One unit is
 * the height of a tall minaret; x is east, y is up, z is south.
 */
type Vec = readonly [number, number, number];

/** at (3), normal (3), hub (2): what a wheel turns around, or zeros for what stands still. */
export const MODEL_STRIDE = 8;
type Hub = readonly [number, number];
const STILL: Hub = [0, 0];

class Solid {
    readonly data: number[] = [];

    private face(points: readonly Vec[], hub = STILL): this {
        const [a, b, c] = points;
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1;
        for (let i = 1; i < points.length - 1; i++) {
            for (const p of [a, points[i], points[i + 1]]) this.data.push(...p, n[0] / l, n[1] / l, n[2] / l, ...hub);
        }
        return this;
    }

    /** A block: its middle on the ground, its size, and how much its top draws in. */
    box([x, y, z]: Vec, [w, h, d]: Vec, taper = 1): this {
        const [a, b] = [w / 2, d / 2];
        const low: Vec[] = [[x - a, y, z + b], [x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b]];
        const top: Vec[] = low.map(([px, , pz]) => [x + (px - x) * taper, y + h, z + (pz - z) * taper]);
        for (let i = 0; i < 4; i++) this.face([low[i], low[(i + 1) % 4], top[(i + 1) % 4], top[i]]);
        return this.face(top);
    }

    /** A turned solid from [radius, height] rings, the lowest first. */
    turned([x, y, z]: Vec, rings: readonly (readonly [number, number])[], sides = 12, squash = 1): this {
        const at = (r: number, h: number, i: number): Vec => [x + Math.cos((i / sides) * Math.PI * 2) * r, y + h, z - Math.sin((i / sides) * Math.PI * 2) * r * squash];
        for (let k = 1; k < rings.length; k++) {
            const [[r0, h0], [r1, h1]] = [rings[k - 1], rings[k]];
            for (let i = 0; i < sides; i++) {
                const face = [at(r0, h0, i), at(r0, h0, i + 1), at(r1, h1, i + 1), at(r1, h1, i)];
                this.face(r1 < 1e-3 ? face.slice(0, 3) : r0 < 1e-3 ? [face[0], face[2], face[3]] : face);
            }
        }
        return this;
    }

    dome(at: Vec, r: number, tall = 1): this {
        const rings = Array.from({ length: 6 }, (_, i) => [r * Math.cos((i / 5) * (Math.PI / 2)), r * tall * Math.sin((i / 5) * (Math.PI / 2))] as const);
        return this.turned(at, rings, 14).turned([at[0], at[1] + r * tall, at[2]], [[0.012, 0], [0.012, 0.07], [0, 0.1]], 5);
    }

    minaret([x, z]: readonly [number, number], tall: number, r = 0.045, sides = 10): this {
        return this.turned([x, 0, z], [[r * 1.3, 0], [r * 1.3, tall * 0.2], [r, tall * 0.22], [r * 0.92, tall * 0.68], [r * 1.7, tall * 0.71], [r * 1.7, tall * 0.75], [r * 0.8, tall * 0.76], [r * 0.75, tall * 0.87], [0, tall]], sides);
    }

    /** A water wheel in the x–y plane, standing in its stone frame. */
    wheel(x: number, z: number, r: number): this {
        const rim = 20;
        const hub: Hub = [x, r];
        for (let i = 0; i < rim; i++) {
            const [a, b] = [i, i + 1].map((k) => (k / rim) * Math.PI * 2);
            for (const [r0, r1] of [[r * 0.88, r], [r * 0.6, r * 0.66]]) {
                const p = (angle: number, radius: number, dz: number): Vec => [x + Math.cos(angle) * radius, r + Math.sin(angle) * radius, z + dz];
                this.face([p(a, r1, 0.03), p(b, r1, 0.03), p(b, r0, 0.03), p(a, r0, 0.03)], hub);
                this.face([p(b, r1, -0.03), p(a, r1, -0.03), p(a, r0, -0.03), p(b, r0, -0.03)], hub);
                this.face([p(a, r1, -0.03), p(b, r1, -0.03), p(b, r1, 0.03), p(a, r1, 0.03)], hub);
            }
            if (i % 2) continue;
            const side = [Math.cos(a + Math.PI / 2) * 0.012, Math.sin(a + Math.PI / 2) * 0.012];
            const tip = [x + Math.cos(a) * r, r + Math.sin(a) * r];
            this.face([[tip[0] - side[0], tip[1] - side[1], z + 0.02], [tip[0] + side[0], tip[1] + side[1], z + 0.02], [x + side[0], r + side[1], z + 0.02], [x - side[0], r - side[1], z + 0.02]], hub);
        }
        return this;
    }
}

const COLUMN = [[0.035, 0], [0.026, 0.03], [0.023, 0.42], [0.036, 0.47]] as const;

const BUILDERS = {
    /** حلب: the citadel on its hill, with the entrance bridge. */
    citadel: () => {
        const s = new Solid().turned([0, 0, 0], [[0.92, 0], [0.62, 0.36], [0.6, 0.36], [0.58, 0.5], [0.54, 0.5], [0.54, 0.4], [0, 0.42]], 22, 0.72);
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + 0.35;
            s.box([Math.cos(a) * 0.58, 0.32, Math.sin(a) * 0.42], [0.1, 0.27, 0.1], 0.94);
        }
        return s.box([0, 0, 0.6], [0.16, 0.36, 0.22]).box([0, 0, 0.78], [0.1, 0.2, 0.34]).box([0, 0, 0.98], [0.17, 0.32, 0.14])
            .box([0, 0.36, 0.42], [0.26, 0.3, 0.16]).box([-0.12, 0.42, -0.1], [0.2, 0.16, 0.14]).minaret([0.14, -0.14], 0.86, 0.035, 4);
    },
    /** حماة: the norias, turning. */
    norias: () => new Solid().wheel(-0.42, 0.05, 0.42).wheel(0.42, -0.02, 0.3)
        .box([-0.42, 0, 0.16], [0.2, 0.44, 0.08], 0.5).box([-0.42, 0, -0.07], [0.2, 0.44, 0.08], 0.5)
        .box([0.42, 0, 0.09], [0.16, 0.32, 0.07], 0.5).box([0.42, 0, -0.13], [0.16, 0.32, 0.07], 0.5)
        .box([0.95, 0, 0.02], [0.55, 0.36, 0.09]).box([0, 0, 0.02], [0.24, 0.24, 0.12]),
    /** حمص: the mosque of Khalid ibn al-Walid. */
    khalid: () => new Solid().box([0, 0, 0], [0.92, 0.3, 0.62]).box([0, 0.3, 0], [0.42, 0.13, 0.42])
        .turned([0, 0.43, 0], [[0.2, 0], [0.2, 0.09]], 14).dome([0, 0.52, 0], 0.2, 1.05)
        .dome([-0.31, 0.3, 0.17], 0.09).dome([0.31, 0.3, 0.17], 0.09).dome([-0.31, 0.3, -0.17], 0.09).dome([0.31, 0.3, -0.17], 0.09)
        .minaret([-0.52, 0.3], 1.12).minaret([0.52, 0.3], 1.12).box([0, 0, 0.38], [0.6, 0.18, 0.16]),
    /** دمشق: the Umayyad Mosque. */
    umayyad: () => {
        const s = new Solid().box([0, 0, -0.18], [1.4, 0.24, 0.3]).box([0, 0, -0.18], [0.3, 0.42, 0.4])
            .turned([0, 0.42, -0.18], [[0.155, 0], [0.155, 0.08]], 8).dome([0, 0.5, -0.18], 0.155, 1.15)
            .box([0, 0, 0.44], [1.4, 0.17, 0.06]).box([-0.68, 0, 0.15], [0.05, 0.17, 0.6]).box([0.68, 0, 0.15], [0.05, 0.17, 0.6])
            .turned([-0.4, 0, 0.2], [[0.06, 0], [0.06, 0.14], [0, 0.22]], 8)
            .minaret([0, 0.46], 1.0, 0.05, 4).minaret([-0.66, -0.36], 0.96, 0.045, 8).minaret([0.66, -0.36], 1.06, 0.045, 4);
        return s;
    },
    /** درعا: the Omari Mosque, where it began. */
    omari: () => {
        const s = new Solid().box([0, 0, -0.2], [0.95, 0.24, 0.26]).box([-0.46, 0, 0.1], [0.06, 0.2, 0.5]).box([0.46, 0, 0.1], [0.06, 0.2, 0.5]).box([0, 0, 0.36], [0.95, 0.2, 0.05]);
        return s.box([-0.36, 0, 0.3], [0.2, 0.78, 0.2], 0.88).box([-0.36, 0.78, 0.3], [0.22, 0.05, 0.22]).box([-0.36, 0.83, 0.3], [0.12, 0.13, 0.12]).dome([-0.36, 0.96, 0.3], 0.06);
    },
    /** تدمر: the colonnade and its arch. */
    palmyra: () => {
        const s = new Solid();
        for (let i = 0; i < 5; i++) for (const side of [-1, 1]) s.turned([side * (0.3 + i * 0.16), 0, -0.05], COLUMN, 7);
        for (const side of [-1, 1]) s.box([side * 0.62, 0.47, -0.05], [0.72, 0.06, 0.07]).box([side * 0.16, 0, 0], [0.11, 0.56, 0.14]);
        return s.box([0, 0.56, 0], [0.46, 0.13, 0.15]).box([0, 0.69, 0], [0.36, 0.05, 0.12]);
    },
    /** اللاذقية: the lighthouse over the harbour. */
    harbour: () => new Solid().box([0.05, 0, 0], [0.9, 0.08, 0.26]).turned([-0.22, 0.08, 0], [[0.13, 0], [0.085, 0.62], [0.13, 0.65], [0.13, 0.69], [0.07, 0.7], [0.07, 0.83], [0.09, 0.84], [0, 0.95]], 12).box([0.24, 0.08, 0], [0.3, 0.15, 0.16]),
    /** دير الزور والرقة: the suspension bridge over the Euphrates. */
    bridge: () => {
        const s = new Solid().box([0, 0.2, 0], [1.9, 0.035, 0.11]);
        for (const x of [-0.75, -0.25, 0.25, 0.75]) s.box([x, 0, 0], [0.07, 0.62, 0.13], 0.8);
        for (const [a, b] of [[-0.75, -0.25], [-0.25, 0.25], [0.25, 0.75]]) {
            for (let i = 0; i < 8; i++) {
                const k = (i + 0.5) / 8;
                const hang = 0.24 + 0.36 * (2 * k - 1) ** 2;
                s.box([a + (b - a) * k, 0.23, 0], [0.008, hang - 0.22, 0.02]).box([a + (b - a) * k, hang, 0], [(b - a) / 8, 0.02, 0.02]);
            }
        }
        return s;
    },
} satisfies Record<string, () => Solid>;

export type LandmarkId = keyof typeof BUILDERS;
export const LANDMARK_IDS = Object.keys(BUILDERS) as LandmarkId[];
export const buildLandmark = (id: LandmarkId): Float32Array => new Float32Array(BUILDERS[id]().data);
