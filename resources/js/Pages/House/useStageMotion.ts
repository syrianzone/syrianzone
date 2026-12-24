import { useEffect, useState } from 'react';
import type { Dim } from './dimensions';

/** What the seats are doing: flying between chamber and map, zooming with the map, or changing colour behind a closing and opening wave. */
export type StageMotion = 'still' | 'travel' | 'zoom' | 'fold' | 'unfold';

/** How long the chamber stays on show before its seats leave for the map. */
const CHAMBER_MS = 900;
const MOVE_MS = 900;
const FOLD_MS = 180;
const UNFOLD_MS = 650;

/** The value as it was until it has stayed the same for `ms`. */
function useAfter<T>(value: T, ms: number): T {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = window.setTimeout(() => setSettled(value), ms);
        return () => window.clearTimeout(timer);
    }, [value, ms]);
    return settled;
}

/** Whether the visitor asked for less motion; read after mount, as the server cannot know. */
function useStill(): boolean {
    const [still, setStill] = useState(false);
    useEffect(() => {
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const read = () => setStill(query.matches);
        read();
        query.addEventListener('change', read);
        return () => query.removeEventListener('change', read);
    }, []);
    return still;
}

/** The seats start in the chamber, as the server draws them, and leave for the map once. */
export function useLanding(): boolean {
    const [landed, setLanded] = useState(false);
    useEffect(() => {
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const timer = window.setTimeout(() => setLanded(true), still ? 0 : CHAMBER_MS);
        return () => window.clearTimeout(timer);
    }, []);
    return landed;
}

/** `scene` is 'hall', 'map' or the governorate up close. New colours wait until the seats are folded away. */
export function useStageMotion(scene: string, dim: Dim): { motion: StageMotion; seatDim: Dim } {
    const still = useStill();
    const lateDim = useAfter(dim, FOLD_MS);
    const from = useAfter(scene, MOVE_MS);
    const landing = `${from}|${lateDim}`;
    const opened = useAfter(landing, UNFOLD_MS);

    if (still) return { motion: 'still', seatDim: dim };
    if (lateDim !== dim) return { motion: 'fold', seatDim: lateDim };
    if (from !== scene) return { motion: [from, scene].every((name) => name === 'hall' || name === 'map') ? 'travel' : 'zoom', seatDim: dim };
    return { motion: opened === landing ? 'still' : 'unfold', seatDim: dim };
}
