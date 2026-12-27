import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { Loader2, MapPin, Play, X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { BEATS, CHAPTERS, fateAr, type BeatKind } from '@/Domain/liberation/story';
import type { usePlayer } from '../_lib/usePlayer';
import { Clock } from './Clock';
import { Timeline } from './Timeline';
import { TownFinder } from './TownFinder';
import { Verse } from './Verse';

const KINDS: Record<BeatKind, string> = { field: 'الميدان', people: 'الناس', politics: 'السياسة' };

/** The land turns under a drag and grows under a pinch; a tap asks about the nearest town. */
function useHand(player: ReturnType<typeof usePlayer>['player']) {
    const fingers = useRef(new Map<number, { x: number; y: number }>());
    const moved = useRef(0);
    const spread = () => {
        const [a, b] = [...fingers.current.values()];
        return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const release = (event: PointerEvent) => {
        fingers.current.delete(event.pointerId);
        if (fingers.current.size === 0) player?.hold(false);
    };
    return {
        onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            if (fingers.current.size === 0) moved.current = 0;
            fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            player?.hold(true);
        },
        onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
            const last = fingers.current.get(event.pointerId);
            if (!last) return;
            const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
            const before = fingers.current.size === 2 ? spread() : 0;
            fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            moved.current += Math.hypot(dx, dy);
            if (before) player?.zoom(before / Math.max(1, spread()));
            else player?.drag(dx, dy);
        },
        onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
            const tap = fingers.current.size === 1 && moved.current < 6;
            release(event);
            if (!tap || !player) return;
            const box = event.currentTarget.getBoundingClientRect();
            const town = player.townAt(event.clientX - box.left, event.clientY - box.top);
            if (town) player.open(town);
        },
        onPointerCancel: release,
        // A pinch on a trackpad arrives as a wheel with Ctrl; a plain wheel scrolls the page.
        onWheel(event: WheelEvent) {
            if (event.ctrlKey) player?.zoom(Math.exp(event.deltaY * 0.01));
        },
    };
}

export function Stage({ stageRef, canvasRef, namesRef, attempt, player, status, retry }: ReturnType<typeof usePlayer>) {
    const { phase, town } = status;
    const hand = useHand(player);
    const beat = BEATS[status.beat];
    const chapter = CHAPTERS[status.chapter];
    const waiting = phase === 'loading' || phase === 'failed';
    const opening = waiting || phase === 'intro';
    const fate = town && fateAr(town.fate);
    // A visitor may ask for the film before the scene is ready; it starts by itself then.
    const [asked, setAsked] = useState(false);
    useEffect(() => {
        if (!asked || phase !== 'intro') return;
        setAsked(false);
        player?.play();
    }, [asked, phase, player]);

    return (
        <section ref={stageRef} data-waiting={waiting} aria-label="الحكاية على الخريطة" className="liberation-stage relative w-full overflow-hidden bg-background text-foreground">
            {opening && <div aria-hidden="true" className="liberation-poster" />}
            <canvas key={attempt} ref={canvasRef} aria-hidden="true" className="liberation-land absolute inset-0 size-full" {...hand} />
            <div aria-hidden="true" className="liberation-veil pointer-events-none absolute inset-0" />
            <div ref={namesRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" />

            <div className="pointer-events-none absolute inset-0 mx-auto flex max-w-[90rem] flex-col justify-between p-4 sm:p-6 [&>*>*]:pointer-events-auto">
                <div className="flex items-start justify-between gap-3">
                    {opening || phase === 'end' ? <span /> : <Clock status={status} />}
                    <div data-over>
                        <TownFinder disabled={waiting} onPick={(picked) => player?.open(picked)} />
                    </div>
                </div>

                {opening ? (
                    <div className="grid justify-items-start gap-4 pb-6 sm:pb-10">
                        <h1 data-over className="font-display text-6xl font-extrabold leading-[1.05] sm:text-8xl">هكذا تحررت</h1>
                        <p data-over className="max-w-xl text-lg text-muted-foreground sm:text-xl">
                            {phase === 'failed'
                                ? 'تعذّر عرض المشهد المجسّم على هذا الجهاز. الحكاية كاملة مكتوبة أدناه.'
                                : 'معركة ردع العدوان ساعة بساعة، على أرض سوريا، حتى عادت خريطة واحدة.'}
                        </p>
                        {phase === 'failed' ? (
                            <Button type="button" size="lg" variant="outline" onClick={retry}>إعادة المحاولة</Button>
                        ) : (
                            <Button type="button" size="lg" className="h-12 gap-2 rounded-full px-7 text-base" aria-busy={asked} onClick={() => setAsked(true)}>
                                {asked ? (
                                    <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden="true" />
                                ) : (
                                    <Play className="size-5 rtl:-scale-x-100" aria-hidden="true" />
                                )}
                                ابدأ الحكاية
                            </Button>
                        )}
                    </div>
                ) : (
                    <div data-over className="grid gap-4">
                        <h1 className="sr-only">هكذا تحررت</h1>
                        {town && fate ? (
                            <div key={town.town.code} className="liberation-rise flex items-end justify-between gap-4">
                                <div>
                                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                                        <MapPin className="size-4 text-primary" aria-hidden="true" />
                                        <span><bdi className="font-bold text-foreground">{town.town.name}</bdi>، {town.town.place}</span>
                                    </p>
                                    <p role="status" className="mt-1 font-display text-3xl font-extrabold leading-tight sm:text-5xl">{fate.title}</p>
                                    <p className="mt-1 text-sm text-muted-foreground sm:text-base">{fate.detail}</p>
                                </div>
                                <Button type="button" variant="outline" className="h-11 shrink-0 gap-2 rounded-full bg-background/80" onClick={() => player?.play()}>
                                    <X className="size-4" aria-hidden="true" />
                                    عودة إلى الحكاية
                                </Button>
                            </div>
                        ) : phase === 'end' ? (
                            <Verse />
                        ) : (
                            <div className="min-h-24 sm:min-h-28">
                                <p className="text-sm font-semibold text-muted-foreground">
                                    {chapter.name === chapter.title ? chapter.title : `${chapter.name} · ${chapter.title}`}
                                </p>
                                <p key={status.beat} className="liberation-rise mt-1 max-w-4xl text-balance font-display text-2xl font-extrabold leading-snug sm:text-4xl">
                                    <span className="sr-only">{KINDS[beat.kind]}: </span>
                                    {beat.text}
                                </p>
                            </div>
                        )}
                        <Timeline
                            status={status}
                            onPlay={() => player?.play()}
                            onPause={() => player?.pause()}
                            onSeek={(second) => player?.seek(second)}
                            onChapter={(index) => player?.openChapter(index)}
                            onSpeed={(speed) => player?.pace(speed)}
                        />
                    </div>
                )}
            </div>
        </section>
    );
}
