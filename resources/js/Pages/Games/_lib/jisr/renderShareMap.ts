import { ENTITY_BY_ID, START_ID, edgeKey, getEdge } from './graph';
import type { Classification, RoundState } from './types';
import type { WorldBundle } from './worldData';

const MIN_LAT = -58;
const MAX_LAT = 75;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function mercatorY(lat: number): number {
  const clamped = Math.max(MIN_LAT, Math.min(MAX_LAT, lat));
  return Math.log(Math.tan(Math.PI / 4 + (clamped * DEG2RAD) / 2)) * RAD2DEG;
}

function wrapNear(lon: number, refLon: number): number {
  let out = lon;
  while (out - refLon > 180) out -= 360;
  while (out - refLon < -180) out += 360;
  return out;
}

interface UnwrappedRing {
  xs: Float64Array;
  ys: Float64Array;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centroidX: number;
  centroidY: number;
}

function unwrapRing(ring: readonly number[][], centerLon: number): UnwrappedRing | null {
  if (ring.length < 3) return null;
  const n = ring.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  let prevLon = wrapNear(ring[0][0], centerLon);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;

  for (let i = 0; i < n; i += 1) {
    const lon = wrapNear(ring[i][0], prevLon);
    prevLon = lon;
    const my = mercatorY(ring[i][1]);
    xs[i] = lon;
    ys[i] = my;
    if (lon < minX) minX = lon;
    if (lon > maxX) maxX = lon;
    if (my < minY) minY = my;
    if (my > maxY) maxY = my;
    sumX += lon;
    sumY += my;
  }

  return {
    xs,
    ys,
    minX,
    maxX,
    minY,
    maxY,
    centroidX: sumX / n,
    centroidY: sumY / n,
  };
}

function extractPolygons(geometry: GeoJSON.Geometry | null | undefined): number[][][][] {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function extractLines(geometry: GeoJSON.Geometry | null | undefined): number[][][] {
  if (!geometry) return [];
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  return [];
}

export interface SeaBridgeGeomEntry {
  from: string;
  to: string;
  lines: number[][][];
}

/**
 * Stitch and unwrap every segment of a sea-bridge geometry (including
 * antimeridian-split MultiLineStrings) in travel order from `from` to `to`,
 * returning continuous `[unwrappedLon, mercatorY]` coordinates.
 */
export function unwrapSeaCrossingPoints(
  entry: SeaBridgeGeomEntry,
  from: { id: string; x: number },
  to: { id: string; x: number },
): Array<[number, number]> | null {
  const validLines = entry.lines.filter((line) => line.length >= 2);
  if (validLines.length === 0) return null;

  const orientedLines =
    entry.from === from.id
      ? validLines
      : [...validLines].reverse().map((line) => [...line].reverse());

  const points: Array<[number, number]> = [];
  let prevLon: number | null = null;
  let prevLat: number | null = null;

  for (const line of orientedLines) {
    for (let j = 0; j < line.length; j += 1) {
      const rawLon = line[j][0];
      const rawLat = line[j][1];
      const lon: number = prevLon === null ? wrapNear(rawLon, from.x) : wrapNear(rawLon, prevLon);
      if (
        prevLon !== null &&
        prevLat !== null &&
        Math.abs(lon - prevLon) < 1e-6 &&
        Math.abs(rawLat - prevLat) < 1e-6
      ) {
        continue;
      }
      points.push([lon, mercatorY(rawLat)]);
      prevLon = lon;
      prevLat = rawLat;
    }
  }

  if (points.length < 2) return null;

  const midRef = (from.x + to.x) / 2;
  const crossingMid = (points[0][0] + points[points.length - 1][0]) / 2;
  const shift = Math.round((midRef - crossingMid) / 360) * 360;
  if (shift !== 0) {
    for (const pt of points) {
      pt[0] += shift;
    }
  }
  return points;
}

interface ShareMapPalette {
  oceanInner: string;
  oceanOuter: string;
  graticule: string;
  landShadow: string;
  landFill: string;
  landBorder: string;
  offOptimalFill: string;
  offAltFill: string;
  offUnrelatedFill: string;
  syriaFill: string;
  stepFill: string;
  targetFill: string;
  heroBorder: string;
  heroGlow: string;
  landRouteHalo: string;
  landRouteCore: string;
  seaBridgeGlow: string;
  seaBridgeCore: string;
  pinRing: string;
  compassInk: string;
  frameVignette: string;
}

function getPalette(isDark: boolean): ShareMapPalette {
  if (isDark) {
    return {
      oceanInner: '#132642',
      oceanOuter: '#081222',
      graticule: 'rgba(148, 179, 214, 0.09)',
      landShadow: 'rgba(2, 6, 16, 0.55)',
      landFill: '#1d2e4a',
      landBorder: '#2e4568',
      offOptimalFill: '#1c533f',
      offAltFill: '#54401d',
      offUnrelatedFill: '#522530',
      syriaFill: '#efb83b',
      stepFill: '#22c55e',
      targetFill: '#38bdf8',
      heroBorder: '#081222',
      heroGlow: 'rgba(56, 189, 248, 0.28)',
      landRouteHalo: 'rgba(8, 18, 34, 0.72)',
      landRouteCore: 'rgba(255, 250, 235, 0.92)',
      seaBridgeGlow: 'rgba(56, 189, 248, 0.42)',
      seaBridgeCore: '#7dd3fc',
      pinRing: '#081222',
      compassInk: 'rgba(203, 213, 225, 0.5)',
      frameVignette: 'rgba(255, 255, 255, 0.08)',
    };
  }

  return {
    oceanInner: '#dfecf6',
    oceanOuter: '#c5daec',
    graticule: 'rgba(27, 48, 82, 0.085)',
    landShadow: 'rgba(20, 42, 74, 0.14)',
    landFill: '#f4f0e6',
    landBorder: '#c0cfdd',
    offOptimalFill: '#a6e2c2',
    offAltFill: '#f4d99b',
    offUnrelatedFill: '#efc1c1',
    syriaFill: '#d89b1c',
    stepFill: '#13935a',
    targetFill: '#2563eb',
    heroBorder: '#ffffff',
    heroGlow: 'rgba(19, 147, 90, 0.22)',
    landRouteHalo: 'rgba(15, 23, 42, 0.32)',
    landRouteCore: '#ffffff',
    seaBridgeGlow: 'rgba(2, 132, 199, 0.30)',
    seaBridgeCore: '#0284c7',
    pinRing: '#ffffff',
    compassInk: 'rgba(27, 48, 82, 0.46)',
    frameVignette: 'rgba(15, 23, 42, 0.08)',
  };
}

export interface RenderShareMapOptions {
  world: WorldBundle;
  round: RoundState;
  width: number;
  height: number;
  isDark: boolean;
  dpr?: number;
}

/**
 * Render a crisp, high-DPI cartographic snapshot of the completed Jisr bridge
 * onto an offscreen 2D canvas and return a PNG data URL suitable for both
 * inline preview and `html2canvas-pro` share-card export.
 */
export function renderShareMapDataUrl({
  world,
  round,
  width,
  height,
  isDark,
  dpr = 3,
}: RenderShareMapOptions): string | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);
  const pal = getPalette(isDark);

  const path = round.winningPath ?? round.revealedPath ?? [START_ID, round.targetId];
  const pathSet = new Set(path);
  const guessClassMap = new Map<string, Classification>();
  for (const g of round.guesses) {
    guessClassMap.set(g.id, g.classification);
  }

  // Unwrap consecutive anchors so routes stay continuous across the antimeridian.
  const pathAnchors: Array<{ id: string; x: number; y: number }> = [];
  let prevLon: number | null = null;

  for (const code of path) {
    const ent = ENTITY_BY_ID.get(code);
    if (!ent) continue;
    const lon: number = prevLon === null ? ent.anchor[0] : wrapNear(ent.anchor[0], prevLon);
    prevLon = lon;
    const my = mercatorY(ent.anchor[1]);
    pathAnchors.push({ id: code, x: lon, y: my });
  }

  if (pathAnchors.length === 0) return null;

  const seaBridgeGeoms = new Map<string, SeaBridgeGeomEntry>();
  for (const feat of world.seaBridges.features) {
    const props = feat.properties as { from?: string; to?: string } | null;
    if (!props?.from || !props?.to) continue;
    const key = edgeKey(props.from, props.to);
    const lines = extractLines(feat.geometry);
    if (lines.length === 0) continue;
    const existing = seaBridgeGeoms.get(key);
    if (existing) {
      existing.lines.push(...lines);
    } else {
      seaBridgeGeoms.set(key, { from: props.from, to: props.to, lines: [...lines] });
    }
  }

  let aMinX = Infinity;
  let aMaxX = -Infinity;
  let aMinY = Infinity;
  let aMaxY = -Infinity;
  for (const p of pathAnchors) {
    if (p.x < aMinX) aMinX = p.x;
    if (p.x > aMaxX) aMaxX = p.x;
    if (p.y < aMinY) aMinY = p.y;
    if (p.y > aMaxY) aMaxY = p.y;
  }
  for (let i = 0; i < pathAnchors.length - 1; i += 1) {
    const from = pathAnchors[i];
    const to = pathAnchors[i + 1];
    const entry = seaBridgeGeoms.get(edgeKey(from.id, to.id));
    if (!entry) continue;
    const unwrapped = unwrapSeaCrossingPoints(entry, from, to);
    if (!unwrapped) continue;
    for (const [pLon, py] of unwrapped) {
      if (pLon < aMinX) aMinX = pLon;
      if (pLon > aMaxX) aMaxX = pLon;
      if (py < aMinY) aMinY = py;
      if (py > aMaxY) aMaxY = py;
    }
  }
  const centerLon = (aMinX + aMaxX) / 2;

  type PreparedCountry = {
    code: string;
    polygons: UnwrappedRing[][];
  };
  const prepared: PreparedCountry[] = [];

  let bMinX = aMinX;
  let bMaxX = aMaxX;
  let bMinY = aMinY;
  let bMaxY = aMaxY;
  const maxPolyReachX = 24;
  const maxPolyReachY = 18;

  for (const feat of world.countries.features) {
    const code = (feat.properties as { code?: string } | null)?.code;
    if (!code) continue;
    const rawPolys = extractPolygons(feat.geometry);
    const polygons: UnwrappedRing[][] = [];

    for (const poly of rawPolys) {
      const rings: UnwrappedRing[] = [];
      for (const rawRing of poly) {
        const ring = unwrapRing(rawRing, centerLon);
        if (ring) rings.push(ring);
      }
      if (rings.length > 0) polygons.push(rings);
    }

    if (polygons.length === 0) continue;
    prepared.push({ code, polygons });

    // Expand camera bounds using polygons of countries on the winning path,
    // capped so continental giants (Russia/USA/France overseas) never crush Syria to a speck.
    if (pathSet.has(code)) {
      for (const poly of polygons) {
        const outer = poly[0];
        let bestShift = 0;
        let bestDist = Infinity;
        for (const shift of [-360, 0, 360]) {
          const cx = outer.centroidX + shift;
          for (const anc of pathAnchors) {
            const dist = Math.hypot(cx - anc.x, outer.centroidY - anc.y);
            if (dist < bestDist) {
              bestDist = dist;
              bestShift = shift;
            }
          }
        }
        if (bestDist <= 38) {
          const rMinX = Math.max(aMinX - maxPolyReachX, outer.minX + bestShift);
          const rMaxX = Math.min(aMaxX + maxPolyReachX, outer.maxX + bestShift);
          const rMinY = Math.max(aMinY - maxPolyReachY, outer.minY);
          const rMaxY = Math.min(aMaxY + maxPolyReachY, outer.maxY);
          if (rMinX < bMinX) bMinX = rMinX;
          if (rMaxX > bMaxX) bMaxX = rMaxX;
          if (rMinY < bMinY) bMinY = rMinY;
          if (rMaxY > bMaxY) bMaxY = rMaxY;
        }
      }
    }
  }

  const rawSpanX = Math.max(22, bMaxX - bMinX);
  const rawSpanY = Math.max(14, bMaxY - bMinY);
  const padX = rawSpanX > 180 ? Math.min(rawSpanX * 0.08, 16) : rawSpanX * 0.22;
  const padY = rawSpanY * 0.22;
  const fitSpanX = rawSpanX + padX * 2;
  const fitSpanY = rawSpanY + padY * 2;

  const scale = Math.min(width / fitSpanX, height / fitSpanY);
  const midX = (bMinX + bMaxX) / 2;
  const midY = (bMinY + bMaxY) / 2;

  const projectX = (x: number) => width / 2 + (x - midX) * scale;
  const projectY = (y: number) => height / 2 - (y - midY) * scale;

  const viewMinX = midX - width / (2 * scale);
  const viewMaxX = midX + width / (2 * scale);
  const viewMinY = midY - height / (2 * scale);
  const viewMaxY = midY + height / (2 * scale);

  const oceanGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.1,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78,
  );
  oceanGrad.addColorStop(0, pal.oceanInner);
  oceanGrad.addColorStop(1, pal.oceanOuter);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  const gridStep = viewMaxX - viewMinX < 65 ? 15 : 30;
  ctx.save();
  ctx.strokeStyle = pal.graticule;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  const firstLon = Math.floor(viewMinX / gridStep) * gridStep;
  for (let lon = firstLon; lon <= viewMaxX + gridStep; lon += gridStep) {
    const px = projectX(lon);
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
  }
  for (let lat = -60; lat <= 75; lat += gridStep) {
    const my = mercatorY(lat);
    if (my < viewMinY - 5 || my > viewMaxY + 5) continue;
    const py = projectY(my);
    ctx.moveTo(0, py);
    ctx.lineTo(width, py);
  }
  ctx.stroke();
  ctx.restore();

  const traceCountry = (country: PreparedCountry): number => {
    let maxExtentPx = 0;
    ctx.beginPath();
    for (const poly of country.polygons) {
      const outer = poly[0];
      if (outer.maxY < viewMinY - 2 || outer.minY > viewMaxY + 2) continue;

      const minShiftK = Math.floor((viewMinX - 2 - outer.maxX) / 360);
      const maxShiftK = Math.ceil((viewMaxX + 2 - outer.minX) / 360);
      for (let k = minShiftK; k <= maxShiftK; k += 1) {
        const shift = k * 360;
        if (outer.maxX + shift < viewMinX - 2 || outer.minX + shift > viewMaxX + 2) continue;

        const extentW = (outer.maxX - outer.minX) * scale;
        const extentH = (outer.maxY - outer.minY) * scale;
        const extent = Math.max(extentW, extentH);
        if (extent > maxExtentPx) maxExtentPx = extent;

        // Skip microscopic context islets (<0.6px) for clean rendering speed
        if (extent < 0.6 && !pathSet.has(country.code)) continue;

        for (const ring of poly) {
          const { xs, ys } = ring;
          const len = xs.length;
          let lastPx = projectX(xs[0] + shift);
          let lastPy = projectY(ys[0]);
          ctx.moveTo(lastPx, lastPy);
          for (let i = 1; i < len; i += 1) {
            const px = projectX(xs[i] + shift);
            const py = projectY(ys[i]);
            if (Math.abs(px - lastPx) + Math.abs(py - lastPy) < 0.45 && i < len - 1) continue;
            ctx.lineTo(px, py);
            lastPx = px;
            lastPy = py;
          }
          ctx.closePath();
        }
      }
    }
    return maxExtentPx;
  };

  const contextCountries: PreparedCountry[] = [];
  const offPathGuesses: Array<{ country: PreparedCountry; cls: Classification }> = [];
  const heroCountries: PreparedCountry[] = [];

  for (const c of prepared) {
    if (pathSet.has(c.code)) {
      heroCountries.push(c);
    } else {
      const cls = guessClassMap.get(c.code);
      if (cls) {
        offPathGuesses.push({ country: c, cls });
      } else {
        contextCountries.push(c);
      }
    }
  }

  ctx.save();
  ctx.shadowColor = pal.landShadow;
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1.4;
  ctx.fillStyle = pal.landFill;
  for (const c of contextCountries) {
    traceCountry(c);
    ctx.fill('evenodd');
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = pal.landBorder;
  ctx.lineWidth = 0.6;
  ctx.lineJoin = 'round';
  for (const c of contextCountries) {
    traceCountry(c);
    ctx.stroke();
  }
  ctx.restore();

  for (const { country, cls } of offPathGuesses) {
    ctx.save();
    traceCountry(country);
    ctx.fillStyle =
      cls === 'optimal'
        ? pal.offOptimalFill
        : cls === 'alternative'
          ? pal.offAltFill
          : pal.offUnrelatedFill;
    ctx.fill('evenodd');
    ctx.strokeStyle = pal.landBorder;
    ctx.lineWidth = 0.65;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  const heroExtentByCode = new Map<string, number>();

  // Draw endpoints last so overlapping countries leave their outlines visible.
  const orderedHeroes = [...heroCountries].sort((a, b) => {
    const rank = (code: string) => (code === START_ID ? 2 : code === round.targetId ? 3 : 1);
    return rank(a.code) - rank(b.code);
  });

  ctx.save();
  ctx.shadowColor = pal.heroGlow;
  ctx.shadowBlur = 10;
  for (const country of orderedHeroes) {
    const extent = traceCountry(country);
    heroExtentByCode.set(country.code, extent);
    ctx.fillStyle =
      country.code === START_ID
        ? pal.syriaFill
        : country.code === round.targetId
          ? pal.targetFill
          : pal.stepFill;
    ctx.fill('evenodd');
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = pal.heroBorder;
  ctx.lineWidth = 1.15;
  ctx.lineJoin = 'round';
  for (const country of orderedHeroes) {
    traceCountry(country);
    ctx.stroke();
  }
  ctx.restore();

  const drawLandConnector = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy);
    if (dist < 2.5) return;
    const curveOffset = Math.min(10, dist * 0.1);
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2 - curveOffset;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
    ctx.strokeStyle = pal.landRouteHalo;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
    ctx.strokeStyle = pal.landRouteCore;
    ctx.lineWidth = 1.65;
    ctx.stroke();
    ctx.restore();
  };

  for (let i = 0; i < pathAnchors.length - 1; i += 1) {
    const from = pathAnchors[i];
    const to = pathAnchors[i + 1];
    const edge = getEdge(from.id, to.id);
    const isSea = Boolean(edge && (edge.type === 'sea_short' || edge.type === 'sea_virtual'));

    const x1 = projectX(from.x);
    const y1 = projectY(from.y);
    const x2 = projectX(to.x);
    const y2 = projectY(to.y);

    if (isSea) {
      const k = edgeKey(from.id, to.id);
      const entry = seaBridgeGeoms.get(k);
      const unwrapped = entry ? unwrapSeaCrossingPoints(entry, from, to) : null;

      let bridgePts: Array<[number, number]> | null = null;
      if (unwrapped && unwrapped.length >= 2) {
        bridgePts = unwrapped.map(([lon, my]) => [projectX(lon), projectY(my)]);

        // Connect each country anchor to its coast end of the sea bridge.
        drawLandConnector(x1, y1, bridgePts[0][0], bridgePts[0][1]);
        drawLandConnector(
          bridgePts[bridgePts.length - 1][0],
          bridgePts[bridgePts.length - 1][1],
          x2,
          y2,
        );
      }

      const drawSeaPath = () => {
        ctx.beginPath();
        if (bridgePts && bridgePts.length >= 2) {
          ctx.moveTo(bridgePts[0][0], bridgePts[0][1]);
          for (let j = 1; j < bridgePts.length; j += 1) {
            ctx.lineTo(bridgePts[j][0], bridgePts[j][1]);
          }
        } else {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const dist = Math.hypot(dx, dy) || 1;
          const lift = Math.min(18, Math.max(8, dist * 0.16));
          const cx = (x1 + x2) / 2 - (dy / dist) * lift;
          const cy = (y1 + y2) / 2 + (dx / dist) * lift;
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(cx, cy, x2, y2);
        }
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      drawSeaPath();
      ctx.strokeStyle = pal.seaBridgeGlow;
      ctx.lineWidth = 5;
      ctx.stroke();
      drawSeaPath();
      ctx.strokeStyle = pal.seaBridgeCore;
      ctx.lineWidth = 2;
      ctx.setLineDash([4.5, 3.5]);
      ctx.stroke();
      ctx.restore();

      // Keep short straits (e.g. Bering Strait) legible at continental zoom.
      if (bridgePts && bridgePts.length >= 2) {
        const bStart = bridgePts[0];
        const bEnd = bridgePts[bridgePts.length - 1];
        if (Math.hypot(bEnd[0] - bStart[0], bEnd[1] - bStart[1]) < 8) {
          const mx = (bStart[0] + bEnd[0]) / 2;
          const my = (bStart[1] + bEnd[1]) / 2;
          ctx.save();
          ctx.beginPath();
          ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
          ctx.fillStyle = pal.seaBridgeGlow;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = pal.seaBridgeCore;
          ctx.fill();
          ctx.restore();
        }
      }
    } else {
      drawLandConnector(x1, y1, x2, y2);
    }
  }

  // Keep small islands visible at the share card's scale.
  for (let i = 0; i < pathAnchors.length; i += 1) {
    const node = pathAnchors[i];
    const px = projectX(node.x);
    const py = projectY(node.y);
    const isStart = i === 0;
    const isEnd = i === pathAnchors.length - 1;
    const extent = heroExtentByCode.get(node.id) ?? 0;

    if (isStart || isEnd) {
      const color = isStart ? pal.syriaFill : pal.targetFill;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.28;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(px, py, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = pal.pinRing;
      ctx.stroke();
      ctx.restore();
    } else if (extent < 13) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = pal.stepFill;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = pal.pinRing;
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.save();
  const compX = 18;
  const compY = height - 18;
  ctx.strokeStyle = pal.compassInk;
  ctx.fillStyle = pal.compassInk;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(compX, compY, 8.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(compX, compY - 6.5);
  ctx.lineTo(compX - 2.3, compY);
  ctx.lineTo(compX + 2.3, compY);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(compX, compY);
  ctx.lineTo(compX, compY + 5.5);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = pal.frameVignette;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.restore();

  return canvas.toDataURL('image/png');
}
