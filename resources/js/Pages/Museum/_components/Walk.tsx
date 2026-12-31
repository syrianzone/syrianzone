import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Loader2, Pause, Play, Plus, X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { eras } from '@/Domain/museum/collection';
import { cn } from '@/Lib/utils';
import { entrance, halls, stops } from '../_lib/walk/plan';
import { useWalk } from '../_lib/walk/useWalk';
import { PieceStory } from './PieceStory';
import { Zoom } from './PieceView';

type Engine = ReturnType<typeof useWalk>['walk'];

/** A press opens a piece, a drag looks round or turns it, a swipe walks on. */
function useHand(walk: Engine, story: boolean) {
    const hand = useRef<{ id: number; x: number; y: number; from: number; moved: number } | null>(null);
    const place = (event: PointerEvent<HTMLCanvasElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        return [event.clientX - box.left, event.clientY - box.top] as const;
    };
    const release = (event: PointerEvent<HTMLCanvasElement>) => {
        const held = hand.current;
        if (!held || held.id !== event.pointerId) return;
        hand.current = null;
        walk?.hold(false);
        if (event.type !== 'pointerup') return;
        const across = event.clientX - held.from;
        if (held.moved < 8) walk?.press(...place(event));
        // The next piece is to the left, as the words are read.
        else if (event.pointerType === 'touch' && !story && Math.abs(across) > 55) walk?.step(across > 0 ? 1 : -1);
    };
    return {
        onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
            if (event.button !== 0 || hand.current) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: event.clientX, moved: 0 };
            walk?.hold(true);
        },
        onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
            const held = hand.current;
            if (!held) {
                if (event.pointerType === 'mouse' && !story) walk?.hover(...place(event));
                return;
            }
            if (held.id !== event.pointerId) return;
            const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
            Object.assign(held, { x: event.clientX, y: event.clientY, moved: held.moved + Math.hypot(dx, dy) });
            if (held.moved >= 8) walk?.drag(dx, dy, event.pointerType === 'touch');
        },
        onPointerUp: release,
        onPointerCancel: release,
        onPointerLeave: () => walk?.leave(),
        // A press must not take the focus from the story it opens.
        onMouseDown: (event: MouseEvent) => event.preventDefault(),
    };
}

/** The walk: a modern museum of eleven halls, one for each era. Every piece tells its story when pressed. */
export function Walk() {
    const { stageRef, canvasRef, spotRef, fillRef, attempt, walk, status, retry } = useWalk();
    const { phase, at, there, touring, story } = status;
    const { hall, thing } = stops[at];
    const era = eras[Math.max(0, hall)], piece = thing?.piece;
    const hand = useHand(walk, story);
    const panelRef = useRef<HTMLElement>(null);
    const moreRef = useRef<HTMLButtonElement>(null);
    const outside = phase !== 'inside';

    // A visitor may ask to come in before the doors are ready; they open by themselves then.
    const [asked, setAsked] = useState(false);
    useEffect(() => {
        if (!asked || phase !== 'front') return;
        setAsked(false);
        walk?.enter();
    }, [asked, phase, walk]);

    const wasOpen = useRef(false);
    useEffect(() => {
        if (story) panelRef.current?.focus({ preventScroll: true });
        else if (wasOpen.current) moreRef.current?.focus({ preventScroll: true });
        wasOpen.current = story;
    }, [story, at]);

    // The arrows walk on while the halls are in sight, unless something else on the page holds the keys.
    useEffect(() => {
        if (outside) return;
        const onKeyDown = (event: KeyboardEvent) => {
            const stage = stageRef.current, held = document.activeElement;
            if (!stage || event.altKey || event.ctrlKey || event.metaKey || (held && held !== document.body && !stage.contains(held))) return;
            if (stage.getBoundingClientRect().bottom < window.innerHeight / 2) return;
            if (event.key === 'ArrowLeft') walk?.step(1);
            else if (event.key === 'ArrowRight') walk?.step(-1);
            else if (event.key === 'Escape' && story) walk?.read(false);
            else return;
            event.preventDefault();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [walk, outside, story, stageRef]);

    const last = at === stops.length - 1;
    return (
        <section ref={stageRef} aria-label="جولة في المتحف" data-phase={phase} data-at={at} data-story={story || undefined} className="museum-walk">
            <h1 className="sr-only">كنوز سوريا</h1>
            <div aria-hidden="true" className="museum-poster" />
            <canvas key={attempt} ref={canvasRef} aria-hidden="true" className="museum-halls" {...hand} />
            <div aria-hidden="true" data-on={(there && !outside && !story) || undefined} data-side={piece ? true : undefined} className="museum-shade" />

            <button ref={spotRef} type="button" tabIndex={-1} aria-hidden="true" className="museum-spot" onClick={() => walk?.read(true)}><Plus /></button>

            {outside && (
                <div className="museum-start">
                    <p>ثمانية آلاف عام من تاريخ سوريا، في آثارٍ باقية</p>
                    {phase === 'failed' ? (
                        <>
                            <p role="alert">لم تُفتح القاعات على هذا الجهاز. تجد القطع كلّها في الخط الزمني.</p>
                            <div>
                                <a href={`#${eras[0].id}`} className="museum-button museum-button-solid">إلى الخط الزمني</a>
                                <button type="button" className="museum-button" onClick={retry}>أعد المحاولة</button>
                            </div>
                        </>
                    ) : (
                        <div>
                            <button type="button" className="museum-button museum-button-solid" onClick={() => (phase === 'front' ? walk?.enter() : setAsked(true))}>
                                {asked && <Loader2 aria-hidden="true" className="animate-spin" />}
                                ادخل المتحف
                            </button>
                            <a href={`#${eras[0].id}`} className="museum-button">تصفّح الخط الزمني</a>
                        </div>
                    )}
                </div>
            )}

            <div aria-live={touring ? 'off' : 'polite'} data-on={(there && !outside && !story) || undefined} data-hall={piece ? undefined : true} className="museum-caption">
                {!outside && (
                    <>
                        <p className="museum-years">{piece ? piece.when : era.years}</p>
                        <h2>{piece ? piece.name : era.name}</h2>
                        <p>{piece ? piece.text : era.text}</p>
                        {piece && <button ref={moreRef} type="button" className="museum-button" onClick={() => walk?.read(true)}><BookOpen aria-hidden="true" />اقرأ المزيد<span className="sr-only"> عن {piece.name}</span></button>}
                    </>
                )}
            </div>

            <div className="museum-bar" inert={outside || story}>
                <Button variant="outline" size="icon" aria-label="السابق" disabled={at <= 1} onClick={() => walk?.step(-1)}><ArrowRight aria-hidden="true" /></Button>
                <ol aria-label="العصور">
                    {halls.map(({ index, era: { id, name, start }, things }) => {
                        const past = hall > index ? 1 : hall < index ? 0 : (at - entrance(index) + 1) / (things.length + 1);
                        return (
                            <li key={id}>
                                <button type="button" title={name} aria-current={hall === index || undefined} onClick={() => walk?.go(entrance(index))}>
                                    <i><b style={{ transform: `scaleX(${past})` }} /></i>
                                    <span>{start}</span>
                                    <span className="sr-only">{name}</span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
                <Button variant="outline" size="icon" aria-label="التالي" disabled={last} onClick={() => walk?.step(1)}><ArrowLeft aria-hidden="true" /></Button>
                <Button variant="outline" className="museum-tour" onClick={() => walk?.tour(!touring)}>
                    {touring ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                    <span>{touring ? 'أوقف الجولة' : last ? 'أعد الجولة' : 'تابع الجولة'}</span>
                    <i ref={fillRef} aria-hidden="true" />
                </Button>
            </div>

            <aside ref={panelRef} role="dialog" aria-label={piece?.name} tabIndex={-1} inert={!story} className="museum-story">
                {piece && (
                    <>
                        <Button variant="ghost" size="icon" aria-label="إغلاق" className="museum-shut" onClick={() => walk?.read(false)}><X aria-hidden="true" /></Button>
                        <div key={piece.id} className="museum-pages">
                            <p className="museum-years">{piece.when}</p>
                            <h2>{piece.name}</h2>
                            <PieceStory piece={piece} />
                        </div>
                        <div className="museum-turn">
                            <Button variant="ghost" disabled={at <= 2} onClick={() => walk?.step(-1)}><ArrowRight aria-hidden="true" />السابقة</Button>
                            <Button variant="ghost" disabled={last} onClick={() => walk?.step(1)}>التالية<ArrowLeft aria-hidden="true" /></Button>
                        </div>
                    </>
                )}
            </aside>
            <div inert={!story} className={cn('museum-tools', !story && 'invisible')}>
                <Zoom onStep={(step) => walk?.closer(step)} hint={piece?.form === 'picture' ? undefined : 'اسحب القطعة لتدور'} />
            </div>
        </section>
    );
}
