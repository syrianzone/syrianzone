import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getColorScheme, useColorScheme } from '@/Lib/theme';
import { FIRST_STATUS } from './status';
import type { Walk } from './walk';

const nothing = () => () => {};
const first = () => FIRST_STATUS;

/** Opens the halls once the page is up. The engine is a chunk of its own. */
export function useWalk() {
    const stageRef = useRef<HTMLElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const spotRef = useRef<HTMLButtonElement>(null);
    const fillRef = useRef<HTMLElement>(null);
    const [walk, setWalk] = useState<Walk | null>(null);
    const [missing, setMissing] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const status = useSyncExternalStore(walk?.subscribe ?? nothing, walk?.snapshot ?? first, first);
    const scheme = useColorScheme();

    useEffect(() => {
        const [stage, canvas, spot, fill] = [stageRef.current, canvasRef.current, spotRef.current, fillRef.current];
        if (!stage || !canvas || !spot || !fill) return;
        let made: Walk | null = null;
        let live = true;
        setMissing(false);
        import('./walk').then(({ Walk: Engine }) => {
            if (!live) return;
            made = new Engine(stage, canvas, spot, fill, { dark: getColorScheme() === 'dark', still: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
            setWalk(made);
            void made.load();
        }).catch(() => live && setMissing(true));
        return () => {
            live = false;
            made?.close();
            setWalk(null);
        };
    }, [attempt]);

    useEffect(() => walk?.light(scheme === 'dark'), [walk, scheme]);

    const retry = useCallback(() => setAttempt((n) => n + 1), []);
    return { stageRef, canvasRef, spotRef, fillRef, attempt, walk, status: missing ? { ...status, phase: 'failed' as const } : status, retry };
}
