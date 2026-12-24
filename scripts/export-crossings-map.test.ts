import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { CROSSINGS_MAP as geometry, projectPoint } from '@/Pages/Crossings/_lib/map';
import type { Crossing } from '@/Domain/crossings/crossings';
// @ts-expect-error plain ES module, shared with `node scripts/export-crossings-map.mjs`
import { buildCrossingsMap, GOVERNORATE_LABEL } from './export-crossings-map.mjs';
// @ts-expect-error plain ES module, shared with the map scripts
import { distanceToRings, insidePolygon, insideRing } from './lib/geo.mjs';
// @ts-expect-error plain ES module, the share cards' renderer (it measures text in the site font)
import { init as initFonts, inkWidth } from './og/lib/engine.mjs';

/**
 * The illustration is generated geometry, so the drawing the page ships is what
 * these tests hold: the committed file is fresh, every crossing sits on the
 * drawn border, the sea is where the sea is, and no two markers collide.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'resources', 'data', 'crossings-map.json');
const readJson = (...path: string[]) => JSON.parse(readFileSync(join(ROOT, ...path), 'utf8'));
const crossings: (Crossing & { lat: number; lon: number })[] = readJson('resources', 'data', 'crossings.json').crossings;

type Point = [number, number];

/** Half the box a country name occupies at the drawing's 12px label size. */
const LABEL_HALF = { width: 34, height: 8 };
/** A marker's pointer target radius (`r={12}` in `CrossingsIllustration`). */
const MARKER_REACH = 12;

/** A path string back into rings, so the tests measure the drawing itself. */
function ringsOf(path: string): Point[][] {
    return path
        .split('M')
        .filter(Boolean)
        .map((sub) =>
            sub
                .replace(/Z$/, '')
                .split('L')
                .map((pair) => pair.trim().split(' ').map(Number) as Point)
        );
}

function project(lat: number, lon: number): Point {
    const { x, y } = projectPoint(lat, lon);

    return [x, y];
}

const outlineRings = ringsOf(geometry.outline);
const seaRings = ringsOf(geometry.sea);
const mainland = outlineRings.reduce((a, b) => (a.length >= b.length ? a : b));

describe('the crossings illustration geometry', () => {
    it('is committed fresh', async () => {
        // Regenerate with `node scripts/export-crossings-map.mjs`.
        expect(readFileSync(OUT, 'utf8')).toBe(`${JSON.stringify(await buildCrossingsMap())}\n`);
    }, 30_000);

    it('has a frame that contains Syria with a margin', () => {
        const xs = mainland.map(([x]) => x);
        const ys = mainland.map(([, y]) => y);

        expect(Math.min(...xs)).toBeGreaterThan(geometry.width * 0.15);
        expect(Math.max(...xs)).toBeLessThan(geometry.width * 0.95);
        expect(Math.min(...ys)).toBeGreaterThan(geometry.height * 0.08);
        expect(Math.max(...ys)).toBeLessThan(geometry.height * 0.92);
    });

    it('draws every crossing on the border', () => {
        // 6px at 1000px wide is ~2km: a pin that drifts off the drawn line would
        // read as a gate in the wrong place.
        for (const crossing of crossings) {
            const distance = distanceToRings(project(crossing.lat, crossing.lon), outlineRings);
            expect(distance, `${crossing.slug} is ${distance.toFixed(2)}px off the outline`).toBeLessThan(6);
        }
    });

    it('keeps the sea beside the land, never over it', () => {
        // A grid across the mainland: sampled a few pixels inside the drawn
        // outline so the coastline itself is not counted, then every point must
        // fall outside the water. This is what catches a sea polygon that has
        // drifted over land when the boundary file or the frame changes.
        const xs = mainland.map(([x]) => x);
        const ys = mainland.map(([, y]) => y);
        const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        let sampled = 0;

        for (let i = 1; i < 40; i++) {
            for (let j = 1; j < 40; j++) {
                const point: Point = [west + ((east - west) * i) / 40, north + ((south - north) * j) / 40];
                if (!insideRing(point, mainland)) continue;
                if (distanceToRings(point, outlineRings) < 4) continue;
                sampled++;
                expect(seaRings.some((ring) => insideRing(point, ring)), `${point} is land under water`).toBe(false);
            }
        }

        expect(sampled).toBeGreaterThan(200);
    });

    it('puts the ports on the shore and keeps the land crossings out of the water', () => {
        for (const crossing of crossings.filter((c) => c.category === 'port')) {
            const distance = distanceToRings(project(crossing.lat, crossing.lon), seaRings);
            expect(distance, `${crossing.slug} is not on the shore`).toBeLessThan(3);
        }

        for (const crossing of crossings.filter((c) => c.category !== 'port')) {
            const point = project(crossing.lat, crossing.lon);
            // Arida is the coastal crossing, so its mark straddles the shoreline:
            // inside the water is fine as long as it is on the edge of it.
            if (insideRing(point, seaRings[0])) {
                expect(distanceToRings(point, seaRings), `${crossing.slug} is drawn out at sea`).toBeLessThan(2.5);
            }
        }
    });

    it('places each country name on neighbouring land, on its own side of Syria', () => {
        const xs = mainland.map(([x]) => x);
        const ys = mainland.map(([, y]) => y);
        const centre: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];

        for (const label of geometry.labels) {
            // The pane crops to `safe` at both ends of the aspect range, so a
            // name outside it can be cut in half on a wide screen.
            expect(label.x - LABEL_HALF.width, `${label.text} leaves the safe box`).toBeGreaterThan(geometry.safe.left);
            expect(label.x + LABEL_HALF.width, `${label.text} leaves the safe box`).toBeLessThan(geometry.safe.right);
            expect(label.y - LABEL_HALF.height, `${label.text} leaves the safe box`).toBeGreaterThan(geometry.safe.top);
            expect(label.y + LABEL_HALF.height, `${label.text} leaves the safe box`).toBeLessThan(geometry.safe.bottom);

            // There is no data for the neighbours' own borders, so "in the land
            // it names" is held as: on the side of Syria that border faces.
            const side = { north: label.y < centre[1], south: label.y > centre[1], east: label.x > centre[0], west: label.x < centre[0] };
            if (label.key in side) {
                expect(side[label.key as keyof typeof side], `${label.text} is not ${label.key} of Syria`).toBe(true);
            }

            const inSyria = outlineRings.some((ring) => insideRing([label.x, label.y], ring));
            expect(inSyria, `${label.text} is drawn inside Syria`).toBe(false);

            const inSea = seaRings.some((ring) => insideRing([label.x, label.y], ring));
            expect(inSea, `${label.text} is drawn in the ${label.key === 'sea' ? 'land' : 'sea'}`).toBe(
                label.key === 'sea'
            );
        }
    });

    it('keeps every marker inside the area the pane is guaranteed to show', () => {
        for (const crossing of crossings) {
            const [x, y] = project(crossing.lat, crossing.lon);
            expect(x - MARKER_REACH, `${crossing.slug} is outside the safe box`).toBeGreaterThan(geometry.safe.left);
            expect(x + MARKER_REACH, `${crossing.slug} is outside the safe box`).toBeLessThan(geometry.safe.right);
            expect(y - MARKER_REACH, `${crossing.slug} is outside the safe box`).toBeGreaterThan(geometry.safe.top);
            expect(y + MARKER_REACH, `${crossing.slug} is outside the safe box`).toBeLessThan(geometry.safe.bottom);
        }
    });

    it('keeps every pair of markers apart', () => {
        // Arida and Dabbousieh are 13 km apart on the Lebanese border, i.e. the
        // tightest pair: 12.9 drawing units, which still clears two marks and
        // their rings. Anything closer would read as one crossing.
        const points = crossings.map((c) => ({ slug: c.slug, point: project(c.lat, c.lon) }));

        for (let i = 0; i < points.length; i++) {
            for (let j = i + 1; j < points.length; j++) {
                const distance = Math.hypot(points[i].point[0] - points[j].point[0], points[i].point[1] - points[j].point[1]);
                expect(distance, `${points[i].slug} and ${points[j].slug} overlap`).toBeGreaterThan(10);
            }
        }
    });

    it('does not overlap the country names', () => {
        const boxes = geometry.labels.map((label) => ({
            label,
            left: label.x - label.text.length * 4,
            right: label.x + label.text.length * 4,
            top: label.y - LABEL_HALF.height,
            bottom: label.y + LABEL_HALF.height,
        }));

        for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i];
                const b = boxes[j];
                const apart = a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
                expect(apart, `${a.label.text} and ${b.label.text} overlap`).toBe(true);
            }
        }
    });

    describe('governorate names', () => {
        type Box = { left: number; right: number; top: number; bottom: number };
        const governorates = readJson('resources', 'data', 'governorates.json') as { id: string; pcode: string; name_ar: string }[];
        const shapes = readJson('public', 'assets', 'population', 'syr_admin1_opt.geojson') as {
            features: { properties: { ADM1_PCODE: string }; geometry: { type: string; coordinates: unknown } }[];
        };
        const { labels, size } = geometry.governorates;
        let boxes: { id: string; box: Box }[] = [];

        /** A governorate's polygons, projected: [outer, ...holes] each. */
        function polygonsOf(pcode: string): Point[][][] {
            const feature = shapes.features.find((f) => f.properties.ADM1_PCODE === pcode);
            if (!feature) throw new Error(`no shape for ${pcode}`);
            const polygons = (feature.geometry.type === 'MultiPolygon' ? feature.geometry.coordinates : [feature.geometry.coordinates]) as [number, number][][][];

            return polygons.map((polygon) => polygon.map((ring) => ring.map(([lon, lat]) => project(lat, lon))));
        }

        beforeAll(async () => {
            // The same measurement the generator places with: the site font, at the bold
            // weight, which is wider than the 500 the page sets.
            await initFonts();
            boxes = labels.map((label) => {
                const halfWidth = inkWidth(`<text font-size="${size}" font-weight="700">${label.text}</text>`) / 2;
                const box = {
                    left: label.x - halfWidth,
                    right: label.x + halfWidth,
                    top: label.y - GOVERNORATE_LABEL.halfHeight,
                    bottom: label.y + GOVERNORATE_LABEL.halfHeight,
                };

                return { id: label.id, box };
            });
        });

        it('names every governorate once, in its own words', () => {
            expect(labels.map((label) => label.id).sort()).toEqual(governorates.map((g) => g.id).sort());
            for (const label of labels) {
                expect(label.text).toBe(governorates.find((g) => g.id === label.id)?.name_ar);
            }
        });

        it('centres each name inside its own governorate', () => {
            for (const label of labels) {
                const { pcode } = governorates.find((g) => g.id === label.id)!;
                const inside = polygonsOf(pcode).some((polygon) => insidePolygon([label.x, label.y], polygon));
                expect(inside, `${label.id} is centred outside its governorate`).toBe(true);
            }
        });

        it('keeps each name inside Syria and inside the safe box', () => {
            for (const { id, box } of boxes) {
                const corners: Point[] = [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]];
                for (const corner of corners) {
                    expect(insideRing(corner, mainland), `${id} crosses Syria's border`).toBe(true);
                }
                expect(box.left > geometry.safe.left && box.right < geometry.safe.right, `${id} leaves the safe box`).toBe(true);
                expect(box.top > geometry.safe.top && box.bottom < geometry.safe.bottom, `${id} leaves the safe box`).toBe(true);
            }
        });

        it('keeps every name clear of the markers and of each other', () => {
            // A crossing added to crossings.json is projected at render time, so
            // this is what catches one that lands on a name: regenerate and the
            // generator moves the name.
            for (const { id, box } of boxes) {
                for (const crossing of crossings) {
                    const [x, y] = project(crossing.lat, crossing.lon);
                    const gap = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
                    expect(gap, `${id} sits under the ${crossing.slug} marker`).toBeGreaterThanOrEqual(MARKER_REACH);
                }
            }

            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    const [a, b] = [boxes[i].box, boxes[j].box];
                    const apart = a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
                    expect(apart, `${boxes[i].id} and ${boxes[j].id} overlap`).toBe(true);
                }
            }
        });
    });

    it('carries a scale bar measured from the projection', () => {
        // 100 km on the ground, in the drawing's own units (1° latitude = 111.32 km).
        expect(geometry.scaleBar.px).toBeCloseTo((geometry.scaleBar.km / 111.32) * geometry.projection.scale, 1);
    });
});
