import type maplibregl from 'maplibre-gl';

/**
 * The id of the first layer in the basemap's top symbol/label stack (place
 * names, street names, POIs). Transit geometry is inserted beneath it so labels
 * stay readable on top while routes and stops stay above all roads, bridges,
 * and buildings — even when a style places an early water label (such as
 * `waterway_label` in Positron light) below the road layers.
 *
 * Undefined when the style has no symbol layer yet.
 */
export function firstSymbolLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!Array.isArray(layers) || layers.length === 0) return undefined;

  let candidate: string | undefined;
  for (let i = layers.length - 1; i >= 0; i--) {
    if (layers[i].type === 'symbol') {
      candidate = layers[i].id;
    } else if (candidate !== undefined) {
      break;
    }
  }
  return candidate;
}
