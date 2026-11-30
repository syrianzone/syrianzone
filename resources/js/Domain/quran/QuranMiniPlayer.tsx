import React from 'react';
import { Link, router } from '@inertiajs/react';
import {
  BookOpen, ChevronLeft, ChevronRight, ChevronUp, Loader2, Maximize2, Pause, Play,
  Radio, Volume2, VolumeX, X,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Card } from '@/Components/ui/card';
import QuranWordWindow from './QuranWordWindow';
import { useQuranPlayer } from '@/Domain/quran/quranPlayer';
import { SURAH_NAMES_AR, recitationByCode } from '@/Domain/quran/quran';
import { useQuranTarget } from '@/Domain/quran/targetAyah';
import { isFullBleed, pathnameOf } from '@/Lib/routes';
import { miniPlayerPlacement } from '@/Domain/quran/miniPlayerRules';
import { cn } from '@/Lib/utils';

// The persistent "now playing" for the shared Quran player, whichever surface
// started it: the radio (إذاعة القرآن) or the reader. It appears once the
// visitor leaves the page that owns the playback, so they can see what is
// recited, pause it, and go back to it in one tap. QuranMiniPlayerHost mounts
// it above the Inertia page, so one instance lives through every visit.
//
// It floats like a picture-in-picture window. Drag it anywhere: it follows the
// pointer once per frame, a soft magnet draws it in as it nears a corner, and
// on release it is thrown (with the pointer's velocity) to the nearest corner
// and settles there on a spring. The corner is a per-viewer convenience kept
// in localStorage. The grip at the top moves it by keyboard too: Enter cycles
// the corners, the arrow keys pick a side; Escape cancels a drag.
//
// On phones it is a full-width bar docked at the bottom by default (its own
// remembered position, separate from the desktop corner), it only moves up or
// down, and while docked at the bottom it publishes its height as
// `--sz-mini-player-inset`, so the page gains matching room at its end (the
// spacer in QuranMiniPlayerHost) and scroll padding, toasts and the consent
// card clear it. It steps aside while the on-screen keyboard is up. Every
// inset includes the device's safe area. Nothing here fetches anything.

type Corner = 'bottom-start' | 'bottom-end' | 'top-end' | 'top-start';
type Point = { x: number; y: number };

const CORNERS: Corner[] = ['bottom-start', 'bottom-end', 'top-end', 'top-start'];
const CORNER_KEY = 'sz-quran-mini-player-corner';
const NARROW_CORNER_KEY = 'sz-quran-mini-player-corner-narrow';
/** Below this width the window is the full-width bar (Tailwind's `md`). */
const NARROW_QUERY = '(max-width: 767px)';
/** Breathing room between the docked bar and the page content above it. */
const DOCK_GAP = 8;

/** Pixels the pointer travels before a press becomes a drag. */
const DRAG_THRESHOLD = 5;
/** Keep the window this far inside the viewport while dragging. */
const VIEWPORT_MARGIN = 8;
/** Radius (px) within which a corner starts pulling, and the pull at contact. */
const MAGNET_RADIUS = 96;
const MAGNET_STRENGTH = 0.45;
/** How far ahead (ms) the release velocity is projected to pick a corner. */
const THROW_PROJECTION_MS = 220;
/** The lift while held. */
const LIFT_SCALE = 1.03;
const LIFT_MS = 140;
/** A drop swallows the click that some browsers send after it, up to this long. */
const CLICK_GUARD_MS = 400;
/** The ease-out shared by the entrance and the expand/collapse. */
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

function readCorner(key: string): Corner {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored && (CORNERS as string[]).includes(stored)) return stored as Corner;
  } catch {
    /* storage blocked */
  }
  return 'bottom-start';
}

function writeCorner(key: string, corner: Corner): void {
  try {
    window.localStorage.setItem(key, corner);
  } catch {
    /* storage blocked */
  }
}

// Safe areas (notch, home indicator, rounded corners, Android gesture bar).
// They read 0 unless the page opts into `viewport-fit=cover`, so these are
// correct either way. Sides use the larger of the two so a landscape phone
// keeps clear of the notch on whichever side it is.
const SAFE_SIDE = 'max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))';
const SAFE_BOTTOM = 'env(safe-area-inset-bottom, 0px)';
const SAFE_TOP = 'env(safe-area-inset-top, 0px)';

/**
 * Logical insets for a corner, so the same
 * corner means the same thing in RTL and LTR.
 */
function cornerStyle(corner: Corner, narrow: boolean): React.CSSProperties {
  const [vertical, side] = corner.split('-') as ['top' | 'bottom', 'start' | 'end'];
  const edge = narrow ? '0.5rem' : '1rem';
  const inline = `calc(${edge} + ${SAFE_SIDE})`;
  return {
    top: vertical === 'top' ? `calc(max(var(--sz-navbar-h, 4rem), ${SAFE_TOP}) + 0.5rem)` : undefined,
    bottom: vertical === 'bottom' ? `calc(${edge} + ${SAFE_BOTTOM})` : undefined,
    // The phone bar spans the viewport between both edges (not `100vw`, which
    // would run under a classic scrollbar); the card sits in one corner.
    insetInlineStart: narrow || side === 'start' ? inline : undefined,
    insetInlineEnd: narrow || side === 'end' ? inline : undefined,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function centerOf(el: HTMLElement): Point {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Where the window's top-left lands in each corner, measured with an invisible
 * probe of the same size laid out by the same CSS (so the navbar height, safe
 * areas and writing direction are all the browser's, not re-derived here).
 */
function measureAnchors(el: HTMLElement, width: number, height: number, narrow: boolean): Record<Corner, Point> {
  const probe = document.createElement('div');
  probe.dir = window.getComputedStyle(el).direction;
  Object.assign(probe.style, {
    position: 'fixed', visibility: 'hidden', pointerEvents: 'none', width: `${width}px`, height: `${height}px`,
  });
  document.body.appendChild(probe);
  const anchors = {} as Record<Corner, Point>;
  for (const corner of CORNERS) {
    probe.style.top = probe.style.bottom = probe.style.insetInlineStart = probe.style.insetInlineEnd = 'auto';
    Object.assign(probe.style, cornerStyle(corner, narrow), { width: `${width}px` });
    const r = probe.getBoundingClientRect();
    anchors[corner] = { x: r.left, y: r.top };
  }
  probe.remove();
  return anchors;
}

/**
 * A slightly under-damped spring (damping ratio ≈ 0.77, ~2% overshoot)
 * sampled into a CSS `linear()` easing, so the snap runs as a compositor
 * animation rather than a JS loop. Browsers without `linear()` get an
 * ease-out curve instead.
 */
const SNAP = (() => {
  const fallback = { easing: EASE_OUT, duration: 380 };
  if (typeof CSS === 'undefined' || !CSS.supports?.('animation-timing-function', 'linear(0, 1)')) return fallback;
  const stiffness = 170;
  const damping = 20;
  const w0 = Math.sqrt(stiffness);
  const zeta = damping / (2 * w0);
  const wd = w0 * Math.sqrt(1 - zeta * zeta);
  const duration = Math.log(1000) / (zeta * w0); // until the wobble is under 0.1%
  const steps = 56;
  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * duration;
    const x = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
    points.push(i === steps ? '1' : x.toFixed(4));
  }
  return { easing: `linear(${points.join(', ')})`, duration: Math.round(duration * 1000) };
})();

interface DragState {
  id: number;
  start: Point;
  /** Laid-out (untransformed) top-left, and the visual offset at press time. */
  layout: Point;
  base: Point;
  size: { width: number; height: number };
  anchors: Record<Corner, Point> | null;
  moved: boolean;
  liftAt: number;
  lift: number;
  pointer: Point;
  /** Visual top-left of the window in the last frame. */
  pos: Point;
  samples: Array<{ t: number; x: number; y: number }>;
  frame: number | null;
  /** The phone bar is full width: it only travels up and down. */
  lockX: boolean;
}

type Flip = { center: Point; scale: number };

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = React.useState(() => window.matchMedia?.(query).matches ?? false);
  React.useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** Text inputs raise the on-screen keyboard; buttons, toggles and sliders do not. */
const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
function raisesKeyboard(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type);
}

/**
 * True while a text field has focus on a touch device, i.e. while the
 * on-screen keyboard is (about to be) up: a docked bar would otherwise ride
 * on top of the keyboard and cover the field being typed in.
 */
function useSoftKeyboardOpen(): boolean {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return;
    const onFocusIn = (e: FocusEvent) => setOpen(raisesKeyboard(e.target));
    // Focus may be moving to another field: decide once it lands.
    const onFocusOut = () => window.requestAnimationFrame(() => setOpen(raisesKeyboard(document.activeElement)));
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    setOpen(raisesKeyboard(document.activeElement));
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);
  return open;
}

/** The current pathname, kept by Inertia's navigate event (this lives outside the page). */
function usePathname(): string {
  const [pathname, setPathname] = React.useState(() => pathnameOf(window.location.pathname));
  React.useEffect(
    () => router.on('navigate', (event) => setPathname(pathnameOf(event.detail.page.url))),
    [],
  );
  return pathname;
}

function useSnapToCorner(visible: boolean, narrow: boolean, pinTop: boolean) {
  const ref = React.useRef<HTMLElement | null>(null);
  // One remembered position per form factor: a corner on wide screens, top
  // or bottom for the phone bar (bottom unless the visitor moved it).
  const [corners, setCorners] = React.useState(() => ({
    wide: readCorner(CORNER_KEY),
    narrow: readCorner(NARROW_CORNER_KEY),
  }));
  const stored = narrow ? corners.narrow : corners.wide;
  // A page with its own bottom transport bar pins the window to the top
  // (the visitor's corner is kept for everywhere else).
  const corner: Corner = pinTop ? (`top-${stored.split('-')[1]}` as Corner) : stored;
  const [dragging, setDragging] = React.useState(false);
  const [moves, setMoves] = React.useState(0);
  const flipFrom = React.useRef<Flip | null>(null);
  const clickGuardUntil = React.useRef(0);
  const drag = React.useRef<DragState | null>(null);

  const settleInto = React.useCallback((next: Corner, from: Flip | null) => {
    flipFrom.current = from;
    setCorners((c) => (narrow ? { ...c, narrow: next } : { ...c, wide: next }));
    writeCorner(narrow ? NARROW_CORNER_KEY : CORNER_KEY, next);
    setMoves((n) => n + 1);
  }, [narrow]);

  // FLIP: the window is already laid out in its new corner; play it from
  // where it was (the drop point, or the old corner) into place on the spring.
  React.useLayoutEffect(() => {
    const el = ref.current;
    const from = flipFrom.current;
    flipFrom.current = null;
    if (!el || !from || prefersReducedMotion() || typeof el.animate !== 'function') return;
    el.getAnimations().forEach((a) => a.cancel());
    const to = centerOf(el);
    const dx = from.center.x - to.x;
    const dy = from.center.y - to.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && from.scale === 1) return;
    el.animate(
      [
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${from.scale})` },
        { transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: SNAP.duration, easing: SNAP.easing },
    );
  }, [moves]);

  // Entrance: a short rise into place each time the window comes on screen
  // (playback started, or the visitor left the page that owns it).
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!visible || !el || prefersReducedMotion() || typeof el.animate !== 'function') return;
    el.animate(
      [{ opacity: 0, transform: 'translate3d(0, 12px, 0) scale(0.96)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, easing: EASE_OUT },
    );
  }, [visible]);

  // One write per frame, whatever the pointer's event rate.
  const paint = () => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el) return;
    d.frame = null;

    let x = d.layout.x + d.base.x + (d.lockX ? 0 : d.pointer.x - d.start.x);
    let y = d.layout.y + d.base.y + (d.pointer.y - d.start.y);
    if (!d.lockX) x = clamp(x, VIEWPORT_MARGIN, window.innerWidth - VIEWPORT_MARGIN - d.size.width);
    y = clamp(y, VIEWPORT_MARGIN, window.innerHeight - VIEWPORT_MARGIN - d.size.height);

    // The magnet: within MAGNET_RADIUS of a corner, ease part of the way
    // toward it, more the closer it gets (quadratic, so it is felt late and soft).
    if (d.anchors) {
      let nearest: Point | null = null;
      let best = Infinity;
      for (const c of CORNERS) {
        const a = d.anchors[c];
        const dist = Math.hypot(a.x - x, a.y - y);
        if (dist < best) {
          best = dist;
          nearest = a;
        }
      }
      if (nearest && best < MAGNET_RADIUS) {
        const pull = MAGNET_STRENGTH * (1 - best / MAGNET_RADIUS) ** 2;
        x += (nearest.x - x) * pull;
        y += (nearest.y - y) * pull;
      }
    }

    d.pos = { x, y };
    d.lift = d.liftAt === 0 ? 1 : 1 + (LIFT_SCALE - 1) * Math.min(1, (performance.now() - d.liftAt) / LIFT_MS);
    el.style.transform = `translate3d(${x - d.layout.x}px, ${y - d.layout.y}px, 0) scale(${d.lift})`;
    // Keep painting until the lift has finished easing in.
    if (d.liftAt !== 0 && d.lift < LIFT_SCALE) d.frame = window.requestAnimationFrame(paint);
  };

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || d.id !== e.pointerId || !el) return;
    d.pointer = { x: e.clientX, y: e.clientY };
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) < DRAG_THRESHOLD) return;
      d.moved = true;
      d.liftAt = prefersReducedMotion() ? 0 : performance.now();
      d.anchors = measureAnchors(el, d.size.width, d.size.height, narrow);
      el.style.willChange = 'transform';
      setDragging(true);
    }
    e.preventDefault();
    const now = performance.now();
    d.samples.push({ t: now, x: e.clientX, y: e.clientY });
    while (d.samples.length > 2 && now - d.samples[0].t > 100) d.samples.shift();
    if (d.frame === null) d.frame = window.requestAnimationFrame(paint);
  };

  /** Ends the drag in progress: `drop` throws it to a corner, otherwise it goes home. */
  const finish = (drop: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    listen(false);
    if (d.frame !== null) window.cancelAnimationFrame(d.frame);
    const el = ref.current;
    if (!el) return;
    el.style.willChange = '';
    if (!d.moved) {
      // A press that never became a drag: finish any snap it interrupted.
      if (el.style.transform) {
        const from = { center: centerOf(el), scale: 1 };
        el.style.transform = '';
        settleInto(corner, from);
      }
      return;
    }
    setDragging(false);
    clickGuardUntil.current = performance.now() + CLICK_GUARD_MS;
    const from = { center: centerOf(el), scale: d.lift };
    el.style.transform = '';
    if (!drop || !d.anchors) {
      settleInto(corner, from);
      return;
    }

    // Throw: project the release velocity a little ahead, then take the
    // nearest corner to where the window was heading.
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const dt = last && first ? last.t - first.t : 0;
    const fresh = last ? performance.now() - last.t < 60 : false;
    const vx = dt > 0 && fresh ? (last.x - first.x) / dt : 0;
    const vy = dt > 0 && fresh ? (last.y - first.y) / dt : 0;
    const aim = { x: d.pos.x + vx * THROW_PROJECTION_MS, y: d.pos.y + vy * THROW_PROJECTION_MS };
    let next = corner;
    let best = Infinity;
    const side = corner.split('-')[1];
    for (const c of CORNERS) {
      // The phone bar keeps its side: only top or bottom is a choice there.
      if (d.lockX && !c.endsWith(side)) continue;
      const dist = Math.hypot(d.anchors[c].x - aim.x, d.anchors[c].y - aim.y);
      if (dist < best) {
        best = dist;
        next = c;
      }
    }
    settleInto(next, from);
  };

  const onUp = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    finish(e.type === 'pointerup');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    finish(false);
  };
  const onBlur = () => finish(false);

  // Window listeners for the life of one drag (the pointer leaves the window
  // at once, and capturing it would steal the click from the link). Stable
  // wrappers, so the very functions added are the ones removed.
  const latest = React.useRef({ onMove, onUp, onKey, onBlur });
  latest.current = { onMove, onUp, onKey, onBlur };
  const [stable] = React.useState(() => ({
    move: (e: PointerEvent) => latest.current.onMove(e),
    up: (e: PointerEvent) => latest.current.onUp(e),
    key: (e: KeyboardEvent) => latest.current.onKey(e),
    blur: () => latest.current.onBlur(),
  }));
  function listen(on: boolean) {
    if (on) {
      window.addEventListener('pointermove', stable.move, { passive: false });
      window.addEventListener('pointerup', stable.up);
      window.addEventListener('pointercancel', stable.up);
      window.addEventListener('keydown', stable.key);
      window.addEventListener('blur', stable.blur);
    } else {
      window.removeEventListener('pointermove', stable.move);
      window.removeEventListener('pointerup', stable.up);
      window.removeEventListener('pointercancel', stable.up);
      window.removeEventListener('keydown', stable.key);
      window.removeEventListener('blur', stable.blur);
    }
  }

  // Going off screen (a visit to the owning page) or unmounting ends a drag.
  React.useEffect(() => {
    if (visible) return;
    if (drag.current) {
      if (drag.current.frame !== null) window.cancelAnimationFrame(drag.current.frame);
      drag.current = null;
      listen(false);
      setDragging(false);
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => () => {
    if (drag.current?.frame != null) window.cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    listen(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDown = (e: React.PointerEvent) => {
    const el = ref.current;
    if (e.button !== 0 || !el || drag.current) return;
    // Controls keep their own press; the rest of the window is the handle.
    if ((e.target as HTMLElement).closest('button:not([data-drag-grip]), input')) return;
    // Catch it mid-snap where it is, not where the snap was going.
    const visual = el.getBoundingClientRect();
    el.getAnimations().forEach((a) => a.cancel());
    el.style.transform = '';
    const layout = el.getBoundingClientRect();
    const base = {
      x: visual.left - layout.left + (visual.width - layout.width) / 2,
      y: visual.top - layout.top + (visual.height - layout.height) / 2,
    };
    if (Math.abs(base.x) > 0.5 || Math.abs(base.y) > 0.5) {
      el.style.transform = `translate3d(${base.x}px, ${base.y}px, 0)`;
    }
    drag.current = {
      id: e.pointerId,
      start: { x: e.clientX, y: e.clientY },
      layout: { x: layout.left, y: layout.top },
      base,
      size: { width: layout.width, height: layout.height },
      anchors: null,
      moved: false,
      liftAt: 0,
      lift: 1,
      pointer: { x: e.clientX, y: e.clientY },
      pos: { x: layout.left + base.x, y: layout.top + base.y },
      samples: [],
      frame: null,
      lockX: narrow,
    };
    listen(true);
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (performance.now() > clickGuardUntil.current) return;
    clickGuardUntil.current = 0;
    e.preventDefault();
    e.stopPropagation();
  };

  const moveTo = (next: Corner) => {
    const el = ref.current;
    if (next === corner) return;
    settleInto(next, el ? { center: centerOf(el), scale: 1 } : null);
  };

  // Keyboard: Enter/Space cycles the corners, arrows pick a side.
  const onGripKeyDown = (e: React.KeyboardEvent) => {
    const [vertical, side] = corner.split('-') as ['top' | 'bottom', 'start' | 'end'];
    const rtl = ref.current ? window.getComputedStyle(ref.current).direction === 'rtl' : true;
    let next: Corner | null = null;
    if (e.key === 'ArrowUp') next = `top-${side}`;
    else if (e.key === 'ArrowDown') next = `bottom-${side}`;
    else if (narrow) next = null; // the full-width bar has no sides
    else if (e.key === 'ArrowLeft') next = `${vertical}-${rtl ? 'end' : 'start'}`;
    else if (e.key === 'ArrowRight') next = `${vertical}-${rtl ? 'start' : 'end'}`;
    if (!next) return;
    e.preventDefault();
    moveTo(next);
  };

  const cycle = () => {
    const [vertical, side] = corner.split('-');
    if (narrow) moveTo(`${vertical === 'top' ? 'bottom' : 'top'}-${side}` as Corner);
    else moveTo(CORNERS[(CORNERS.indexOf(corner) + 1) % CORNERS.length]);
  };

  return { ref, corner, dragging, onPointerDown, onClickCapture, onGripKeyDown, cycle };
}

/** A small level meter while the recitation plays (still under reduced motion). */
function Equalizer() {
  return (
    <span className="sz-eq" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

/**
 * The source icon, cross-faded into the equalizer while reciting, at the size
 * of the label text it sits in, so it costs the window no width of its own.
 */
function SourceMark({ icon: Icon, reciting }: { icon: React.ElementType; reciting: boolean }) {
  const layer = 'col-start-1 row-start-1 transition-[opacity,transform] duration-300';
  return (
    <span aria-hidden="true" className="grid h-3 w-3.5 shrink-0 place-items-center text-primary">
      <Icon className={cn(layer, 'h-3 w-3', reciting ? 'scale-75 opacity-0' : 'scale-100 opacity-100')} />
      <span className={cn(layer, reciting ? 'scale-100 opacity-100' : 'scale-75 opacity-0')}>
        <Equalizer />
      </span>
    </span>
  );
}

/**
 * Hairline progress through the current ayah, filling from the start edge.
 * Its own subscriber, so the few-times-a-second progress ticks re-render this
 * bar and not the window. The width eases across the gap between ticks, and
 * snaps (no transition) when a new ayah starts it over.
 */
function ProgressHairline() {
  const progress = useQuranPlayer((s) => s.progress);
  const restarting = progress < 0.04;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-primary/10" aria-hidden="true">
      <div
        className={cn('h-full rounded-full bg-primary/70', !restarting && 'transition-[width] duration-300 ease-linear')}
        style={{ width: `${(progress * 100).toFixed(2)}%` }}
      />
    </div>
  );
}

/**
 * Collapses a child to zero width (grid track animation, so the content keeps
 * its own size while the track opens) and takes it out of the tab order.
 */
function Reveal({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn(
        'grid shrink-0 transition-[grid-template-columns,opacity] duration-300',
        open ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0',
      )}
      style={{ transitionTimingFunction: EASE_OUT }}
    >
      <div className="min-w-0 overflow-hidden">{children}</div>
    </div>
  );
}

export default function QuranMiniPlayer() {
  const pathname = usePathname();
  const narrow = useMediaQuery(NARROW_QUERY);
  const keyboardOpen = useSoftKeyboardOpen();

  const source = useQuranPlayer((s) => s.source);
  const current = useQuranPlayer((s) => s.current);
  const playing = useQuranPlayer((s) => s.playing);
  const loading = useQuranPlayer((s) => s.loading);
  const error = useQuranPlayer((s) => s.error);
  const muted = useQuranPlayer((s) => s.muted);
  const recitationCode = useQuranPlayer((s) => s.recitationCode);
  const toggle = useQuranPlayer((s) => s.toggle);
  const next = useQuranPlayer((s) => s.next);
  const prev = useQuranPlayer((s) => s.prev);
  const stop = useQuranPlayer((s) => s.stop);
  const setMuted = useQuranPlayer((s) => s.setMuted);
  const setTargetAyah = useQuranTarget((s) => s.setTargetAyah);

  // Hidden only on the page that owns this playback (it shows the full
  // controls); pinned to the top where the page has its own bottom bar.
  const placement = miniPlayerPlacement(pathname, source);
  const visible = placement !== 'hidden' && !keyboardOpen;

  const { ref, corner, dragging, onPointerDown, onClickCapture, onGripKeyDown, cycle } =
    useSnapToCorner(visible, narrow, placement === 'top');

  // Docked at the bottom of a phone, the bar covers the end of the page:
  // publish the room it takes (its height + bottom offset + safe area + gap)
  // for the page spacer, scroll padding, toasts and consent card. Full-bleed
  // pages (maps, studio) have no end to reveal, so they are left alone.
  const docked = visible && narrow && corner.startsWith('bottom') && !isFullBleed(pathname);
  React.useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!docked || !el) return;
    let last = -1;
    const update = () => {
      // offsetTop is the laid-out position (a fixed element's offset from the
      // viewport), unaffected by a snap or entrance animation in flight.
      const inset = Math.max(0, Math.ceil(window.innerHeight - el.offsetTop + DOCK_GAP));
      if (inset === last) return;
      last = inset;
      root.style.setProperty('--sz-mini-player-inset', `${inset}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--sz-mini-player-inset');
    };
  }, [docked, ref]);
  // Wide screens open with the full card, phones with the compact bar.
  const [expanded, setExpanded] = React.useState(() => window.matchMedia?.('(min-width: 768px)').matches ?? true);
  const [closing, setClosing] = React.useState(false);
  const detailsId = React.useId();

  if (!visible) return null;

  // Ownerless audio cannot happen (the engine pauses it), but if it ever
  // does it is still shown, as a recitation that leads to the reader.
  const isRadio = source === 'continuous';
  const SourceIcon = isRadio ? Radio : BookOpen;
  const sourceName = isRadio ? 'إذاعة القرآن' : source === 'reader' ? 'قارئ القرآن' : 'تلاوة القرآن';
  const href = isRadio ? '/muslim/radio' : '/muslim/quran';
  const surahName = current ? SURAH_NAMES_AR[current.surah] ?? `سورة ${current.surah}` : null;
  const reciter = recitationByCode(recitationCode).nameAr;
  const playLabel = playing ? 'إيقاف مؤقت' : 'تشغيل';
  const reciting = playing && !loading;

  // The reader lands on the ayah being recited.
  const goBack = () => {
    if (!isRadio && current) setTargetAyah(`${current.surah}:${current.ayah}`);
  };

  // Close: a short settle out of view, then stop (which unmounts the window).
  const close = () => {
    const el = ref.current;
    if (closing) return;
    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') {
      stop();
      return;
    }
    setClosing(true);
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0, 8px, 0) scale(0.96)' }],
      { duration: 170, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    ).finished.then(stop, stop);
  };

  const playButton = (size: 'sm' | 'lg') => (
    <Button
      size="icon"
      onClick={toggle}
      disabled={loading}
      className={cn(
        'shrink-0 rounded-full shadow-sm transition-transform active:scale-95',
        size === 'lg' ? 'h-12 w-12' : 'h-11 w-11 md:h-10 md:w-10',
      )}
      title={playLabel}
      aria-label={playLabel}
    >
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : playing ? (
        <Pause className="h-5 w-5 fill-current" />
      ) : (
        <Play className="ms-0.5 h-5 w-5 fill-current" />
      )}
    </Button>
  );

  // 44px targets on phones, 36px with a pointer.
  const iconButton = 'h-11 w-11 shrink-0 rounded-full text-muted-foreground hover:text-foreground md:h-9 md:w-9';

  return (
    // A labelled region: the player sits outside <main>, so it needs its own landmark.
    <section
      ref={ref}
      dir="rtl"
      aria-label={`مشغّل ${sourceName}`}
      style={cornerStyle(corner, narrow)}
      onClickCapture={onClickCapture}
      className={cn('fixed z-40 md:w-80', closing && 'pointer-events-none')}
    >
      <Card
        onPointerDown={onPointerDown}
        className={cn(
          'group/mini relative touch-none select-none overflow-hidden rounded-2xl [-webkit-tap-highlight-color:transparent] border-border/70 bg-card/95 shadow-xl backdrop-blur-md',
          'transition-[box-shadow] duration-200',
          dragging ? 'cursor-grabbing shadow-2xl ring-1 ring-primary/25' : 'cursor-grab',
        )}
      >
        {/* The grip: shows the window can be moved, and moves it by keyboard. */}
        <button
          type="button"
          data-drag-grip=""
          onClick={cycle}
          onKeyDown={onGripKeyDown}
          title="اسحب لنقل المشغّل، أو استخدم الأسهم"
          aria-label="نقل المشغّل إلى زاوية أخرى"
          className="mx-auto flex h-5 w-20 cursor-grab md:h-4 md:w-16 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              'h-1 w-8 rounded-full transition-colors duration-200',
              dragging ? 'bg-primary/60' : 'bg-muted-foreground/25 group-hover/mini:bg-muted-foreground/50',
            )}
          />
        </button>

        <div className="flex items-center gap-1 px-2.5 pb-2.5">
          <Link
            href={href}
            draggable={false}
            onClick={goBack}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`فتح ${sourceName}`}
          >
            <span className="min-w-0 ps-1 leading-tight">
              {/* The source label carries the mark (equalizer while reciting). */}
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                <SourceMark icon={SourceIcon} reciting={reciting} />
                <span className="truncate">{sourceName}</span>
              </span>
              <span className="mt-0.5 block truncate text-sm font-bold">
                {current ? (
                  <>
                    {surahName}
                    <span className="font-medium text-muted-foreground"> · آية {current.ayah}</span>
                  </>
                ) : (
                  // Before the first ayah is known (the queue is still loading).
                  <span className="font-medium text-muted-foreground">جارٍ تجهيز التلاوة…</span>
                )}
              </span>
              <span className={cn('mt-0.5 block truncate text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>
                {error ?? reciter}
              </span>
            </span>
          </Link>

          {/* Compact bar: play/pause beside the title (the expanded card has it centre stage). */}
          <Reveal open={!expanded}>
            <div className="p-0.5">{playButton('sm')}</div>
          </Reveal>

          <Button
            variant="ghost"
            size="icon"
            className={iconButton}
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls={detailsId}
            title={expanded ? 'تصغير المشغّل' : 'توسيع المشغّل'}
            aria-label={expanded ? 'تصغير المشغّل' : 'توسيع المشغّل'}
          >
            <ChevronUp className={cn('h-4 w-4 transition-transform duration-300', expanded && 'rotate-180')} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={iconButton}
            onClick={close}
            title="إيقاف التلاوة وإغلاق المشغّل"
            aria-label="إيقاف التلاوة وإغلاق المشغّل"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Expands by animating the grid row, so the height follows the content. */}
        <div
          id={detailsId}
          inert={!expanded}
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-300',
            expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          )}
          style={{ transitionTimingFunction: EASE_OUT }}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="space-y-3 px-3 pb-3.5">
              {/* The header already names the surah and ayah: the window shows only the words. */}
              <div className="rounded-xl border border-border/50 bg-muted/30 px-2 py-2">
                <QuranWordWindow compact showSurahName={false} />
              </div>

              <div className="flex items-center justify-between">
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  onClick={() => setMuted(!muted)}
                  title={muted ? 'إلغاء الكتم' : 'كتم الصوت'}
                  aria-label={muted ? 'إلغاء الكتم' : 'كتم الصوت'}
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </Button>
                <div className="flex items-center gap-3">
                  <Button variant="ghost" size="icon" className={iconButton} onClick={prev} title="الآية السابقة" aria-label="الآية السابقة">
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                  {playButton('lg')}
                  <Button variant="ghost" size="icon" className={iconButton} onClick={next} title="الآية التالية" aria-label="الآية التالية">
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                </div>
                <Button asChild variant="ghost" size="icon" className={iconButton}>
                  <Link href={href} draggable={false} onClick={goBack} title={`فتح ${sourceName}`} aria-label={`فتح ${sourceName}`}>
                    <Maximize2 className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Errors are announced; the subtitle line shows them. */}
        <span role="status" className="sr-only">{error ?? ''}</span>

        <ProgressHairline />
      </Card>
    </section>
  );
}
