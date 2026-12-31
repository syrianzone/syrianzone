export interface WalkStatus {
    phase: 'loading' | 'front' | 'inside' | 'failed';
    /** The stop one stands at, or is walking to. */
    at: number;
    /** Arrived: the words may show. */
    there: boolean;
    touring: boolean;
    /** The story of the piece is open. */
    story: boolean;
}

export const FIRST_STATUS: WalkStatus = { phase: 'loading', at: 0, there: false, touring: false, story: false };
