/**
 * Builds `resources/data/world-map.json` from Public Domain Natural Earth 110m
 * Admin-0 Countries, projected to Equal Earth (`viewBox="0 0 960 460"`),
 * excluding Antarctica (`AQ`), and resolving Natural Earth's `ISO_A2 === "-99"`
 * quirk (France, Norway, etc.) via `ISO_A2_EH` / `WB_A2`.
 *
 * Usage: node scripts/stats/build-world-map.mjs
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mapshaper from 'mapshaper';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const OUT_PATH = path.join(ROOT, 'resources', 'data', 'world-map.json');

const NE_URL =
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson';

const ISO_OVERRIDES = {
    Somaliland: 'SO',
    'N. Cyprus': 'CY',
    Kosovo: 'XK',
    France: 'FR',
    Norway: 'NO',
};

function resolveIso2(props) {
    const isoCandidates = [props.ISO_A2_EH, props.ISO_A2, props.WB_A2];
    for (const raw of isoCandidates) {
        if (typeof raw === 'string' && /^[A-Z]{2}$/.test(raw) && raw !== '-99') {
            return raw;
        }
    }
    const name = props.NAME || props.ADMIN || '';
    if (ISO_OVERRIDES[name]) {
        return ISO_OVERRIDES[name];
    }
    const postal = props.POSTAL;
    if (typeof postal === 'string' && /^[A-Z]{2}$/.test(postal) && postal !== '-99') {
        return postal;
    }
    return null;
}

/** Project (lon, lat) in degrees to Equal Earth (x, y) in unit radians. */
function equalEarth(lonDeg, latDeg) {
    const A1 = 1.340264;
    const A2 = -0.081106;
    const A3 = 0.000893;
    const A4 = 0.003796;
    const M = Math.sqrt(3) / 2;

    const lon = (lonDeg * Math.PI) / 180;
    const lat = (latDeg * Math.PI) / 180;
    const sinTheta = M * Math.sin(lat);
    const theta = Math.asin(Math.max(-1, Math.min(1, sinTheta)));
    const t2 = theta * theta;
    const t6 = t2 * t2 * t2;
    const denom = 3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2));
    const x = (2 * Math.sqrt(3) * lon * Math.cos(theta)) / denom;
    const y = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
    return [x, y];
}

function round1(n) {
    return Math.round(n * 10) / 10;
}

async function main() {
    const res = await fetch(NE_URL);
    if (!res.ok) {
        throw new Error(`Failed to fetch Natural Earth 110m GeoJSON: HTTP ${res.status}`);
    }
    const rawGeo = await res.text();

    // Simplify in mapshaper with keep-shapes so small countries (LB, JO, PS, QA, BH, KW, NL...) stay intact.
    const out = await mapshaper.applyCommands(
        '-i countries.geojson -filter \'ISO_A2_EH != "AQ" && ISO_A2 != "AQ"\' -simplify visvalingam 38% keep-shapes -o format=geojson precision=0.01 simplified.geojson',
        { 'countries.geojson': rawGeo },
    );

    const geo = JSON.parse(out['simplified.geojson'].toString('utf8'));

    // First pass: project all rings & find bounds.
    const projectedFeatures = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const feature of geo.features) {
        const iso = resolveIso2(feature.properties || {});
        if (!iso || iso === 'AQ') continue;

        const geom = feature.geometry;
        if (!geom) continue;
        const polys =
            geom.type === 'Polygon'
                ? [geom.coordinates]
                : geom.type === 'MultiPolygon'
                  ? geom.coordinates
                  : [];

        const projRings = [];
        for (const poly of polys) {
            for (const ring of poly) {
                if (!ring || ring.length < 3) continue;
                const pts = [];
                for (const [lon, lat] of ring) {
                    const [x, y] = equalEarth(lon, lat);
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                    pts.push([x, y]);
                }
                projRings.push(pts);
            }
        }
        if (projRings.length > 0) {
            projectedFeatures.push({ id: iso, rings: projRings });
        }
    }

    // Fit into 960 x 460 with 12px padding.
    const W = 960;
    const H = 460;
    const PAD = 12;
    const scale = Math.min((W - PAD * 2) / (maxX - minX), (H - PAD * 2) / (maxY - minY));
    const offsetX = (W - (maxX - minX) * scale) / 2;
    const offsetY = (H - (maxY - minY) * scale) / 2;

    const byIso = new Map();
    for (const feat of projectedFeatures) {
        const segments = [];
        for (const ring of feat.rings) {
            let d = '';
            for (let i = 0; i < ring.length; i++) {
                const sx = round1(offsetX + (ring[i][0] - minX) * scale);
                const sy = round1(offsetY + (maxY - ring[i][1]) * scale);
                d += i === 0 ? `M${sx} ${sy}` : `L${sx} ${sy}`;
            }
            d += 'Z';
            segments.push(d);
        }
        const prev = byIso.get(feat.id) ?? '';
        byIso.set(feat.id, prev ? `${prev} ${segments.join(' ')}` : segments.join(' '));
    }

    const countries = [...byIso.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, d]) => ({ id, d }));

    const payload = {
        viewBox: `0 0 ${W} ${H}`,
        width: W,
        height: H,
        countries,
    };

    const json = JSON.stringify(payload);
    writeFileSync(OUT_PATH, json, 'utf8');

    const check = ['SY', 'TR', 'DE', 'SA', 'AE', 'JO', 'LB', 'EG', 'SE', 'NL', 'FR', 'NO', 'US', 'PS'];
    const ids = new Set(countries.map((c) => c.id));
    const missing = check.filter((c) => !ids.has(c));
    console.log(`Wrote ${countries.length} countries (${(json.length / 1024).toFixed(1)} KB) to ${OUT_PATH}`);
    console.log('Key countries missing:', missing.length === 0 ? 'NONE' : missing.join(', '));
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
