import maplibregl from 'maplibre-gl';
import type { LngLat, Mark, Story } from '@/Domain/newsMap/types';
import { abroadPlaces, COUNTRIES, COUNTRY_BY_ID, isWholeCountry } from '@/Domain/newsMap/places';
import { showsWorld } from '@/Domain/newsMap/select';
import { easeOut, overlaps, type Box, type Core } from './core';
import { drawPlane } from './storyScene';

/** News of embassies, papers and flights: the same map opens out to the city it is about. */

const HUBS: { name: string; at: LngLat }[] = [
  { name: 'دمشق', at: [36.2763, 33.51726] },
  { name: 'حلب', at: [37.15225, 36.20611] },
  { name: 'دير الزور', at: [40.14601, 35.33225] },
];

/** The Syrian airports a flight's news names; Damascus when it names none. */
export function hubsOf(story: Story) {
  const named = HUBS.filter((hub) => story.title.includes(hub.name));
  return named.length > 0 ? named : [HUBS[0]];
}

/** Flights, and news that names a country and no city, are shown from afar; news of a consulate goes down into its city. */
export const isSeenFromAfar = (core: Core, story: Story) =>
  (story.reach === 'abroad' && (story.thing === 'gate' || isWholeCountry(story.places[0]))) || (showsWorld(core.scene.view) && story.abroad.length > 0);

const inFrame = ([lng, lat]: LngLat) => lng > -14 && lng < 62 && lat > 12 && lat < 62;

/**
 * Far-off cities do not make everything else small: the frame is Europe and the
 * Arab countries, and what lies beyond stands at its edge.
 */
export function worldFrame(core: Core): { bounds: maplibregl.LngLatBounds; options: maplibregl.FitBoundsOptions } {
  const { where } = core.scene.view;
  const country = where.kind === 'abroad' ? where.country : null;
  const spots = core.dots.map((dot) => dot.at);
  const points = country ? [...spots, COUNTRY_BY_ID[country].at] : [...spots.filter(inFrame), HUBS[0].at];
  if (points.length < 2 && !country) points.push([-4, 51], [55, 22]);
  const bounds = new maplibregl.LngLatBounds();
  for (const point of points) bounds.extend(point);
  const padding = core.padding(core.small ? { top: 70, bottom: 128, left: 44, right: 44 } : { top: 60, bottom: 130, left: 110, right: 110 });
  return { bounds, options: { padding, maxZoom: country ? 4.6 : 5.2, pitch: 0, bearing: 0 } };
}

/** The camera for a flight, or for a country the source named without a city. */
export function afarCamera(core: Core, story: Story): maplibregl.CameraOptions {
  const spots = abroadPlaces(story).map((place) => place.at);
  if (story.thing !== 'gate') return { center: spots[0], zoom: core.small ? 3.7 : 4.4, pitch: 0, bearing: 0 };
  const bounds = new maplibregl.LngLatBounds();
  for (const point of [...spots, ...hubsOf(story).map((hub) => hub.at)]) bounds.extend(point);
  const padding = core.padding(core.small ? { top: 110, bottom: 130, left: 54, right: 54 } : { top: 110, bottom: 140, left: 130, right: 130 });
  return { ...core.map.cameraForBounds(bounds, { padding, maxZoom: 7 }), pitch: 0, bearing: 0 };
}

const PARTS = 60;

/** A bow from one place to another. It says that the two are joined, not the way the aircraft takes. */
function bow(core: Core, from: LngLat, to: LngLat): [number, number][] {
  const [p, q] = [core.at(from), core.at(to)];
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  const side = dx < 0 ? 1 : -1;
  const [cx, cy] = [(p.x + q.x) / 2 - dy * 0.18 * side, (p.y + q.y) / 2 + dx * 0.18 * side];
  return Array.from({ length: PARTS + 1 }, (_, i) => {
    const t = i / PARTS;
    const u = 1 - t;
    return [u * u * p.x + 2 * u * t * cx + t * t * q.x, u * u * p.y + 2 * u * t * cy + t * t * q.y];
  });
}

function traceBow(core: Core, line: [number, number][], length = line.length) {
  core.g.beginPath();
  line.slice(0, Math.max(2, length)).forEach((point, i) => (i ? core.g.lineTo(...point) : core.g.moveTo(...point)));
}

/** On the map of the world every flight is a thin bow behind the dots. */
export function paintFlights(core: Core, markNow: (story: Story) => Mark | null) {
  if (!showsWorld(core.scene.view)) return;
  const { g } = core;
  g.save();
  g.lineCap = 'round';
  for (const dot of core.dots) {
    const flight = dot.stories.find((story) => story.thing === 'gate' && markNow(story) !== null);
    if (!flight) continue;
    const mark = markNow(flight)!;
    const strong = dot === core.hover;
    for (const hub of hubsOf(flight)) {
      traceBow(core, bow(core, hub.at, dot.at));
      g.setLineDash(mark === 'open' ? [] : [2, 6]);
      g.strokeStyle = `rgba(${core.tone(mark)},${strong ? 0.95 : 0.42})`;
      g.lineWidth = strong ? 2.4 : 1.5;
      g.stroke();
    }
  }
  g.restore();
}

/** Quiet names of countries, so the reader knows where the map is. */
export function placeCountryNames(core: Core, taken: Box[], size: number) {
  const names: [string, LngLat][] = [['سوريا', [38.6, 35.1]], ...COUNTRIES.map((country): [string, LngLat] => [country.name, country.at])];
  for (const [name, at] of names) {
    const { x, y } = core.at(at);
    const box: Box = { x, y, w: core.halfWidth(name, size, 500), h: size * 0.62 };
    if (box.x - box.w < 6 || box.x + box.w > core.width - 6 || box.y - box.h < 6 || box.y > core.height - 112) continue;
    if (taken.some((other) => overlaps(other, box, 3)) || core.dots.some((dot) => dot.name === name || overlaps(box, { x: dot.x, y: dot.y, w: dot.r, h: dot.r }, 3))) continue;
    taken.push(box);
    core.dotLabels.push({ name, text: name, box, size, land: true });
  }
}

/**
 * The bow grows from Syria to the city, and the city lights up when it arrives.
 * A flight that has begun flies; one that is only announced waits at its start.
 */
export function paintFromAfar(core: Core, story: Story, t: number, still: boolean) {
  const { g, look, small } = core;
  const grown = still ? 1 : easeOut(t / 1.9);
  const tone = core.tone(story.mark);
  const size = small ? 15 : 20;
  const flies = story.mark === 'open' || story.mark === 'started';
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (story.thing === 'gate') {
    for (const hub of hubsOf(story)) {
      for (const [index, place] of abroadPlaces(story).entries()) {
        const line = bow(core, hub.at, place.at);
        const drawn = Math.ceil(grown * line.length);
        traceBow(core, line, drawn);
        if (flies) {
          g.strokeStyle = `rgba(${tone},.2)`;
          g.lineWidth = 10;
          g.stroke();
        }
        g.setLineDash(flies ? [] : [3, 9]);
        g.strokeStyle = `rgb(${tone})`;
        g.lineWidth = 3;
        g.stroke();
        g.setLineDash([]);
        if (story.mark === 'stopped') continue;
        const along = !flies ? 0.1 : still ? 0.55 : t < 2 ? grown * 0.999 : ((t - 2) * 0.09 + index * 0.17) % 1;
        const at = Math.min(PARTS - 2, Math.floor(along * (PARTS - 1)));
        if (at >= drawn) continue;
        const [x, y] = line[at];
        const [nextX, nextY] = line[at + 1];
        g.save();
        g.translate(x, y);
        g.rotate(Math.atan2(nextY - y, nextX - x));
        if (!small) g.scale(1.25, 1.25);
        g.globalAlpha = Math.min(1, along * 14, (1 - along) * 14);
        drawPlane(g, look.plane);
        g.restore();
      }
      const { x, y } = core.at(hub.at);
      core.glow(x, y, 26, look.gold, 0.7);
      g.fillStyle = `rgb(${look.gold})`;
      g.beginPath();
      g.arc(x, y, 5, 0, 7);
      g.fill();
    }
  }
  const lit = still ? 1 : easeOut((t - (story.thing === 'gate' ? 1.3 : 0)) / 0.7);
  if (lit > 0) {
    for (const place of abroadPlaces(story)) {
      const { x, y } = core.at(place.at);
      core.glow(x, y, size * 3.4 * lit, tone, 0.5);
      core.sign(x, y, size * lit, story.thing, story.mark);
    }
  }
  g.restore();
}
