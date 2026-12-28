import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import type { MapTown } from '@/Domain/newsMap/places';
import { showsWorld } from '@/Domain/newsMap/select';
import type { Story } from '@/Domain/newsMap/types';
import { useColorScheme } from '@/Lib/theme';
import { cn } from '@/Lib/utils';
import type { Scene } from '../_map/core';
import type { Stage } from '../_map/stage';
import { isStill } from '../_lib/motion';
import { OVER_MAP } from './styles';

export type Drawer = Stage['picture'];

interface StageViewProps {
  scene: Scene;
  towns: readonly MapTown[] | null;
  /** The way back from a story or a place, or null when all of Syria is shown. */
  back: { label: string; press: () => void } | null;
  onStory: (story: Story) => void;
  onTown: (town: MapTown) => void;
  onNote: (note: string) => void;
  /** Hands over what draws the map at another size, for a picture to share. */
  onDrawer: (draw: Drawer | null) => void;
  /** The bar under the map. */
  children: ReactNode;
}

const LAYER = 'absolute inset-0 size-full';
/** The library's zoom buttons and credit line in the look of what else lies over the map. Its own file is in no layer, so ours only win with `!`. */
const CONTROLS = '[&_.maplibregl-ctrl-group]:rounded-[0.625rem]! [&_.maplibregl-ctrl-group]:border-[1.5px]! [&_.maplibregl-ctrl-group]:border-border! [&_.maplibregl-ctrl-group]:bg-popover/95! [&_.maplibregl-ctrl-group]:shadow-none! [&_.maplibregl-ctrl-group_button]:size-10! [&_.maplibregl-ctrl-group_button+button]:border-border! [&_.maplibregl-ctrl-attrib]:m-0! [&_.maplibregl-ctrl-attrib]:rounded-ee-lg! [&_.maplibregl-ctrl-attrib]:border-0! [&_.maplibregl-ctrl-attrib]:bg-popover/90! [&_.maplibregl-ctrl-attrib]:text-[0.6875rem]! [&_.maplibregl-ctrl-attrib]:text-muted-foreground! [&_.maplibregl-ctrl-attrib_a]:text-inherit! [&_.maplibregl-ctrl-attrib]:[direction:ltr]!';

const placeKey = ({ view }: Scene) => {
  const { where } = view;
  const id = where.kind === 'governorate' ? where.id : where.kind === 'town' ? where.code : where.kind === 'abroad' ? where.country : '';
  return `${where.kind}-${id}-${showsWorld(view)}`;
};

/** The map with everything over it. The drawing itself lives in `_map/` and loads after the page. */
export function StageView({ scene, towns, back, onStory, onTown, onNote, onDrawer, children }: StageViewProps) {
  const scheme = useColorScheme();
  const host = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const shown = useRef(scene);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [tries, setTries] = useState(0);

  // What the page wants now, for a stage that is still loading and for presses that come later.
  const wanted = useRef({ scene, scheme, towns, onStory, onTown, onNote, onDrawer });
  useEffect(() => {
    wanted.current = { scene, scheme, towns, onStory, onTown, onNote, onDrawer };
  });

  useEffect(() => {
    let left = false;
    setState('loading');
    import('../_map/stage').then(({ createStage }) => {
      if (left) return;
      const now = wanted.current;
      shown.current = now.scene;
      const made = createStage({
        host: host.current!,
        container: container.current!,
        canvas: canvas.current!,
        scheme: now.scheme,
        still: isStill(),
        scene: now.scene,
        onStory: (story) => wanted.current.onStory(story),
        onTown: (town) => wanted.current.onTown(town),
        onKey: (note) => wanted.current.onNote(note),
        onReady: () => setState('ready'),
        onFailed: () => setState('failed'),
      });
      stage.current = made;
      if (now.towns) made.setTowns(now.towns);
      now.onDrawer(made.picture);
    }).catch((error: unknown) => {
      console.error('[news map] the map did not load', error);
      if (!left) setState('failed');
    });
    return () => {
      left = true;
      wanted.current.onDrawer(null);
      stage.current?.destroy();
      stage.current = null;
    };
  }, [tries]);

  useEffect(() => {
    const before = shown.current;
    if (!stage.current || before === scene) return;
    shown.current = scene;
    stage.current.show(scene, placeKey(before) === placeKey(scene) ? 'stay' : 'travel');
  }, [scene]);
  useEffect(() => stage.current?.setScheme(scheme), [scheme]);
  useEffect(() => { if (towns) stage.current?.setTowns(towns); }, [towns]);

  return (
    <div className="relative isolate h-[min(66vh,33.75rem)] min-h-[26.875rem] overflow-hidden bg-muted max-lg:-mx-4 lg:order-2 lg:h-full lg:rounded-[1.25rem] lg:ring-1 lg:ring-inset lg:ring-border">
      <div ref={host} className="group absolute inset-0">
        {/* The library puts its own classes on the element it is given, so ours change on the one around it. */}
        <div className={cn(LAYER, CONTROLS, 'transition-opacity duration-300 motion-reduce:transition-none group-data-[over-dot]:[&_canvas]:cursor-pointer group-data-[drawn]:[&_.maplibregl-ctrl-group]:hidden', state !== 'ready' && 'opacity-0')}>
          <div ref={container} className="size-full" />
        </div>
        <canvas ref={canvas} role="img" aria-label="خريطة ما أعلنته الجهات الرسمية" className={cn(LAYER, 'pointer-events-none')} />
      </div>
      {back && (
        <button type="button" data-over-map onClick={back.press} className={cn(OVER_MAP, 'absolute start-4 top-4 inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold transition-colors duration-300 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2')}>
          <ArrowRight aria-hidden="true" className="size-5" />
          {back.label}
        </button>
      )}
      {state === 'failed' && (
        <div role="alert" className="absolute inset-0 grid place-content-center gap-3 bg-muted p-6 pb-28 text-center text-base font-semibold">
          تعذّر تحميل الخريطة
          <Button onClick={() => setTries((count) => count + 1)}>أعد المحاولة</Button>
        </div>
      )}
      {children}
    </div>
  );
}
