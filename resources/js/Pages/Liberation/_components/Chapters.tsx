import { useEffect, useRef } from 'react';
import { chapterDatesAr, CHAPTERS } from '@/Domain/liberation/story';
import { useThemeId } from '@/Lib/theme';
import { filmAt, FILM_SECONDS, secondAt } from '../_lib/film';
import type { Player } from '../_lib/player';

/** Each chapter's picture is the scene itself, near the chapter's end, when the land has changed. */
const SCENES = CHAPTERS.map((_, i) => {
    const from = secondAt(CHAPTERS[i].t);
    const to = i + 1 < CHAPTERS.length ? secondAt(CHAPTERS[i + 1].t) : FILM_SECONDS;
    return filmAt(from + (to - from) * (i === 0 ? 0.35 : 0.86));
});

export function Chapters({ player, ready, onOpen }: { player: Player | null; ready: boolean; onOpen: (index: number) => void }) {
    const listRef = useRef<HTMLOListElement>(null);
    const theme = useThemeId();

    useEffect(() => {
        if (!player || !ready || !listRef.current) return;
        const canvases = [...listRef.current.querySelectorAll('canvas')];
        // One picture a turn, so the page never stops for them.
        let next = 0;
        let timer = window.setTimeout(function draw() {
            if (next >= canvases.length) return;
            player.shots([{ ...SCENES[next], canvas: canvases[next] }]);
            next += 1;
            timer = window.setTimeout(draw, 90);
        }, 400);
        return () => window.clearTimeout(timer);
    }, [player, ready, theme]);

    return (
        <ol ref={listRef} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
            {CHAPTERS.map(({ id, name, title }, i) => (
                <li key={id}>
                    <button
                        type="button"
                        disabled={!ready}
                        onClick={() => onOpen(i)}
                        className="group flex size-full flex-col overflow-hidden rounded-2xl border border-border bg-card text-start transition-shadow enabled:hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                        <span className="block overflow-hidden bg-background">
                            <canvas width={520} height={360} aria-hidden="true" className="block aspect-[13/9] w-full transition-transform duration-500 group-enabled:group-hover:scale-105 motion-reduce:transition-none" />
                        </span>
                        <span className="block p-3">
                            <span className="block font-display text-lg font-extrabold leading-tight">{title}</span>
                            <span className="mt-1 block text-xs text-muted-foreground">{chapterDatesAr(i)}</span>
                        </span>
                    </button>
                </li>
            ))}
        </ol>
    );
}
