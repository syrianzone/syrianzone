import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { ColorScheme } from '@/Lib/theme';
import { BASEMAP_STYLES } from '@/Components/map/resolveStyle';
import { ensureRtlTextPlugin } from '@/Components/map/rtlText';
import { AROUND_KM, nearestTown, pointsAround, type MapTown } from '@/Domain/newsMap/places';
import { showsWorld, spotsOf } from '@/Domain/newsMap/select';
import type { LngLat, Side, Story } from '@/Domain/newsMap/types';
import { countOf, isCountable, wayText } from '@/Domain/newsMap/words';
import { formatNumber } from '@/Lib/number';
import { paintCity } from './city';
import { Core, type Box, type Scene, type Shapes } from './core';
import { PROVINCES } from '../_lib/nearMe';
import { isCrowded, paintCountry, placeDots, placeGovernorateNames, setDots, tellingOf } from './country';
import { paintDetour, sideAt, wayNow, waysFrom } from './detour';
import { groundNames, paintGround, paintSyria } from './ground';
import { LOOKS } from './look';
import { placeDotNames, sceneNames } from './names';
import { isAirport, prepareGround, type Ground } from './prepare';
import { BUILDINGS, FLOWS, paintGovernorates, paintStory, shapeBounds } from './storyScene';
import { afarCamera, isSeenFromAfar, paintFlights, paintFromAfar, worldFrame } from './world';

/**
 * The stage of the news map: MapLibre for the ground, a canvas over it for the
 * news. React tells it what to show (`Scene`); it tells React what was pressed.
 */

const SYRIA: [LngLat, LngLat] = [[35.55, 32.25], [42.4, 37.35]];
/** The spellings of the outline file. */
const PROVINCE_IDS: Record<string, string> = {
  Homs: 'homs', 'Rif Dimashq': 'rural-damascus', 'As Suwayda': 'sweida', Quneitra: 'quneitra', 'Dar`a': 'daraa', Aleppo: 'aleppo', Hamah: 'hama', Idlib: 'idlib',
  Damascus: 'damascus', Tartus: 'tartus', Lattakia: 'latakia', 'Al Ḥasakah': 'hasakah', 'Dayr Az Zawr': 'deir-ez-zor', 'Ar Raqqah': 'raqqa',
};
/** A minute after a story opened its drawing stands still, so that a page left open rests. */
const REST_SECONDS = 60;
/** Below this width there is no map to draw on, as in a tab that is opened behind another. */
const ROOM = 200;
const SOFT = 'cubic-bezier(.22,.8,.24,1)';

export interface StageEvents {
  onStory: (story: Story) => void;
  onTown: (town: MapTown) => void;
  /** The line under an open story: what one light stands for, or a way around. */
  onKey: (text: string) => void;
  onReady: () => void;
  onFailed: () => void;
}

export interface StageOptions extends StageEvents {
  /** Fills its parent; what stands over the map is a sibling marked `data-over-map`. */
  host: HTMLElement;
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  scheme: ColorScheme;
  still: boolean;
  scene: Scene;
}

export interface Stage {
  show: (scene: Scene, move?: Move) => void;
  setTowns: (towns: readonly MapTown[]) => void;
  setScheme: (scheme: ColorScheme) => void;
  /** Draws the stage at another size, off the page, for the picture to share. */
  picture: (width: number, height: number) => Promise<HTMLCanvasElement>;
  destroy: () => void;
}

/** How the camera goes with a new scene: it stays for a change of filter, and travels for a change of place. */
export type Move = 'stay' | 'travel' | 'jump';

type Prepared = { kind: 'city' } | { kind: 'afar' } | { kind: 'governorates' } | { kind: 'detour' } | { kind: 'ground'; ground: Ground };

export function createStage(options: StageOptions): Stage {
  const { host, container, canvas, still } = options;
  ensureRtlTextPlugin();
  const map = new maplibregl.Map({
    container,
    // One file for both schemes: `ground.ts` puts the scheme's colours on its layers, so a change of theme reloads nothing.
    style: BASEMAP_STYLES.dark,
    bounds: SYRIA,
    fitBoundsOptions: { padding: 20 },
    attributionControl: false,
    fadeDuration: 0,
    maxPitch: 60,
    maxZoom: 17.5,
    dragRotate: false,
    cooperativeGestures: true,
    locale: {
      'NavigationControl.ZoomIn': 'قرّب',
      'NavigationControl.ZoomOut': 'بعّد',
      'CooperativeGesturesHandler.WindowsHelpText': 'اضغط Ctrl مع عجلة الفأرة للتقريب',
      'CooperativeGesturesHandler.MacHelpText': 'اضغط ⌘ مع عجلة الفأرة للتقريب',
      'CooperativeGesturesHandler.MobileHelpText': 'حرّك الخريطة بإصبعين',
    },
  });
  map.addControl(new maplibregl.AttributionControl({ compact: false }), 'top-left');
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');

  let frame = 0;
  const ask = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const core = new Core(host, canvas, map, LOOKS[options.scheme], still, ask);
  core.scene = options.scene;
  const names = sceneNames(core);
  const ground = groundNames(core);

  let provinces: GeoJSON.FeatureCollection | null = null;
  let ready = false;
  let destroyed = false;
  let prepared: Prepared | null = null;
  let side: Side | null = null;
  let keyText = '';
  /** When the open story began to draw itself. */
  let startedAt = Infinity;
  /** Every opening has its number: a later one ends it. */
  let turn = 0;

  const say = (text: string) => {
    if (text === keyText) return;
    keyText = text;
    options.onKey(text);
  };

  /* ---------- drawing ---------- */

  const resizeCanvas = () => {
    const ratio = core.picturing ? 2 : Math.min(3, devicePixelRatio || 1);
    const [w, h] = [Math.round(core.width * ratio), Math.round(core.height * ratio)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    core.g.setTransform(ratio, 0, 0, ratio, 0, 0);
    core.g.clearRect(0, 0, core.width, core.height);
  };

  const paintScene = (story: Story, t: number, rest: boolean) => {
    if (!prepared) return;
    if (prepared.kind === 'city') paintCity(core, story);
    else if (prepared.kind === 'governorates') paintGovernorates(core, story, t);
    else if (prepared.kind === 'afar') paintFromAfar(core, story, t, rest);
    else if (prepared.kind === 'detour') {
      paintDetour(core, story.detour!, side, t, rest);
      say(wayText(wayNow(story.detour!, side, t, rest)));
    } else paintStory(core, story, prepared.ground, t, rest);
  };

  /** What the news itself has drawn here; the ground's names keep off it. */
  const drawnBoxes = (): Box[] => {
    const taken = [...core.overlays(), ...names.list().map((name) => name.box)];
    const { open } = core.scene;
    if (!open) {
      return [...taken, ...core.labels, ...core.dotLabels.map((label) => label.box), ...core.dots.map((dot) => ({ x: dot.x, y: dot.y, w: dot.r + 3, h: dot.r + 3 }))];
    }
    if (prepared?.kind === 'detour') {
      for (const at of [open.detour!.at, ...open.detour!.sides.map((entry) => entry.at)]) taken.push({ x: core.at(at).x, y: core.at(at).y, w: 18, h: 18 });
    } else if (prepared?.kind === 'ground') {
      const { x, y } = core.at(prepared.ground.center);
      const tall = BUILDINGS.has(open.thing) || (!FLOWS.has(open.thing) && open.thing !== 'road' && open.thing !== 'farm');
      taken.push(tall ? { x, y: y - 32, w: 62, h: 74 } : { x, y, w: 24, h: 24 });
    }
    return taken;
  };

  const paint = (t: number) => {
    resizeCanvas();
    const { open } = core.scene;
    if (!open) {
      paintCountry(core, (telling) => paintFlights(core, telling.mark));
      ground.paint(drawnBoxes(), new Set(core.dotLabels.map((label) => label.name)), 1);
      return;
    }
    if (!prepared) return;
    const rest = still || core.picturing;
    paintScene(open, t, rest);
    const shown = rest ? 1 : Math.max(0, Math.min(1, t / 0.7));
    if (prepared.kind === 'ground' || prepared.kind === 'detour') ground.paint(drawnBoxes(), new Set(names.list().map((name) => name.name)), shown);
    names.paint(shown);
  };

  function tick(now: number) {
    frame = 0;
    if (destroyed || !ready || core.picturing) return;
    const t = (now - startedAt) / 1000;
    paint(t);
    const drawing = core.scene.open && core.scene.open.reach !== 'country' && !still && t < REST_SECONDS;
    if (drawing) ask();
  }

  /** Lays the dots and names of the country out again. */
  const settle = () => {
    placeDots(core);
    placeGovernorateNames(core);
    placeDotNames(core);
  };

  /** Hundreds of lights are not laid out again while the map stands still. */
  let stoodAt = '';
  const settleIfMoved = () => {
    const { lng, lat } = map.getCenter();
    const here = [lng, lat, map.getZoom(), core.width, core.height, core.dots.length].join();
    if (here === stoodAt && isCrowded(core)) return;
    stoodAt = here;
    settle();
  };

  /* ---------- the camera ---------- */

  const settled = () => new Promise<void>((resolve) => {
    map.once('idle', () => resolve());
    map.triggerRepaint();
  });

  const homeCamera = (): { bounds: maplibregl.LngLatBoundsLike; options: maplibregl.FitBoundsOptions } => {
    const { view } = core.scene;
    const { small, width } = core;
    const flat = { pitch: 0, bearing: 0 };
    if (view.where.kind === 'town') {
      const bounds = new maplibregl.LngLatBounds();
      for (const point of pointsAround(view.where.at, AROUND_KM * (core.picturing ? 1.08 : 1.25))) bounds.extend(point);
      const padding = core.picturing ? { top: 24, bottom: 24, left: 8, right: 8 } : small ? { top: 64, bottom: 100, left: 8, right: 8 } : { top: 20, bottom: 96, left: 20, right: 20 };
      return { bounds, options: { padding, ...flat } };
    }
    if (view.where.kind === 'governorate') {
      const padding = core.padding(small ? { top: 64, bottom: 110, left: 30, right: 30 } : { top: 70, bottom: 120, left: 50, right: 50 });
      return { bounds: shapeBounds(core, view.where.id), options: { padding, ...flat } };
    }
    if (showsWorld(view)) return worldFrame(core);
    const padding = core.padding(small ? { top: 56, bottom: 104, left: core.picturing ? 104 : width < 380 ? 86 : 80, right: 4 } : { top: 26, bottom: 104, left: 30, right: 30 });
    return { bounds: SYRIA, options: { padding, ...flat } };
  };

  const goHome = (move: Move) => {
    turn++;
    prepared = null;
    host.removeAttribute('data-drawn');
    names.clear();
    say('');
    if (move === 'stay') return;
    const { bounds, options: fit } = homeCamera();
    map.fitBounds(bounds, { ...fit, duration: still || move === 'jump' ? 0 : 1600 });
  };

  const boundsOf = (points: readonly LngLat[]) => {
    const bounds = new maplibregl.LngLatBounds();
    for (const point of points) bounds.extend(point);
    return bounds;
  };

  /** Where the camera stands for a story: close to a school, further off for a river, over a whole road. */
  const storyCamera = (story: Story, afar: boolean): maplibregl.CameraOptions => {
    const { small } = core;
    const over = (bounds: maplibregl.LngLatBounds, padding: number | maplibregl.PaddingOptions) => ({ ...map.cameraForBounds(bounds, { padding }), pitch: 0 });
    if (afar) return afarCamera(core, story);
    if (story.reach === 'governorate') {
      const bounds = new maplibregl.LngLatBounds();
      for (const { governorate } of story.places) if (governorate) bounds.extend(shapeBounds(core, governorate));
      return over(bounds, core.picturing ? 40 : 70);
    }
    if (story.detour) return over(boundsOf(story.detour.ways.flatMap((way) => way.now)), core.padding(small ? { top: 76, bottom: 104, left: 26, right: 26 } : { top: 80, bottom: 120, left: 70, right: 70 }));
    if (story.road) return over(boundsOf(story.road.line), core.padding(small ? { top: 96, bottom: 110, left: 50, right: 50 } : { top: 110, bottom: 130, left: 110, right: 110 }));
    const count = story.number?.value ?? 0;
    const zoom = isAirport(story) ? 13.6
      : story.thing === 'river' ? 12.6
        : story.thing === 'farm' || story.thing === 'port' ? 14
          : story.number?.unit === 'people' && count > 8000 ? 14.2
            : story.number?.unit === 'lamp' || BUILDINGS.has(story.thing) ? 15.1 : 14.7;
    return { center: placeOf(story), zoom: zoom - (small ? 0.45 : 0), pitch: 48, bearing: -14 };
  };

  /** What was lit decides the second, exact frame. */
  const closerCamera = (lit: Ground): maplibregl.CameraOptions | null => {
    if (lit.runways.length > 0 || lit.water.length > 0) return null;
    const points = [...lit.lit, ...lit.lamps, ...lit.trees].map((mark) => mark.center);
    if (lit.fields.length > 0) points.push(lit.center, ...lit.fields.slice(0, 5).flatMap((field) => [...field.furrows[0], ...field.furrows[field.furrows.length - 1]]));
    if (points.length <= 8) return null;
    const padding = core.padding(core.small ? { top: 68, bottom: 104, left: 22, right: 22 } : { top: 76, bottom: 112, left: 60, right: 60 });
    const camera = map.cameraForBounds(boundsOf(points), { padding, bearing: -14 });
    if (!camera) return null;
    return { center: camera.center, zoom: Math.min(16.2, Math.max(core.picturing ? 11.6 : 12.8, (camera.zoom ?? 14) + (core.picturing ? -0.1 : 0.12))), pitch: 48, bearing: -14 };
  };

  const move = async (camera: maplibregl.CameraOptions, fast: boolean, duration: number, fly: boolean) => {
    if (fast || still) map.jumpTo(camera);
    else if (fly) map.flyTo({ ...camera, duration, curve: 1.5 });
    else map.easeTo({ ...camera, duration });
    await settled();
  };

  async function openStory(story: Story, fast: boolean) {
    const mine = ++turn;
    const current = () => !destroyed && mine === turn;
    prepared = null;
    side = null;
    startedAt = Infinity;
    names.clear();
    say('');
    core.hover = null;
    // News for the whole country has no place on the map: a drawn city stands over it.
    const drawn = story.reach === 'country';
    host.toggleAttribute('data-drawn', drawn);
    if (drawn) prepared = { kind: 'city' };
    ask();
    if (drawn) return;
    const afar = isSeenFromAfar(core, story);
    await move(storyCamera(story, afar), fast, 3200, true);
    if (!current()) return;

    if (afar) prepared = { kind: 'afar' };
    else if (story.reach === 'governorate') prepared = { kind: 'governorates' };
    else if (story.detour) prepared = { kind: 'detour' };
    else {
      const lit = prepareGround(map, story, placeOf(story));
      const closer = story.road ? null : closerCamera(lit);
      if (closer) {
        await move(closer, fast, 900, false);
        if (!current()) return;
      }
      prepared = { kind: 'ground', ground: lit };
    }
    placeNames(story);
    ground.read(true);
    if (prepared.kind !== 'detour') say(keyOf(story, prepared, names.list().some((name) => name.name === story.places[0]?.name)));
    startedAt = performance.now();
    ask();
  }

  const placeNames = (story: Story) => names.place(story, prepared?.kind === 'afar', () => {
    resizeCanvas();
    paintScene(story, REST_SECONDS, true);
  });

  /* ---------- the reader's hand ---------- */

  const dotAt = (x: number, y: number) => {
    let best = null;
    let least = 22;
    for (const dot of core.dots) {
      const distance = Math.hypot(dot.x - x, dot.y - y) - dot.r;
      if (distance < least) {
        least = distance;
        best = dot;
      }
    }
    return best;
  };

  map.on('mousemove', (event) => {
    if (core.scene.open) return;
    const dot = dotAt(event.point.x, event.point.y);
    if (dot === core.hover) return;
    core.hover = dot;
    host.toggleAttribute('data-over-dot', dot !== null);
    ask();
  });
  map.on('click', (event) => {
    const { open, view } = core.scene;
    if (open) {
      const pressed = open.detour ? sideAt(core, open.detour, event.point.x, event.point.y) : null;
      if (!pressed) return;
      side = side === pressed ? null : pressed;
      say(wayText(waysFrom(open.detour!, side)[0]));
      startedAt = performance.now();
      ask();
      return;
    }
    const dot = dotAt(event.point.x, event.point.y);
    if (dot) {
      const telling = tellingOf(core);
      options.onStory(dot.stories.find((story) => telling.mark(story)) ?? dot.stories[0]);
      return;
    }
    if (view.where.kind !== 'town') return;
    const near = nearestTown(event.lngLat.toArray(), core.towns);
    if (near && near.km < 40) options.onTown(near.town);
  });
  map.on('render', () => {
    if (core.picturing) return;
    if (!core.scene.open) settleIfMoved();
    ask();
  });
  map.on('moveend', (event) => {
    if (core.scene.open && prepared && event.originalEvent) placeNames(core.scene.open);
  });
  map.on('idle', () => {
    if (core.picturing) return;
    readGround();
    ask();
  });

  const readGround = () => {
    const closeUp = core.scene.open !== null;
    if (!closeUp || prepared?.kind === 'ground' || prepared?.kind === 'detour') ground.read(closeUp);
  };

  /* ---------- size ---------- */

  let lastWidth = core.width;
  let reframe = 0;
  const watcher = new ResizeObserver(() => {
    if (core.picturing || destroyed) return;
    map.resize();
    const { open } = core.scene;
    if (ready && !open) goHome('jump');
    else if (open && lastWidth !== core.width) {
      // An open story is framed again when a phone is turned or a window made narrow.
      clearTimeout(reframe);
      reframe = window.setTimeout(() => {
        if (core.scene.open && core.width >= ROOM) void openStory(core.scene.open, true);
      }, 200);
    }
    lastWidth = core.width;
    ask();
  });
  watcher.observe(host);

  const withRoom = () => (core.width >= ROOM ? Promise.resolve() : new Promise<void>((resolve) => {
    const waiting = new ResizeObserver(() => {
      if (core.width < ROOM) return;
      waiting.disconnect();
      resolve();
    });
    waiting.observe(host);
  }));

  /* ---------- start ---------- */

  const dress = () => {
    paintSyria(map, provinces, core.look);
    paintGround(map, core.look);
  };

  void Promise.all([
    fetch(PROVINCES).then((answer) => {
      if (!answer.ok) throw new Error(`${PROVINCES}: ${answer.status}`);
      return answer.json() as Promise<GeoJSON.FeatureCollection>;
    }),
    new Promise<void>((resolve, reject) => {
      map.once('load', () => resolve());
      map.once('error', (event) => { if (!map.isStyleLoaded()) reject(event.error); });
    }),
    document.fonts.ready,
  ]).then(async ([file]) => {
    if (destroyed) return;
    provinces = file;
    core.shapes = Object.fromEntries(file.features.map((feature) => {
      const { geometry } = feature;
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
      return [PROVINCE_IDS[String(feature.properties?.province_name)], polygons.map((polygon) => polygon[0])];
    })) as Shapes;
    dress();
    await withRoom();
    if (destroyed) return;
    ready = true;
    setDots(core, spotsOf(core.scene.stories, core.scene.view));
    goHome('jump');
    settle();
    if (core.scene.open) void openStory(core.scene.open, true);
    await settled();
    if (destroyed) return;
    ask();
    options.onReady();
  }).catch((error: unknown) => {
    if (destroyed) return;
    console.error('[news map]', error);
    options.onFailed();
  });

  /* ---------- the door ---------- */

  /** The drawing as it stands leaves first and the new one comes after it, so no name is ever seen twice. */
  const dissolve = () => {
    if (still || document.hidden || !canvas.width) return;
    const leaving = copyOf(canvas);
    leaving.className = canvas.className;
    canvas.after(leaving);
    leaving.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).onfinish = () => leaving.remove();
    canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, delay: 120, easing: SOFT, fill: 'backwards' });
  };

  const show = (scene: Scene, movement: Move = 'stay') => {
    const before = core.scene;
    if (ready && (before.view !== scene.view || before.open?.link !== scene.open?.link)) dissolve();
    core.scene = scene;
    if (before.stories !== scene.stories || before.view !== scene.view) {
      setDots(core, spotsOf(scene.stories, scene.view));
      stoodAt = '';
    }
    if (!ready) return;
    if (scene.open && scene.open.link !== before.open?.link) void openStory(scene.open, movement === 'jump');
    else if (!scene.open) {
      if (before.open || movement !== 'stay') goHome(before.open && movement === 'stay' ? 'travel' : movement);
      settle();
      readGround();
    }
    ask();
  };

  /** The map as it stands, to lie in its place while it is drawn at another size elsewhere. */
  const standing = () => new Promise<HTMLCanvasElement>((resolve) => {
    map.once('render', () => {
      const copy = copyOf(map.getCanvas());
      copy.getContext('2d')!.drawImage(canvas, 0, 0, copy.width, copy.height);
      copy.className = canvas.className;
      resolve(copy);
    });
    map.triggerRepaint();
  });

  const picture = async (width: number, height: number): Promise<HTMLCanvasElement> => {
    const { open } = core.scene;
    const drawn = () => new Promise<void>((resolve) => {
      map.once('idle', () => {
        map.once('render', () => resolve());
        map.triggerRepaint();
      });
      map.triggerRepaint();
    });
    const result = document.createElement('canvas');
    result.width = width;
    result.height = height;
    const seen = await standing();
    host.after(seen);
    core.picturing = true;
    Object.assign(host.style, { position: 'fixed', inset: 'auto', left: '-4000px', top: '0', width: `${width / 2}px`, height: `${Math.ceil(height / 2)}px` });
    try {
      map.setPixelRatio(2);
      map.resize();
      if (open) await openStory(open, true);
      else {
        goHome('jump');
        await drawn();
        settle();
      }
      await drawn();
      paint(REST_SECONDS + 39);
      const g = result.getContext('2d')!;
      g.drawImage(map.getCanvas(), 0, 0, width, height);
      g.drawImage(canvas, 0, 0, width, height);
    } finally {
      core.picturing = false;
      host.removeAttribute('style');
      map.setPixelRatio(devicePixelRatio || 1);
      map.resize();
      if (open) {
        await openStory(open, true);
        startedAt = performance.now() - REST_SECONDS * 1000;
      } else {
        goHome('jump');
        await drawn();
        settle();
      }
      ask();
      seen.remove();
    }
    return result;
  };

  return {
    show,
    picture,
    setTowns: (towns) => {
      core.towns = towns;
      if (!ready) return;
      if (core.scene.open && prepared) placeNames(core.scene.open);
      else if (!core.scene.open) settle();
      readGround();
      ask();
    },
    setScheme: (scheme) => {
      if (core.look === LOOKS[scheme]) return;
      core.look = LOOKS[scheme];
      if (provinces) {
        dress();
        readGround();
      }
      ask();
    },
    destroy: () => {
      destroyed = true;
      turn++;
      cancelAnimationFrame(frame);
      clearTimeout(reframe);
      watcher.disconnect();
      map.remove();
    },
  };
}

const placeOf = (story: Story): LngLat => story.places[0].at;

function copyOf(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext('2d')!.drawImage(canvas, 0, 0);
  return copy;
}

/** What stands under the map: the place, and what one light stands for. */
function keyOf(story: Story, prepared: Prepared, named: boolean): string {
  if (prepared.kind === 'afar' || prepared.kind === 'city') return '';
  const several = story.reach === 'governorate' && story.places.length > 1;
  const place = story.road || several || named ? '' : story.places[0].name;
  return [place, numberText(story, prepared)].filter(Boolean).join(': ');
}

function numberText(story: Story, prepared: Prepared): string {
  if (!story.number || !isCountable(story.number.unit)) return '';
  const all = countOf(story.number.value, story.number.unit);
  if (prepared.kind !== 'ground') return prepared.kind === 'governorates' ? all : '';
  const { lit, lamps, walkers, trees, each } = prepared.ground;
  if (each === 0) return '';
  if (each === 1) return all;
  if (lit.length > 0) return `${all}، كل بيت يمثّل ${formatNumber(each)}`;
  if (lamps.length > 0) return `${all}، كل مصباح يمثّل ${formatNumber(each)}`;
  if (walkers.length > 0) return `${all}، كل نقطة تمثّل ${formatNumber(each)}`;
  return trees.length > 0 ? `${all}، كل شجرة تمثّل ${formatNumber(each)}` : '';
}
