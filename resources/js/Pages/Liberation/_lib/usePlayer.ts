import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Player } from './player';
import { FIRST_STATUS } from './status';

/** The engine is a chunk of its own. It starts to load with the page's code, before the page is drawn. */
let engine: Promise<typeof import('./player')> | null = null;
function loadEngine() {
    engine ??= import('./player').catch((error: unknown) => {
        engine = null;
        throw error;
    });
    return engine;
}
if (typeof window !== 'undefined') loadEngine().catch(() => {});

const nothing = () => () => {};
const first = () => FIRST_STATUS;

/** Opens the scene once the page is up. */
export function usePlayer() {
    const stageRef = useRef<HTMLElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const namesRef = useRef<HTMLDivElement>(null);
    const [player, setPlayer] = useState<Player | null>(null);
    const [missing, setMissing] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const status = useSyncExternalStore(player?.subscribe ?? nothing, player?.snapshot ?? first, first);

    useEffect(() => {
        const [stage, canvas, names] = [stageRef.current, canvasRef.current, namesRef.current];
        if (!stage || !canvas || !names) return;
        let made: Player | null = null;
        let live = true;
        setMissing(false);
        loadEngine().then((module) => {
            if (!live) return;
            made = new module.Player(stage, canvas, names);
            setPlayer(made);
            void made.load();
        }).catch(() => live && setMissing(true));
        return () => {
            live = false;
            made?.dispose();
            setPlayer(null);
        };
    }, [attempt]);

    const retry = useCallback(() => setAttempt((n) => n + 1), []);
    return { stageRef, canvasRef, namesRef, attempt, player, status: missing ? { ...status, phase: 'failed' as const } : status, retry };
}
