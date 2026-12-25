import { createContext, useCallback, useContext, useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react';
import { blockStand, glide } from '@/Domain/martyrs/hall';
import { cn } from '@/Lib/utils';

/** How far the mouse moves before it counts as a drag, in pixels. */
const DRAG_START = 6;

/** How long the speed of a released drag carries on, in seconds. */
const DRAG_CARRY = 0.2;

/** Where the arrow keys already have a use of their own. */
const KEYS_TAKEN = 'input, textarea, select, nav, [contenteditable], [role="dialog"], [role="menu"]';

const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Whether the wall has come near the screen; until then its floor has no reflections to draw. */
const Reflected = createContext(false);

/** One lit block of the wall, with its image on the floor. */
export function HallBlock({ children }: { children: ReactNode }) {
    const reflected = useContext(Reflected);
    return (
        <li data-theme="limestone" data-scheme="light" className="hall-block martyr-stone">
            <div className="hall-box">
                <div className="hall-face">{children}</div>
                {reflected && (
                    <div className="hall-mirror" aria-hidden="true" inert>
                        <div className="hall-mirror-face">{children}</div>
                    </div>
                )}
                <span className="hall-shade" aria-hidden="true" />
            </div>
        </li>
    );
}

/** The wall the arrow keys move: the one the Tab key is in, else the one nearest the middle of the screen. */
function arrowStage() {
    const middle = window.innerHeight / 2;
    const away = (stage: Element) => {
        const { top, bottom } = stage.getBoundingClientRect();
        return Math.abs((top + bottom) / 2 - middle);
    };
    const [nearest, ...others] = [...document.querySelectorAll('.hall-stage')].sort((a, b) => away(a) - away(b));
    return others.find((stage) => away(stage) < middle && stage.matches(':focus-visible, :has(:focus-visible)')) ?? nearest;
}

/**
 * A wall of equal lit blocks. The row is a native scroller, so touch and trackpad
 * need no script. It walks by itself while on screen, until the last block; it waits
 * while the visitor holds it, and walks on once they let go. On a phone, which shows one block, that one
 * stands out of the wall and its neighbours sit back in it.
 */
export function Hall({
    label,
    count,
    pace,
    paused = false,
    target,
    className,
    children,
}: {
    label: string;
    count: number;
    /** Milliseconds between two steps. */
    pace: number;
    paused?: boolean;
    /** A new object brings that block into view. */
    target?: { index: number } | null;
    className?: string;
    /** The `HallBlock`s. */
    children: ReactNode;
}) {
    const [current, setCurrent] = useState(0);
    /** The visitor holds the wall: a finger or the mouse is down on it, or the Tab key is inside it. */
    const [held, setHeld] = useState(false);
    const [tabbed, setTabbed] = useState(false);
    const [onScreen, setOnScreen] = useState(false);
    const [reflected, setReflected] = useState(false);

    const stageRef = useRef<HTMLUListElement>(null);
    const stride = useRef(1);
    /** The first block in view, the last one that can be first, and how far the row scrolls. */
    const first = useRef(0);
    const last = useRef(count - 1);
    const end = useRef(0);
    /** How far the neighbours sit back in the wall, in pixels; none on wide screens. */
    const inward = useRef(0);
    const motion = useRef({ frame: 0, goal: 0, speed: 0 });
    const drag = useRef<{ id: number; startX: number; from: number; lastX: number; lastAt: number; speed: number; moved: boolean } | null>(null);
    const dragged = useRef(false);
    /** When the visitor last moved the wall. */
    const touched = useRef(0);

    /** Distance from the first block; the page is right-to-left, so scrollLeft runs below zero. */
    const position = () => Math.abs(stageRef.current?.scrollLeft ?? 0);
    const place = (offset: number) => {
        if (stageRef.current) stageRef.current.scrollLeft = -offset;
    };

    const halt = useCallback(() => {
        cancelAnimationFrame(motion.current.frame);
        motion.current.frame = 0;
        motion.current.speed = 0;
        if (stageRef.current) delete stageRef.current.dataset.moving;
    }, []);

    const goTo = useCallback(
        (index: number, speed = motion.current.speed) => {
            const stage = stageRef.current;
            if (!stage) return;
            const goal = Math.min(Math.max(index, 0) * stride.current, end.current);
            cancelAnimationFrame(motion.current.frame);
            motion.current.goal = goal;
            if (prefersStill()) {
                halt();
                place(goal);
                return;
            }
            // Snapping would pull against each frame of the glide.
            stage.dataset.moving = '';
            let state = { offset: position(), speed };
            // A frame's time can lie before the event that asked for it, so the first one only sets the clock.
            let before = Infinity;
            const frame = (now: number) => {
                state = glide(state, goal, Math.min(Math.max(now - before, 0) / 1000, 0.05));
                before = now;
                if (Math.abs(state.offset - goal) < 0.5 && Math.abs(state.speed) < 8) {
                    place(goal);
                    halt();
                    return;
                }
                place(state.offset);
                motion.current.speed = state.speed;
                motion.current.frame = requestAnimationFrame(frame);
            };
            motion.current.frame = requestAnimationFrame(frame);
        },
        [halt],
    );

    /** Steps add up: three quick presses move three blocks. */
    const step = useCallback(
        (by: number) => {
            touched.current = performance.now();
            const from = motion.current.frame ? Math.round(motion.current.goal / stride.current) : first.current;
            goTo(from + by);
        },
        [goTo],
    );

    useEffect(() => {
        const stage = stageRef.current;
        if (!stage || stage.children.length < 2) return;

        const blocks = [...stage.children] as HTMLElement[];
        /** How far back each block was last put. */
        const stood: number[] = [];
        let near = false;
        /** The middle of the view, counted in blocks from the first one in view. */
        let centre = 0;
        /** Blocks further than this from the middle are out of sight. */
        let reach = 0;
        /** Half a block's width, in blocks. */
        let half = 0;
        let queued = 0;
        const look = () => {
            queued = 0;
            const at = position() / stride.current;
            first.current = Math.min(Math.round(at), last.current);
            setCurrent(first.current);
            blocks.forEach((block, index) => {
                const away = index - at - centre;
                // Only the side that faces the middle shows, and none while the middle is
                // in front of the block; it comes and goes edge-on, unseen.
                const side = !near || Math.abs(away) > reach ? '' : Math.abs(away) < half ? 'front' : away < 0 ? 'left' : 'right';
                if ((block.dataset.side ?? '') !== side) {
                    if (side) block.dataset.side = side;
                    else delete block.dataset.side;
                }
                const back = side && inward.current ? blockStand(away) : 0;
                if (stood[index] === back) return;
                stood[index] = back;
                const box = block.firstElementChild as HTMLElement;
                box.style.transform = back ? `translateZ(${(-inward.current * back).toFixed(1)}px)` : '';
                (box.lastElementChild as HTMLElement).style.opacity = back.toFixed(3);
            });
        };
        const onScroll = () => {
            queued ||= requestAnimationFrame(look);
        };
        const measure = () => {
            const width = blocks[0].offsetWidth;
            const style = getComputedStyle(stage);
            const edge = parseFloat(style.paddingInlineStart);
            inward.current = parseFloat(style.getPropertyValue('--inward'));
            stood.length = 0;
            stride.current = Math.abs(blocks[1].offsetLeft - blocks[0].offsetLeft);
            end.current = stage.scrollWidth - stage.clientWidth;
            last.current = Math.max(Math.round(end.current / stride.current), 0);
            centre = (stage.clientWidth / 2 - edge - width / 2) / stride.current;
            half = width / 2 / stride.current;
            reach = (stage.clientWidth + width) / 2 / stride.current + 0.5;
            halt();
            place(Math.min(first.current * stride.current, end.current));
            look();
        };
        const resize = new ResizeObserver(measure);
        resize.observe(stage);
        const seen = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.5 });
        seen.observe(stage);
        const approaching = new IntersectionObserver(
            ([entry]) => {
                near = entry.isIntersecting;
                if (near) setReflected(true);
                look();
            },
            { rootMargin: '25% 0px' },
        );
        approaching.observe(stage);
        stage.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            halt();
            resize.disconnect();
            seen.disconnect();
            approaching.disconnect();
            stage.removeEventListener('scroll', onScroll);
            cancelAnimationFrame(queued);
        };
    }, [halt]);

    useEffect(() => {
        if (!onScreen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            const by = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
            if (!by || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.target instanceof Element && event.target.closest(KEYS_TAKEN)) return;
            if (arrowStage() !== stageRef.current) return;
            event.preventDefault();
            step(by);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onScreen, step]);

    useEffect(() => {
        // In the middle of the blocks in view, where there are three.
        if (target) goTo(target.index - Math.floor((count - last.current - 1) / 2));
    }, [target, goTo, count]);

    useEffect(() => {
        if (held || tabbed || !onScreen || paused || current >= last.current || prefersStill()) return;
        let timer = 0;
        const walk = () => {
            const rest = touched.current + pace - performance.now();
            if (rest > 0) timer = window.setTimeout(walk, rest);
            else goTo(current + 1);
        };
        timer = window.setTimeout(walk, pace);
        return () => window.clearTimeout(timer);
    }, [held, tabbed, onScreen, paused, current, pace, goTo]);

    /** Holds the wall until the finger or the button is up, wherever that happens. */
    const takeHold = (pointer: string) => {
        halt();
        setHeld(true);
        // A finger that scrolls natively ends its pointer early, but not its touch.
        const ends = pointer === 'mouse' ? ['pointerup', 'pointercancel'] : ['pointerup', 'touchend', 'touchcancel'];
        const letGo = () => {
            ends.forEach((end) => window.removeEventListener(end, letGo));
            // Let go outside the wall, which then hears nothing of it.
            if (drag.current) {
                drag.current = null;
                if (stageRef.current && 'moving' in stageRef.current.dataset) goTo(Math.round(position() / stride.current), 0);
            }
            touched.current = performance.now();
            setHeld(false);
        };
        ends.forEach((end) => window.addEventListener(end, letGo));
    };

    // Touch and trackpad scroll natively; only the mouse needs help to drag.
    const onPointerDown = (event: PointerEvent) => {
        dragged.current = false;
        const gliding = motion.current.frame !== 0;
        takeHold(event.pointerType);
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        // Caught mid-glide, the wall waits under the hand instead of snapping to a block.
        if (gliding && stageRef.current) stageRef.current.dataset.moving = '';
        drag.current = { id: event.pointerId, startX: event.clientX, from: position(), lastX: event.clientX, lastAt: event.timeStamp, speed: 0, moved: false };
    };
    const onPointerMove = (event: PointerEvent) => {
        const hold = drag.current;
        const stage = stageRef.current;
        if (!hold || !stage) return;
        if (!hold.moved) {
            if (Math.abs(event.clientX - hold.startX) < DRAG_START) return;
            hold.moved = true;
            stage.setPointerCapture(hold.id);
            stage.dataset.moving = '';
            stage.dataset.dragging = '';
        }
        const elapsed = Math.max(event.timeStamp - hold.lastAt, 1) / 1000;
        hold.speed = 0.6 * hold.speed + 0.4 * ((event.clientX - hold.lastX) / elapsed);
        hold.lastX = event.clientX;
        hold.lastAt = event.timeStamp;
        place(Math.min(Math.max(hold.from + event.clientX - hold.startX, 0), end.current));
    };
    const onPointerEnd = (event: PointerEvent) => {
        const hold = drag.current;
        const stage = stageRef.current;
        drag.current = null;
        if (!hold || !stage) return;
        if (!hold.moved) {
            if ('moving' in stage.dataset) goTo(Math.round(position() / stride.current), 0);
            return;
        }
        dragged.current = event.type === 'pointerup';
        delete stage.dataset.dragging;
        const speed = event.timeStamp - hold.lastAt > 80 ? 0 : hold.speed;
        goTo(Math.round((position() + speed * DRAG_CARRY) / stride.current), speed);
    };

    const onWheel = (event: WheelEvent) => {
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        halt();
        touched.current = performance.now();
    };
    const blockOf = (node: EventTarget) => [...(stageRef.current?.children ?? [])].findIndex((block) => block.contains(node as Node));
    /** Letting go of a drag is not a click; a click on a block that sits back brings it out. */
    const onClickCapture = (event: MouseEvent) => {
        const index = blockOf(event.target);
        const bringOut = !dragged.current && inward.current > 0 && index >= 0 && index !== first.current;
        if (!dragged.current && !bringOut) return;
        dragged.current = false;
        event.preventDefault();
        event.stopPropagation();
        if (bringOut) goTo(index);
    };
    const onFocus = (event: FocusEvent) => {
        if (!event.target.matches(':focus-visible')) return;
        const index = blockOf(event.target);
        const beyond = index - first.current - (count - last.current - 1);
        if (index >= 0 && index < first.current) goTo(index);
        else if (beyond > 0) goTo(first.current + beyond);
    };

    return (
        <div className={cn('hall', className)}>
            <ul
                ref={stageRef}
                aria-label={label}
                tabIndex={0}
                className="hall-stage"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                onWheel={onWheel}
                onClickCapture={onClickCapture}
                onDragStart={(event) => event.preventDefault()}
                onFocus={onFocus}
                onKeyUp={(event) => event.key === 'Tab' && setTabbed(true)}
                onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setTabbed(false)}
            >
                <Reflected value={reflected}>{children}</Reflected>
            </ul>
        </div>
    );
}
