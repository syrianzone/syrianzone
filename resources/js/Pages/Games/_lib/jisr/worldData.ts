import { WORLD_GEOJSON_URL } from './graph';

export interface WorldBundle {
  countries: GeoJSON.FeatureCollection;
  microstates: GeoJSON.FeatureCollection;
  disputedFills: GeoJSON.FeatureCollection;
  disputedLines: GeoJSON.FeatureCollection;
  seaBridges: GeoJSON.FeatureCollection;
  bridgeAnchors?: GeoJSON.FeatureCollection;
}

let cachedWorldPromise: Promise<WorldBundle> | null = null;
let cachedWorldBundle: WorldBundle | null = null;

/**
 * Return the already-loaded world GeoJSON synchronously when available
 * (e.g. when opening the share card right after playing a round).
 */
export function getCachedWorldGeoJson(): WorldBundle | null {
  return cachedWorldBundle;
}

/**
 * Fetch and cache the world GeoJSON bundle shared by the interactive map
 * and the share-card cartographic renderer.
 */
export function loadWorldGeoJson(): Promise<WorldBundle> {
  if (!cachedWorldPromise) {
    cachedWorldPromise = fetch(WORLD_GEOJSON_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<WorldBundle>;
      })
      .then((bundle) => {
        cachedWorldBundle = bundle;
        return bundle;
      })
      .catch((error: unknown) => {
        cachedWorldPromise = null;
        throw error;
      });
  }
  return cachedWorldPromise;
}
