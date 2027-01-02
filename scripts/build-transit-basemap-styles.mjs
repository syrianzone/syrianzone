// Writes the two transit basemap styles from the Protomaps layer set, in the
// site's own ground colours: public/styles/styles/transit-{light,dark}.json.
// Run: node scripts/build-transit-basemap-styles.mjs   (output is committed)
//
// `pmtiles://transit` names an archive, not an address: Transit's basemap.ts
// decides whether it is read from R2 or from a city saved on the device.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layers, namedFlavor } from '@protomaps/basemaps';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGULAR = 'IBM Plex Sans Arabic Regular';
const BOLD = 'IBM Plex Sans Arabic Bold';

// The current CARTO styles are the reference for the ground, so moving to our
// own tiles does not change how the page looks.
const current = (file, id) => {
  const style = JSON.parse(readFileSync(join(root, 'public/styles/styles', file), 'utf8'));
  return style.layers.find((layer) => layer.id === id)?.paint ?? {};
};
const flat = (value) => (typeof value === 'string' ? value : value?.stops?.at(-1)?.[1]);

const SCHEMES = {
  light: { flavor: 'white', file: 'light-vector.json', roads: { highway: '#d9dcdf', major: '#e2e4e6', highway_casing_late: '#d9dcdf', bridges_highway: '#d9dcdf', bridges_major: '#e2e4e6' } },
  dark: { flavor: 'black', file: 'dark-matter-vector.json', roads: { highway: '#3d3d40', major: '#303033', highway_casing_late: '#3d3d40', bridges_highway: '#3d3d40', bridges_major: '#303033' } },
};

// Transit lines carry the colour on this map; these would compete with them.
const DROPPED = new Set(['address_label', 'roads_shields', 'pois', 'roads_oneway']);

// Every label in Arabic, falling back to the local name. The country rule is the
// one the site's other basemaps carry (see place_country_* in light-vector.json).
// Hebrew names have no glyphs in the map font, so those places fall back to Latin.
const LOCAL = ['case', ['==', ['get', 'script'], 'Hebrew'], ['coalesce', ['get', 'name:en'], ''], ['get', 'name']];
const NAME = ['coalesce', ['get', 'name:ar'], LOCAL];
const COUNTRY = ['case', ['in', ['get', 'wikidata'], ['literal', ['Q801', 'Q219060', 'Q23792']]], 'فلسطين', NAME];

const relabel = (layer) => {
  if (layer.type !== 'symbol') return layer;
  // No sprite is shipped: the only icon left was the town dot.
  const { 'icon-image': _image, 'icon-size': _size, 'icon-padding': _padding, ...layout } = layer.layout;
  return { ...layer, layout: { ...layout, 'text-field': layer.id === 'places_country' ? COUNTRY : NAME } };
};

for (const [scheme, { flavor, file, roads }] of Object.entries(SCHEMES)) {
  const colours = { ...namedFlavor(flavor), regular: REGULAR, bold: BOLD, italic: REGULAR };
  const background = flat(current(file, 'background')['background-color']);
  const water = flat(current(file, 'water')['fill-color']);
  if (background) Object.assign(colours, { background, earth: background });
  if (water) colours.water = water;
  // Main roads one step stronger than the flavour has them: they are what a
  // rider orients by when the whole city is in view.
  Object.assign(colours, roads);

  // Our own border file, as on every other map of the site.
  const border = JSON.parse(readFileSync(join(root, 'public/styles/styles', file), 'utf8')).layers.find((l) => l.id === 'syria_border');
  const ground = layers('protomaps', colours, { lang: 'ar' }).filter((layer) => !DROPPED.has(layer.id)).map(relabel);
  const firstLabel = ground.findIndex((layer) => layer.type === 'symbol');

  const style = {
    version: 8,
    name: `Syrian Zone transit ${scheme}`,
    glyphs: '/fonts/map/{fontstack}/{range}.pbf',
    sources: {
      protomaps: {
        type: 'vector',
        url: 'pmtiles://transit',
        attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
      },
      syria: { type: 'geojson', data: '/assets/population/syria_border.geojson' },
    },
    layers: [...ground.slice(0, firstLabel), border, ...ground.slice(firstLabel)],
  };

  const out = join(root, `public/styles/styles/transit-${scheme}.json`);
  writeFileSync(out, `${JSON.stringify(style)}\n`);
  const fonts = new Set(JSON.stringify(style).match(/"(?:IBM Plex|Noto)[^"]*"/g));
  console.log(out, style.layers.length, 'layers', [...fonts].join(' '));
}
