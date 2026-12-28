import data from '../../../data/museum.json';

/** How a piece is shown up close: a flat picture, a thing raised from its photograph, a turned vessel or a lamp. */
export type Form = 'picture' | 'figure' | 'vessel' | 'lamp';

/** How a piece is shown in its room: standing in a niche, hung on the wall, in a frame, or hanging from above. */
export type Rest = 'stand' | 'hang' | 'frame' | 'lamp';

interface Photo {
    by: string;
    license: string;
    url: string;
}

export interface Era {
    id: string;
    name: string;
    /** The years as shown, for example «1450 – 1185 ق.م». */
    years: string;
    /** Where the era stands on the time line. */
    start: string;
    text: string;
    /** The real place whose photograph opens the era. */
    place: Photo & { name: string };
}

export interface Piece {
    id: string;
    era: string;
    name: string;
    when: string;
    /** Where it was found or made. */
    from: string;
    /** Where it is kept today. */
    now: string;
    text: string;
    /** The rest of its story, for whoever wants to read more. */
    more: string;
    /** What it is made of. */
    made: string;
    /** Its height in the halls, in metres. Small pieces are shown larger than they are. */
    tall: number;
    /** Its true size, as the source gives it. */
    size?: string;
    /** Columns of twelve it takes in its room. */
    span: number;
    rest: Rest;
    /** Shown with its text beside it. */
    lead?: boolean;
    /** On a phone, beside the next or the last piece. */
    pair?: boolean;
    /** Size of the picture on the wall, its shadow included. */
    view: number[];
    form: Form;
    /** Width over height of the piece itself. */
    ratio: number;
    /** For a figure: how deep it is, for its height. */
    deep?: number;
    /** For a vessel or a lamp: its outline from the rim down, for its height. */
    outline?: number[];
    /** How much it gleams, 0..1. */
    gleam?: number;
    source: { name: string; url: string };
    photo: Photo;
}

export const eras = data.eras as Era[];
export const pieces = data.pieces as Piece[];

export const piecesOf = (era: string) => pieces.filter((piece) => piece.era === era);
export const pieceById = (id: string | null) => pieces.find((piece) => piece.id === id) ?? null;

const picture = (name: string) => `/assets/museum/${name}.webp?v=${data.version}`;

/** The picture of a piece: as it is shown in its room, or large for a close look. */
export const pictureUrl = (id: string, large = false) => picture(large ? `${id}-large` : id);
export const shapeUrl = (id: string) => picture(`${id}-shape`);
export const placeUrl = (era: string, small = false) => picture(small ? `place-${era}-small` : `place-${era}`);
export const bandUrl = (era: string) => picture(`band-${era}`);
/** The front of the museum before its halls are ready, by day and by night, on a wide screen and a tall one. */
export const posterUrl = (scheme: 'light' | 'dark', tall = false) => picture(`hall/front-${scheme}${tall ? '-tall' : ''}`);
export const wallUrl = picture('wall');
/** The plain surfaces of the halls: floor slabs, façade panels, plaster. */
export const wallTexture = (name: 'slab' | 'panel' | 'plaster') => picture(`hall/${name}`);
