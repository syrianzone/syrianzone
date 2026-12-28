/** `plain` has no picture of its own. */
export type Material = 'slab' | 'panel' | 'plaster' | 'plain';
export type Veil = 'shade' | 'beam' | 'glass' | 'halo';

/** A corner of a surface: place 3, spot on its picture 2, light by day 3 and by night 3, how much it mirrors 1. */
export const SURFACE = 12;
/** A corner of a veil: place 3, spot 2, strength 1. */
export const VEIL = 6;

export interface Mesh {
    corners: Float32Array;
    order: Uint32Array;
}
export interface Chunk {
    surfaces: Partial<Record<Material, Mesh>>;
    /** The floor is drawn last, over what it mirrors. */
    floor: Mesh;
    /** The right leaf of the door that ends this part. */
    door: Mesh;
    pictures: Record<string, Mesh>;
    veils: Partial<Record<Veil, Mesh>>;
}
