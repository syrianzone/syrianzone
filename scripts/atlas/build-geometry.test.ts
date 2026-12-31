import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module, shared with `node scripts/atlas/build-geometry.mjs`
import { buildAtlasDrawing, districtLabelStyle, FOCUS, focusZoom, GOVERNORATE_LABEL, PATHS, serialise } from './build-geometry.mjs';
// @ts-expect-error plain ES module, shared with the atlas data scripts
import { areaKm2 } from './lib/geometry.mjs';
// @ts-expect-error plain ES module, shared with the map scripts
import { distanceToRings, insideRing, parsePath } from '../lib/geo.mjs';
// @ts-expect-error plain ES module, shared with the map scripts
import { PANE_ASPECT } from '../lib/syria-drawing.mjs';
// @ts-expect-error plain ES module, the share cards' renderer (it measures text in the site font)
import { init as initFonts, inkWidth } from '../og/lib/engine.mjs';

/**
 * The /atlas drawing is generated geometry (docs/plans/atlas-revamp/02), so
 * these tests hold what the page will ship: the committed files are fresh,
 * every unit is there once, the districts make up their governorates and the
 * country, each name sits in its own shape, and the files stay small.
 */

type Point = [number, number];
type Box = { left: number; right: number; top: number; bottom: number };
type Focus = { x: number; y: number; w: number; h: number };
type AtlasMap = {
    width: number;
    height: number;
    safe: Box;
    projection: { minLon: number; maxLat: number; kx: number; scale: number };
    outline: string;
    sea: string;
    neighbours: { key: string; text: string; x: number; y: number }[];
    governorates: { id: string; d: string; label: { x: number; y: number }; focus: Focus }[];
    governorateLabel: { size: number };
    governorateLines: string;
    scaleBar: { km: number; px: number };
};
type AtlasDistricts = {
    districts: { id: string; governorate: string; d: string; label: { x: number; y: number; size: number } }[];
    districtLines: Record<string, string>;
};
type Crosswalk = {
    districts: { id: string; governorate: string; name_ar: string; area_note?: string }[];
    splits: { admin3: string; districts: string[] }[];
};

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const map = readJson(PATHS.map) as AtlasMap;
const atlasDistricts = readJson(PATHS.districts) as AtlasDistricts;
const crosswalk = readJson(PATHS.crosswalk) as Crosswalk;
const governorates = readJson(PATHS.governorates) as { id: string; name_ar: string }[];
const crossingsMap = readJson(PATHS.map.replace('atlas-map', 'crossings-map')) as Pick<AtlasMap, 'outline' | 'sea' | 'safe' | 'projection' | 'height' | 'scaleBar'> & {
    labels: AtlasMap['neighbours'];
};

const ringsOf = (d: string) => parsePath(d) as Point[][];

/** Signed shoelace area of a ring; outer rings and holes wind opposite ways. */
function signedArea(ring: Point[]): number {
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);

    return sum / 2;
}
/** Area of a path's fill (holes subtracted), in square drawing units. */
const pathArea = (d: string) => Math.abs(ringsOf(d).reduce((sum, ring) => sum + signedArea(ring), 0));
/** Even-odd containment across every ring of a path, which is how a fill with holes covers. */
const insidePath = (point: Point, d: string) => ringsOf(d).filter((ring) => insideRing(point, ring)).length % 2 === 1;

/** A point well inside a path: the grid point, inside the fill, farthest from its edges. */
function interiorPoint(d: string): Point {
    const rings = ringsOf(d);
    const outer = rings.reduce((a, b) => (Math.abs(signedArea(a)) >= Math.abs(signedArea(b)) ? a : b));
    const xs = outer.map(([x]) => x);
    const ys = outer.map(([, y]) => y);
    const step = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 40;
    let best: { point: Point; depth: number } | null = null;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
            if (!insidePath([x, y], d)) continue;
            const depth = distanceToRings([x, y], rings);
            if (!best || depth > best.depth) best = { point: [x, y], depth };
        }
    }
    if (!best) throw new Error('no interior point');

    return best.point;
}

const governorateById = new Map(map.governorates.map((g) => [g.id, g]));
const districtIds = ['damascus', ...crosswalk.districts.map((d) => d.id)].sort();

describe('the atlas drawing', () => {
    it('is committed fresh', async () => {
        // Regenerate with `node scripts/atlas/build-geometry.mjs`.
        const fresh = await buildAtlasDrawing();
        expect(readFileSync(PATHS.map, 'utf8')).toBe(serialise(fresh.map));
        expect(readFileSync(PATHS.districts, 'utf8')).toBe(serialise(fresh.districts));
    }, 30_000);

    it('shares the /crossings frame, sea, neighbours and scale bar, so a lat/lng lands on both drawings alike', () => {
        expect(map.projection).toEqual(crossingsMap.projection);
        expect(map.height).toBe(crossingsMap.height);
        expect(map.safe).toEqual(crossingsMap.safe);
        expect(map.sea).toBe(crossingsMap.sea);
        expect(map.neighbours).toEqual(crossingsMap.labels);
        expect(map.scaleBar).toEqual(crossingsMap.scaleBar);
        expect(map.scaleBar.px).toBeCloseTo((map.scaleBar.km / 111.32) * map.projection.scale, 1);
    });

    it('draws the outline /crossings draws, within two drawing units', () => {
        // Same file, simplified with the atlas's own topology so the fills meet
        // it exactly. /crossings simplifies at 1 unit and the atlas at about a
        // third of one, so every vertex of either is within 2 units (≈ 2 km) of
        // the other's line, under the 1.8-unit stroke both draw it with.
        const ours = ringsOf(map.outline);
        const theirs = ringsOf(crossingsMap.outline);
        const mainland = (rings: Point[][]) => rings.reduce((a, b) => (Math.abs(signedArea(a)) >= Math.abs(signedArea(b)) ? a : b));
        for (const [from, to] of [[mainland(ours), theirs], [mainland(theirs), ours]] as const) {
            for (const point of from) {
                expect(distanceToRings(point, to), `${point} is off the other outline`).toBeLessThan(2);
            }
        }
    });

    it('has the 14 governorates of governorates.json and the 70 official districts plus Damascus', () => {
        expect(map.governorates.map((g) => g.id)).toEqual(governorates.map((g) => g.id).sort());
        expect(atlasDistricts.districts.map((d) => d.id)).toEqual(districtIds);
        for (const district of atlasDistricts.districts) {
            const expected = district.id === 'damascus' ? 'damascus' : crosswalk.districts.find((d) => d.id === district.id)?.governorate;
            expect(district.governorate, district.id).toBe(expected);
        }
        // Damascus has no districts, so it is drawn as one unit with the governorate's own shape.
        expect(atlasDistricts.districts.find((d) => d.id === 'damascus')?.d).toBe(governorateById.get('damascus')?.d);
        expect(Object.keys(atlasDistricts.districtLines).sort()).toEqual(governorates.map((g) => g.id).filter((id) => id !== 'damascus').sort());
    });

    it('puts every district inside its own governorate', () => {
        for (const district of atlasDistricts.districts) {
            const point = interiorPoint(district.d);
            expect(insidePath(point, governorateById.get(district.governorate)!.d), `${district.id} lies outside ${district.governorate}`).toBe(true);
        }
    }, 30_000);

    it('makes up each governorate from its districts, and the country from the governorates', () => {
        for (const governorate of map.governorates) {
            const sum = atlasDistricts.districts.filter((d) => d.governorate === governorate.id).reduce((total, d) => total + pathArea(d.d), 0);
            expect(Math.abs(sum / pathArea(governorate.d) - 1), governorate.id).toBeLessThan(0.001);
        }
        const country = map.governorates.reduce((total, g) => total + pathArea(g.d), 0);
        expect(Math.abs(country / pathArea(map.outline) - 1)).toBeLessThan(0.001);
    });

    it('draws each district border inside its governorate, and each governorate border once', () => {
        for (const [id, d] of Object.entries(atlasDistricts.districtLines)) {
            const governorate = governorateById.get(id)!;
            const outside = ringsOf(d)
                .flat()
                .filter((point) => !insidePath(point, governorate.d) && distanceToRings(point, ringsOf(governorate.d)) > 0.2);
            expect(outside, `${id} district lines leave the governorate`).toEqual([]);
        }
        const outline = ringsOf(map.outline);
        const onOutline = ringsOf(map.governorateLines)
            .flat()
            .filter((point) => distanceToRings(point, outline) < 0.05);
        // Interior borders meet the outline only at their ends, never run along it.
        expect(onOutline.length).toBeLessThan(40);
    });

    it('keeps the generated files within their budgets', () => {
        // The governorate drawing is in the SSR HTML of /atlas; the districts are a lazy chunk.
        expect(gzipSync(readFileSync(PATHS.map)).length).toBeLessThanOrEqual(12 * 1024);
        expect(gzipSync(readFileSync(PATHS.districts)).length).toBeLessThanOrEqual(35 * 1024);
    });

    describe('focus boxes', () => {
        it('frame each governorate inside the drawing, at a pane aspect, no closer than the zoom limit', () => {
            for (const governorate of map.governorates) {
                const { focus } = governorate;
                const outer = ringsOf(governorate.d).flat();
                expect(focus.x).toBeGreaterThanOrEqual(0);
                expect(focus.y).toBeGreaterThanOrEqual(0);
                expect(focus.x + focus.w).toBeLessThanOrEqual(map.width + 0.1);
                expect(focus.y + focus.h).toBeLessThanOrEqual(map.height + 0.1);
                for (const [x, y] of outer) {
                    expect(x >= focus.x && x <= focus.x + focus.w && y >= focus.y && y <= focus.y + focus.h, `${governorate.id} leaves its focus box`).toBe(true);
                }
                expect(focus.w / focus.h).toBeGreaterThanOrEqual(PANE_ASPECT.min - 0.01);
                expect(focus.w / focus.h).toBeLessThanOrEqual(PANE_ASPECT.max + 0.01);
                expect(focusZoom(focus, map.safe)).toBeLessThanOrEqual(FOCUS.maxZoom + 0.01);
            }
        });
    });

    describe('names', () => {
        const nameOf = new Map<string, string>([...governorates.map((g) => [g.id, g.name_ar] as const), ...crosswalk.districts.map((d) => [d.id, d.name_ar] as const)]);
        const mainland = ringsOf(map.outline).reduce((a, b) => (a.length >= b.length ? a : b));
        const boxOf = (x: number, y: number, size: number, halfHeight: number, text: string): Box => {
            const halfWidth = inkWidth(`<text font-size="${size}" font-weight="700">${text}</text>`) / 2;

            return { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
        };
        const corners = (box: Box): Point[] => [
            [box.left, box.top],
            [box.right, box.top],
            [box.right, box.bottom],
            [box.left, box.bottom],
        ];
        const apart = (a: Box, b: Box) => a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;

        beforeAll(async () => {
            // The same measurement the generator places with: the site font, at the bold weight.
            await initFonts();
        });

        it('centres each governorate name in its governorate, inside Syria and the safe box, apart from the others', () => {
            const boxes = map.governorates.map((g) => ({
                id: g.id,
                box: boxOf(g.label.x, g.label.y, map.governorateLabel.size, GOVERNORATE_LABEL.halfHeight, nameOf.get(g.id)!),
            }));
            expect(map.governorateLabel.size).toBe(GOVERNORATE_LABEL.size);
            for (const { id, box } of boxes) {
                const { label } = governorateById.get(id)!;
                expect(insidePath([label.x, label.y], governorateById.get(id)!.d), `${id} is centred outside its governorate`).toBe(true);
                for (const corner of corners(box)) expect(insideRing(corner, mainland), `${id} crosses Syria's border`).toBe(true);
                expect(box.left > map.safe.left && box.right < map.safe.right && box.top > map.safe.top && box.bottom < map.safe.bottom, `${id} leaves the safe box`).toBe(true);
            }
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    expect(apart(boxes[i].box, boxes[j].box), `${boxes[i].id} and ${boxes[j].id} overlap`).toBe(true);
                }
            }
        });

        it('sets each district name in its focus box and its governorate, at the size its zoom gives, apart from its neighbours', () => {
            for (const governorate of map.governorates) {
                const style = districtLabelStyle(focusZoom(governorate.focus, map.safe));
                const { focus } = governorate;
                const outer = ringsOf(governorate.d).reduce((a, b) => (a.length >= b.length ? a : b));
                const boxes = atlasDistricts.districts
                    .filter((d) => d.governorate === governorate.id)
                    .map((d) => {
                        expect(d.label.size, d.id).toBe(style.size);
                        // Damascus is labelled as itself: its one unit is the governorate.
                        const text = d.id === 'damascus' ? nameOf.get('damascus')! : nameOf.get(d.id)!;

                        return { id: d.id, d: d.d, label: d.label, box: boxOf(d.label.x, d.label.y, d.label.size, style.halfHeight, text) };
                    });
                for (const { id, d, label, box } of boxes) {
                    expect(insidePath([label.x, label.y], d), `${id} is centred outside its district`).toBe(true);
                    const inFocus = box.left >= focus.x && box.right <= focus.x + focus.w && box.top >= focus.y && box.bottom <= focus.y + focus.h;
                    expect(inFocus, `${id} leaves the focus box`).toBe(true);
                    // Simplified for the search by a fraction of a unit; allow that much.
                    for (const corner of corners(box)) {
                        expect(insideRing(corner, outer) || distanceToRings(corner, [outer]) < 0.5, `${id} leaves ${governorate.id}`).toBe(true);
                    }
                }
                for (let i = 0; i < boxes.length; i++) {
                    for (let j = i + 1; j < boxes.length; j++) {
                        expect(apart(boxes[i].box, boxes[j].box), `${boxes[i].id} and ${boxes[j].id} overlap`).toBe(true);
                    }
                }
            }
        });
    });
});

describe('districts.geojson (lon/lat, for the data scripts)', () => {
    const geojson = readJson(PATHS.districtsGeoJson) as { features: { properties: { id: string; governorate: string }; geometry: unknown }[] };
    const border = readJson(PATHS.border) as { features: { geometry: unknown }[] };

    it('has every district once, and covers the site border exactly', () => {
        expect(geojson.features.map((f) => f.properties.id)).toEqual(districtIds);
        const total = geojson.features.reduce((sum, f) => sum + areaKm2(f.geometry), 0);
        expect(Math.abs(total / areaKm2(border.features[0].geometry) - 1)).toBeLessThan(0.002);
    });

    it('cuts every split sub-district along committed official polygons', () => {
        const pieces = readJson(PATHS.splitPieces) as { features: { properties: { admin3: string; district: string } }[] };
        for (const split of crosswalk.splits) {
            for (const district of split.districts) {
                expect(pieces.features.some((f) => f.properties.admin3 === split.admin3 && f.properties.district === district), `${split.admin3} ${district}`).toBe(true);
            }
        }
    });

    it("keeps each district within 10 % of the report's area outside the steppe, or says why", () => {
        // official-areas.json is written by `build-geometry.mjs --report` from the
        // report's polygons (a gitignored cache); the drawn areas in it must still
        // be this districts.geojson's, or it is stale.
        const { districts: areas } = readJson(PATHS.officialAreas) as {
            districts: Record<string, { official_km2: number; drawn_km2: number; drawn_outside_steppe_km2: number }>;
        };
        const notes = new Map(crosswalk.districts.map((d) => [d.id, d.area_note]));
        expect(Object.keys(areas).sort()).toEqual(crosswalk.districts.map((d) => d.id).sort());
        for (const feature of geojson.features) {
            if (feature.properties.id === 'damascus') continue;
            const area = areas[feature.properties.id];
            expect(Math.abs(area.drawn_km2 - areaKm2(feature.geometry)), `${feature.properties.id}: official-areas.json is stale`).toBeLessThan(1);
            const off = Math.abs(area.drawn_outside_steppe_km2 / area.official_km2 - 1);
            if (notes.get(feature.properties.id)) {
                expect(off, `${feature.properties.id} is within 10 %; drop its area_note`).toBeGreaterThan(0.1);
            } else {
                expect(off, `${feature.properties.id} is ${(off * 100).toFixed(1)} % off the official area; check the crosswalk or add an area_note`).toBeLessThanOrEqual(0.1);
            }
        }
    });
});
