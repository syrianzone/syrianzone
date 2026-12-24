import type { Town } from '@/Domain/atlas/towns';
import { FINE, loadNight, loadYears, planeBrightness, TOWN_NIGHTS, WIDE, yearBrightness, type Years } from './townLights';
import type { TownMap } from './townMap';

const NEWEST = TOWN_NIGHTS.length - 1;

/** Puts a night's sharp reading in place of the wide one. Without it the map is only softer. */
export async function sharpen(scene: TownMap, index: number, live: () => boolean): Promise<void> {
  try {
    const plane = await loadNight(TOWN_NIGHTS[index]);
    if (live()) scene.light.setNight(index, planeBrightness(plane), FINE);
  } catch (error) {
    console.error('[town-map] A sharp night could not be loaded.', error);
  }
}

/**
 * Draws the map of the towns under every year's light. Null when the page has
 * moved on by then; `onLost` when a phone has dropped the graphics of a page in
 * the background, since MapLibre brings back its own layers and not the light.
 */
export async function openTownMap(container: HTMLElement, towns: Town[], { live, onYears, onLost }: {
  live: () => boolean;
  onYears?: (years: Years) => void;
  onLost: () => void;
}): Promise<TownMap | null> {
  // Asked for early, so that it is usually here before the map is.
  loadNight(TOWN_NIGHTS[NEWEST]).catch(() => undefined);
  const nights = loadYears().then((years) => {
    if (live()) onYears?.(years);
    return years;
  });
  const [{ createTownMap }, years] = await Promise.all([import('./townMap'), nights]);
  if (!live()) return null;
  const scene = await createTownMap(container, towns);
  if (!live()) {
    scene.map.remove();
    return null;
  }
  scene.map.once('webglcontextrestored', onLost);
  for (const i of TOWN_NIGHTS.keys()) scene.light.setNight(i, yearBrightness(years, i), WIDE);
  void sharpen(scene, NEWEST, live);
  return scene;
}
