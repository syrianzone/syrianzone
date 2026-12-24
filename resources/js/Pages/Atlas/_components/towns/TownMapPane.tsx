import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link } from '@inertiajs/react';
import { ChevronLeft, Minus, Plus } from 'lucide-react';
import { peopleText, returnedTo, type Town } from '@/Domain/atlas/towns';
import { unproject } from '../../_lib/geometry';
import type { TownMap } from '../../_lib/townMap';

const BUTTON = 'border border-nights-land-line bg-nights-bg/95 font-semibold hover:bg-nights-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nights-accent';

/** MapLibre counts its pixels from the left, whatever the page's direction. */
const MAP_ORIGIN = { left: 0, top: 0 };

const wentBack = (town: Town): ReactNode => {
  const back = returnedTo(town);
  return back > 0 ? <>عاد إليها <b className="tabular-nums text-nights-accent">{peopleText(back)}</b></> : 'لم تُسجَّل عودة إليها';
};

/** The map and what lies on it: the date, the way back, the zoom, a town's ring and the card of the town under the pointer. */
export function TownMapPane({ containerRef, scene, town, ringed = town, when, legend, news, answers, describe = wentBack, hrefOf, onPick, onHome, children }: {
  containerRef: Ref<HTMLDivElement>;
  scene: TownMap | null;
  town: Town | null;
  /** The town with the ring: the open one unless given. */
  ringed?: Town | null;
  when: string;
  legend: boolean;
  /** What the shown date brought, in the legend's place. */
  news?: string;
  /** Which towns answer the pointer: all of them unless given. */
  answers?: (town: Town) => boolean;
  /** What the card says under a town's name. */
  describe?: (town: Town) => ReactNode;
  /** Where a pick leads when that is another page. A finger cannot hover, so its tap shows the card first and the card is the way there. */
  hrefOf?: (town: Town) => string;
  onPick: (town: Town) => void;
  onHome: () => void;
  children?: ReactNode;
}) {
  const ringRef = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState<{ town: Town; x: number; y: number; room: number; held: boolean } | null>(null);
  const [away, setAway] = useState(false);
  // The date can go back to before a town's light while its card is held.
  const hovered = pointed && (!answers || answers(pointed.town)) ? pointed : null;

  useEffect(() => {
    if (!scene) return;
    const { map } = scene;
    const canvas = map.getCanvas();
    const at = (place: Town) => map.project(unproject(place.x, place.y));
    const card = (found: Town, held: boolean) => ({ town: found, ...at(found), room: canvas.clientWidth, held });
    const leave = () => setPointed(null);
    const click = map.on('click', ({ point, originalEvent }) => {
      const touch = 'pointerType' in originalEvent && originalEvent.pointerType === 'touch';
      const found = scene.pick(point, touch, answers);
      const hold = found && touch && hrefOf;
      setPointed(hold ? card(found, true) : null);
      if (found && !hold) onPick(found);
    });
    const move = map.on('mousemove', ({ point }) => {
      const found = map.isMoving() ? null : scene.pick(point, false, answers);
      canvas.style.cursor = found ? 'pointer' : '';
      setPointed((shown) => (shown?.town === found ? shown : found && card(found, false)));
    });
    // A finger on the held card leaves the map as well.
    const out = map.on('mouseout', () => setPointed((shown) => (shown?.held ? shown : null)));
    const start = map.on('movestart', leave);
    const end = map.on('moveend', () => setAway(!scene.isHome()));
    return () => [click, move, out, start, end].forEach((listener) => listener.unsubscribe());
  }, [scene, onPick, answers, hrefOf]);

  useEffect(() => {
    if (!scene || !ringed) return;
    const follow = () => {
      if (!ringRef.current) return;
      const { x, y } = scene.map.project(unproject(ringed.x, ringed.y));
      ringRef.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    };
    follow();
    const listener = scene.map.on('move', follow);
    return () => listener.unsubscribe();
  }, [scene, ringed]);

  // The button leaves with the way back: focus stays on the map.
  const goHome = () => {
    scene?.map.getCanvas().focus({ preventScroll: true });
    onHome();
  };

  return (
    <div className="relative mt-2.5 h-[380px] overflow-hidden lg:mt-0 lg:h-auto lg:min-h-[480px] lg:flex-1">
      <div
        ref={containerRef}
        dir="ltr"
        className="sz-town-map !absolute inset-0 size-full max-lg:[mask-image:linear-gradient(to_bottom,transparent,#000_26px)] lg:[mask-image:linear-gradient(to_left,transparent,#000_90px)]"
      />
      <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-nights-bg via-nights-bg/80 to-transparent transition-opacity duration-700 motion-reduce:transition-none ${town || away ? '' : 'opacity-0'}`} />
      {scene && ringed && (
        <div ref={ringRef} aria-hidden="true" style={MAP_ORIGIN} className="pointer-events-none absolute size-[34px] rounded-full border-2 border-nights-ink [box-shadow:0_0_0_2px_hsl(var(--nights-bg)/0.6),inset_0_0_0_2px_hsl(var(--nights-bg)/0.6)]" />
      )}
      {hovered && (
        <div
          aria-hidden={!hovered.held}
          className={`absolute z-10 w-max max-w-60 rounded-[10px] border border-nights-land-line bg-nights-bg/95 text-sm shadow-lg ${hovered.held ? '' : 'pointer-events-none'}`}
          style={{ ...MAP_ORIGIN, transform: `translate(clamp(8px, ${hovered.x}px - 50%, ${hovered.room - 8}px - 100%), ${hovered.y}px) translateY(${hovered.y < 110 ? '16px' : 'calc(-100% - 14px)'})` }}
        >
          {hovered.held && hrefOf ? (
            <Link href={hrefOf(hovered.town)} className="flex items-center gap-2 rounded-[10px] py-2 pe-2 ps-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nights-accent">
              <span><b className="block text-base">{hovered.town.name}</b>{describe(hovered.town)}</span>
              <ChevronLeft aria-hidden="true" className="size-5 shrink-0 text-nights-accent" />
            </Link>
          ) : (
            <div className="px-3 py-2"><b className="block text-base">{hovered.town.name}</b>{describe(hovered.town)}</div>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 start-[18px] lg:bottom-4 lg:start-7">
        <p className="font-display text-[28px] font-extrabold leading-[1.1] tabular-nums [text-shadow:0_0_18px_hsl(var(--nights-bg)),0_0_6px_hsl(var(--nights-bg))] lg:text-[44px]">{when}</p>
        <p className={`mt-1.5 flex items-center gap-2 text-sm [text-shadow:0_0_6px_hsl(var(--nights-bg))] lg:mt-2.5 ${legend ? '' : 'invisible'}`}>
          <i aria-hidden="true" className="size-2.5 rounded-full bg-nights-accent shadow-[0_0_10px_2px_hsl(var(--nights-accent)/0.6)]" />
          {news ?? 'عاد إليها الضوء'}
        </p>
      </div>
      {scene && (
        <div dir="ltr" className="absolute end-auto start-[18px] top-3.5 flex items-start gap-2 lg:start-7 lg:top-6">
          <div className="flex flex-col">
            <button type="button" aria-label="تقريب" onClick={() => scene.zoomBy(1)} className={`grid size-10 place-items-center rounded-t-[10px] ${BUTTON}`}><Plus aria-hidden="true" className="size-5" /></button>
            <button type="button" aria-label="إبعاد" onClick={() => scene.zoomBy(-1)} className={`-mt-px grid size-10 place-items-center rounded-b-[10px] ${BUTTON}`}><Minus aria-hidden="true" className="size-5" /></button>
          </div>
          {(town || away) && <button type="button" onClick={goHome} className={`min-h-10 rounded-[10px] px-3.5 text-[15px] ${BUTTON}`}>كل سوريا</button>}
        </div>
      )}
      {children}
    </div>
  );
}
