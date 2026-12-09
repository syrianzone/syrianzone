import type { Geometry, Position } from 'geojson';

export interface GovernoratePolygon {
    iso: string;
    ar: string;
    en: string;
    rings: [number, number][][];
    center: [number, number];
}

export const SYRIA_ADMIN1_GEOJSON_URL = '/assets/population/syr_admin1_opt.geojson';

export const PCODE_TO_ISO: Record<string, string> = {
    SY01: 'SY-DI',
    SY02: 'SY-HL',
    SY03: 'SY-RD',
    SY04: 'SY-HI',
    SY05: 'SY-HM',
    SY06: 'SY-LA',
    SY07: 'SY-ID',
    SY08: 'SY-HA',
    SY09: 'SY-DY',
    SY10: 'SY-TA',
    SY11: 'SY-RA',
    SY12: 'SY-DR',
    SY13: 'SY-SU',
    SY14: 'SY-QU',
};

export const ISO_TO_PCODE: Record<string, string> = Object.fromEntries(
    Object.entries(PCODE_TO_ISO).map(([pcode, iso]) => [iso, pcode]),
);

function toLonLatRing(ring: readonly Position[]): [number, number][] {
    return ring.map((pt) => [pt[0], pt[1]]);
}

export function extractGeoRings(geometry: Geometry): [number, number][][] {
    if (geometry.type === 'Polygon') {
        return geometry.coordinates.map(toLonLatRing);
    }
    if (geometry.type === 'MultiPolygon') {
        return geometry.coordinates.flatMap((poly) => poly.map(toLonLatRing));
    }
    return [];
}

const X0 = 34.6;
const X1 = 42.6;
const Y0 = 32.2;
const Y1 = 37.5;
const COS_LAT = Math.cos((35 * Math.PI) / 180);

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 640;

export const MAP_SCALE = Math.min(MAP_WIDTH / ((X1 - X0) * COS_LAT), MAP_HEIGHT / (Y1 - Y0));

export function projectPoint(lon: number, lat: number): [number, number] {
    return [(lon - X0) * COS_LAT * MAP_SCALE, (Y1 - lat) * MAP_SCALE];
}

export function formatPoint(lon: number, lat: number): string {
    const [x, y] = projectPoint(lon, lat);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
}

export function buildPolylinePath(points: readonly [number, number][]): string {
    return `M${points.map(([lon, lat]) => formatPoint(lon, lat)).join(' L')}`;
}

export function buildPolygonPath(rings: readonly [number, number][][]): string {
    return rings.map((ring) => `M${ring.map(([lon, lat]) => formatPoint(lon, lat)).join('L')}Z`).join('');
}

export function computeCentroid(rings: readonly [number, number][][]): [number, number] {
    const largestRing = rings.reduce<[number, number][]>(
        (best, ring) => (ring.length > best.length ? ring : best),
        [],
    );
    if (largestRing.length === 0) return [38.5, 35.0];
    let sx = 0;
    let sy = 0;
    for (const [x, y] of largestRing) {
        sx += x;
        sy += y;
    }
    return [sx / largestRing.length, sy / largestRing.length];
}

export interface ZoneViewBox {
    viewBox: string;
    zoomFactor: number;
}

export function computeZoneViewBox(bounds: readonly [number, number, number, number] | null): ZoneViewBox {
    if (!bounds) {
        return { viewBox: `0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`, zoomFactor: 1 };
    }
    const [minLon, maxLon, minLat, maxLat] = bounds;
    const [x1, y1] = projectPoint(minLon, maxLat);
    const [x2, y2] = projectPoint(maxLon, minLat);
    let w = x2 - x1;
    let h = y2 - y1;
    const ratio = MAP_WIDTH / MAP_HEIGHT;
    if (w / h > ratio) {
        h = w / ratio;
    } else {
        w = h * ratio;
    }
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    return {
        viewBox: `${(cx - w / 2).toFixed(0)} ${(cy - h / 2).toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`,
        zoomFactor: Number((MAP_WIDTH / w).toFixed(2)),
    };
}

/**
 * Checks whether a fiber segment lies on the announced schematic SilkLink network,
 * including segments that span two connected schematic legs (e.g. hom–pal–dez).
 */
export function isOnSilkLinkCorridor(
    segmentNodes: readonly string[],
    corridors: readonly (readonly string[])[],
): boolean {
    if (segmentNodes.length < 2) return false;
    const corridorNodeSet = new Set<string>();
    const adjacency = new Map<string, Set<string>>();

    for (const corridor of corridors) {
        for (let i = 0; i < corridor.length; i++) {
            const node = corridor[i];
            corridorNodeSet.add(node);
            if (!adjacency.has(node)) adjacency.set(node, new Set());
            if (i > 0) {
                const prev = corridor[i - 1];
                adjacency.get(node)!.add(prev);
                adjacency.get(prev)!.add(node);
            }
        }
    }

    const start = segmentNodes[0];
    const end = segmentNodes[segmentNodes.length - 1];
    if (!corridorNodeSet.has(start) || !corridorNodeSet.has(end)) return false;

    const matchedNodes = segmentNodes.filter((n) => corridorNodeSet.has(n));
    if (matchedNodes.length < 2) return false;

    for (let i = 1; i < matchedNodes.length; i++) {
        const a = matchedNodes[i - 1];
        const b = matchedNodes[i];
        if (!adjacency.get(a)?.has(b)) return false;
    }

    return true;
}

export function pointInBounds(
    lon: number,
    lat: number,
    bounds: readonly [number, number, number, number] | null,
): boolean {
    if (!bounds) return true;
    const [minLon, maxLon, minLat, maxLat] = bounds;
    return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
}

export function polygonIntersectsBounds(
    rings: readonly [number, number][][],
    bounds: readonly [number, number, number, number] | null,
): boolean {
    if (!bounds) return true;
    const [minLon, maxLon, minLat, maxLat] = bounds;
    let pMinLon = Infinity;
    let pMaxLon = -Infinity;
    let pMinLat = Infinity;
    let pMaxLat = -Infinity;
    for (const ring of rings) {
        for (const [lon, lat] of ring) {
            if (lon < pMinLon) pMinLon = lon;
            if (lon > pMaxLon) pMaxLon = lon;
            if (lat < pMinLat) pMinLat = lat;
            if (lat > pMaxLat) pMaxLat = lat;
        }
    }
    return pMaxLon >= minLon && pMinLon <= maxLon && pMaxLat >= minLat && pMinLat <= maxLat;
}
