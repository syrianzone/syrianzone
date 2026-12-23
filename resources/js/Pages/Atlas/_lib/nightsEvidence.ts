import { unzlibSync } from 'fflate';
import { LIT_THRESHOLD, thresholdBit, codesForMonth, type NightsManifest } from './nights';
import { thresholdBins } from './nightsComparison';
import type { NightsReading } from './nightsPlaces';

interface EvidenceAsset {
  asset: string;
  bytes: number;
  raw_bytes: number;
  sha256: string;
}

export interface NightsEvidence {
  version: number;
  grid_sha256: string;
  rows: number;
  cols: number;
  method: string;
  dates: string[];
  threshold: number;
  units: string;
  bit_order: string;
  thresholds: EvidenceAsset;
  regional: EvidenceAsset;
  quality: Record<string, EvidenceAsset>;
}

const BASE = '/assets/atlas/nights/evidence/';
const SHA256 = /^[a-f0-9]{64}$/;
const MAX_BYTES = 16 * 1024 * 1024;
const gridDigests = new WeakMap<Uint8Array, { packed: ArrayBuffer; sha?: Promise<string> }>();
const text = new TextDecoder('utf-8', { fatal: true });

export function registerNightsGrid(grids: Uint8Array, packed: ArrayBuffer) {
  gridDigests.set(grids, { packed });
}

async function sha256(packed: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', packed));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function nightsEvidence(manifest: NightsManifest) {
  const evidence = manifest.evidence;
  if (!evidence || manifest.version !== 2 || evidence.version !== 1 || evidence.method !== 'prequantized_grid' ||
      evidence.bit_order !== 'lsb-row-major' || evidence.rows !== manifest.grid.rows || evidence.cols !== manifest.grid.cols ||
      evidence.threshold !== LIT_THRESHOLD || evidence.units !== manifest.source.units || !SHA256.test(evidence.grid_sha256) ||
      !evidence.grid_sha256.startsWith(manifest.grid.packed_sha256) || !Array.isArray(evidence.dates) ||
      !evidence.dates.length || !evidence.dates.every((ym, index) =>
        (index === 0 || evidence.dates[index - 1] < ym) && manifest.months.some((month) => month.ym === ym))) return;
  return evidence;
}

export async function decodeEvidenceAsset(packed: ArrayBuffer, asset: EvidenceAsset) {
  if (!Number.isSafeInteger(asset.raw_bytes) || asset.raw_bytes <= 0 || asset.raw_bytes > MAX_BYTES ||
      packed.byteLength !== asset.bytes || asset.bytes <= 0 || asset.bytes > MAX_BYTES ||
      await sha256(packed) !== asset.sha256) throw new Error('Invalid night lights evidence asset.');
  const raw = unzlibSync(new Uint8Array(packed), { out: new Uint8Array(asset.raw_bytes + 1) });
  if (raw.length !== asset.raw_bytes) throw new Error('Invalid night lights evidence length.');
  return raw;
}

async function fetchEvidence(grids: Uint8Array, evidence: NightsEvidence, name: string, asset: EvidenceAsset) {
  const path = BASE + name + '-' + asset.sha256 + '.bin';
  const grid = gridDigests.get(grids);
  if (!grid || !SHA256.test(asset.sha256) || path !== asset.asset ||
      (await (grid.sha ??= sha256(grid.packed))) !== evidence.grid_sha256) {
    throw new Error('Night lights evidence does not match the grid.');
  }
  const response = await fetch(path);
  if (!response.ok) throw new Error('Night lights evidence request failed.');
  return decodeEvidenceAsset(await response.arrayBuffer(), asset);
}

function agreesWithShare(count: number, valid: number, published: number) {
  return valid > 0 && Math.abs(count / valid - published) <= 0.00005 + Number.EPSILON;
}

export function decodeThresholds(raw: Uint8Array, evidence: NightsEvidence, manifest: NightsManifest, grids: Uint8Array) {
  const size = evidence.rows * evidence.cols;
  const bytes = Math.ceil(size / 8);
  const stride = 7 + bytes;
  if (raw.length !== stride * evidence.dates.length) throw new Error('Invalid night lights threshold plane size.');
  const bins = thresholdBins(manifest.lut.values);
  return new Map(evidence.dates.map((ym, index) => {
    const start = index * stride;
    const monthIndex = manifest.months.findIndex((month) => month.ym === ym);
    const bits = raw.subarray(start + 7, start + stride);
    const padding = bytes * 8 - size;
    if (text.decode(raw.subarray(start, start + 7)) !== ym || monthIndex < 0 ||
        bits[bytes - 1] >> (8 - padding)) throw new Error('Invalid threshold plane date or padding.');
    const codes = codesForMonth(grids, manifest, monthIndex);
    let valid = 0;
    let lit = 0;
    for (let offset = 0; offset < size; offset += 1) {
      const code = codes[offset];
      const isLit = thresholdBit(bits, offset);
      if ((isLit && (code === 255 || bins[code] === 'below')) || (!isLit && bins[code] === 'above')) {
        throw new Error('Threshold plane contradicts the overview.');
      }
      if (code !== 255) valid += 1;
      if (isLit) lit += 1;
    }
    const month = manifest.months[monthIndex];
    if (!agreesWithShare(lit, valid, month.lit_share) || !agreesWithShare(valid, month.inside_cells, month.valid_share)) {
      throw new Error('Threshold plane contradicts the monthly summary.');
    }
    return [ym, bits] as const;
  }));
}

export async function loadThresholds(grids: Uint8Array, evidence: NightsEvidence, manifest: NightsManifest) {
  const raw = await fetchEvidence(grids, evidence, 'threshold', evidence.thresholds);
  return decodeThresholds(raw, evidence, manifest, grids);
}

type PlaceIndex = ReadonlyMap<string, readonly number[]>;
type RegionalRow = [valid: number, lit: number, mean: number | null, max: number | null];

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function count(value: unknown): value is number {
  return nonnegative(value) && Number.isSafeInteger(value);
}

export async function loadRegionalEvidence(grids: Uint8Array, evidence: NightsEvidence, manifest: NightsManifest, places: PlaceIndex) {
  const data = JSON.parse(text.decode(await fetchEvidence(grids, evidence, 'regional', evidence.regional))) as {
    dates: string[]; slugs: string[]; rows: RegionalRow[][];
  };
  if (!Array.isArray(data.slugs) || !Array.isArray(data.dates) || !Array.isArray(data.rows) ||
      data.slugs.join() !== Array.from(places.keys()).join() || data.dates.join() !== evidence.dates.join() ||
      data.rows.length !== evidence.dates.length) throw new Error('Invalid night lights regional dates or places.');
  return new Map(data.dates.map((ym, index) => {
    const monthIndex = manifest.months.findIndex((month) => month.ym === ym);
    const month = manifest.months[monthIndex];
    const codes = codesForMonth(grids, manifest, monthIndex);
    let litTotal = 0;
    let validTotal = 0;
    let sum = 0;
    let maxTotal = 0;
    const rows = data.rows[index];
    if (!Array.isArray(rows) || rows.length !== places.size) throw new Error('Invalid regional row length.');
    const readings = new Map(data.slugs.map((slug, placeIndex) => {
      const offsets = places.get(slug)!;
      const row = rows[placeIndex];
      if (!Array.isArray(row) || row.length !== 4) throw new Error('Invalid regional reading.');
      const [valid, lit, mean, max] = row;
      if (!count(valid) || !count(lit) || lit > valid || valid !== offsets.filter((offset) => codes[offset] !== 255).length ||
          (valid ? !nonnegative(mean) || !nonnegative(max) || mean > max : mean !== null || max !== null)) {
        throw new Error('Regional reading contradicts the overview.');
      }
      litTotal += lit;
      validTotal += valid;
      sum += (mean ?? 0) * valid;
      maxTotal = Math.max(maxTotal, max ?? 0);
      const reading: NightsReading = {
        valid, mean, max, total: offsets.length, coverage: valid / offsets.length,
        lit: valid ? [lit / valid, lit / valid] : null, method: 'prequantized_grid',
      };
      return [slug, reading] as const;
    }));
    if (!agreesWithShare(litTotal, validTotal, month.lit_share) || !agreesWithShare(validTotal, month.inside_cells, month.valid_share) ||
        Math.abs(sum / validTotal - month.mean_radiance) > 0.00005 + Number.EPSILON ||
        Math.abs(maxTotal - month.max_radiance) > 0.0005 + Number.EPSILON * maxTotal) {
      throw new Error('Regional evidence contradicts the national summary.');
    }
    return [ym, readings] as const;
  }));
}

export type QualityCounts = [good: number, poor: number, historical: number, missing: number, unknown: number];
interface QualityPayload {
  ym: string;
  counts: QualityCounts[];
  num_histogram: [number, number][];
  num_median: number | null;
  num_eligible: number;
  std_median: number | null;
  std_eligible: number;
}

export async function loadQuality(grids: Uint8Array, evidence: NightsEvidence, ym: string,
  codes: Uint8Array, mask: readonly number[], places: PlaceIndex) {
  const data = JSON.parse(text.decode(await fetchEvidence(grids, evidence, 'quality-' + ym, evidence.quality[ym]))) as QualityPayload;
  if (data.ym !== ym || !Array.isArray(data.counts) || data.counts.length !== mask.length) {
    throw new Error('Quality data does not match this month.');
  }
  const noGood = new Set<number>();
  const byCell = new Map(mask.map((offset, index) => {
    const row = data.counts[index];
    if (!Array.isArray(row) || row.length !== 5 || !row.every(count)) throw new Error('Invalid quality cell count.');
    const accepted = row[0] + row[1] + row[2];
    if ((codes[offset] !== 255) !== (accepted > 0)) throw new Error('Quality data contradicts the overview.');
    if (accepted && !row[0]) noGood.add(offset);
    return [offset, row] as const;
  }));

  const sum = (offsets: readonly number[]) => {
    const total: QualityCounts = [0, 0, 0, 0, 0];
    for (const offset of offsets) byCell.get(offset)!.forEach((value, i) => { total[i] += value; });
    return total;
  };
  const total = sum(mask);
  const inputs = total.reduce((a, b) => a + b);
  for (const [eligible, median] of [[data.num_eligible, data.num_median], [data.std_eligible, data.std_median]]) {
    if (!count(eligible) || eligible > inputs || (eligible ? !nonnegative(median) : median !== null)) {
      throw new Error('Invalid quality companion summary.');
    }
  }
  return {
    total, noGood, regional: new Map(Array.from(places, ([slug, offsets]) => [slug, sum(offsets)])),
    numMedian: data.num_median, numEligible: data.num_eligible, stdMedian: data.std_median, stdEligible: data.std_eligible,
  };
}
