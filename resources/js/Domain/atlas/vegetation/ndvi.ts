import ndviRaw from '../../../../data/atlas-vegetation-ndvi.json';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';

export interface NdviFrame {
  ym: string;
  year: number;
  month: number;
  kind: 'spring' | 'monthly';
  satellite: string;
  acquired: string;
  mean: number | null;
  greenShare: number | null;
  coverage: number;
  governorates: Record<string, number | null>;
}

export interface NdviManifest {
  version: number;
  generatedAt: string;
  source: {
    product: string;
    satellite: string;
    resolutionMeters: number;
    doi: string;
    license: string;
    catalogUrl: string;
  };
  grid: {
    width: number;
    height: number;
    bounds: [number, number, number, number];
    ndviMin: number;
    ndviMax: number;
    codes: number;
    greenThreshold: number;
    insideCells: number;
    url: string;
    packedBytes: number;
    sha256: string;
  };
  frames: NdviFrame[];
}

export const NDVI_MANIFEST = ndviRaw as unknown as NdviManifest;
export const NDVI_FRAMES = NDVI_MANIFEST.frames;

export type NdviCompareMode = 'swipe' | 'delta';

export interface NdviComparePreset {
  id: string;
  label: string;
  beforeYm: string;
  afterYm: string;
}

const RAW_PRESETS: readonly NdviComparePreset[] = [
  { id: 'drought-recovery', label: 'جفاف 2025 ← تعافي 2026', beforeYm: '2025-04', afterYm: '2026-04' },
  { id: 'wet-vs-dry', label: 'ربيع 2019 المطير ← 2025 الجاف', beforeYm: '2019-04', afterYm: '2025-04' },
  { id: 'yoy-autumn', label: 'تشرين الثاني 2025 ← 2026', beforeYm: '2025-11', afterYm: '2026-11' },
  { id: 'spring-vs-summer', label: 'ربيع ← صيف 2026', beforeYm: '2026-04', afterYm: '2026-09' },
];

const FRAME_YMS = new Set(NDVI_FRAMES.map((f) => f.ym));
export const NDVI_COMPARE_PRESETS = RAW_PRESETS.filter(
  (preset) => FRAME_YMS.has(preset.beforeYm) && FRAME_YMS.has(preset.afterYm),
);

export function findFrameIndex(ym: string | null | undefined, fallback: number): number {
  if (!ym) return fallback;
  const idx = NDVI_FRAMES.findIndex((f) => f.ym === ym);
  return idx >= 0 ? idx : fallback;
}

export function formatNdviMonthAr(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${SYRIAN_MONTHS_AR[m - 1]} ${y}`;
}

/** Decode a packed uint8 cell (1..codes) back to NDVI (-0.10..+0.90), or null for exterior/missing. */
export function decodeNdviCode(code: number): number | null {
  const { ndviMin, ndviMax, codes } = NDVI_MANIFEST.grid;
  if (code <= 0 || code > codes) return null;
  return ndviMin + ((code - 1) / (codes - 1)) * (ndviMax - ndviMin);
}

/** Mean NDVI for either all of Syria (`govId === null`) or one governorate. */
export function frameMeanFor(frame: NdviFrame, govId: string | null): number | null {
  if (!govId) return frame.mean;
  return frame.governorates[govId] ?? null;
}

type Rgb = [number, number, number];

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

const NDVI_STOPS: readonly { value: number; rgb: Rgb }[] = [
  { value: 0.0, rgb: [217, 203, 179] },  // arid / bare soil
  { value: 0.14, rgb: [204, 185, 132] }, // dry steppe
  { value: 0.26, rgb: [165, 189, 88] },  // sparse vegetation
  { value: 0.40, rgb: [82, 163, 77] },   // active cropland / greenery
  { value: 0.58, rgb: [28, 126, 56] },   // dense greenery
  { value: 0.78, rgb: [14, 78, 45] },    // dense forest
];

export function ndviColorRgb(ndvi: number): Rgb {
  if (ndvi <= NDVI_STOPS[0].value) return NDVI_STOPS[0].rgb;
  for (let i = 1; i < NDVI_STOPS.length; i += 1) {
    const prev = NDVI_STOPS[i - 1];
    const curr = NDVI_STOPS[i];
    if (ndvi <= curr.value) {
      return lerpRgb(prev.rgb, curr.rgb, (ndvi - prev.value) / (curr.value - prev.value));
    }
  }
  return NDVI_STOPS[NDVI_STOPS.length - 1].rgb;
}

const DELTA_STOPS: readonly { value: number; rgb: Rgb }[] = [
  { value: -0.25, rgb: [185, 28, 28] },  // strong decline
  { value: -0.10, rgb: [234, 88, 12] },  // moderate decline
  { value: -0.03, rgb: [235, 193, 152] },
  { value: 0.0, rgb: [228, 226, 220] },  // little change
  { value: 0.03, rgb: [167, 224, 179] },
  { value: 0.10, rgb: [34, 165, 89] },   // moderate gain
  { value: 0.25, rgb: [16, 108, 56] },   // strong gain
];

export function deltaNdviColorRgb(delta: number): Rgb {
  if (delta <= DELTA_STOPS[0].value) return DELTA_STOPS[0].rgb;
  for (let i = 1; i < DELTA_STOPS.length; i += 1) {
    const prev = DELTA_STOPS[i - 1];
    const curr = DELTA_STOPS[i];
    if (delta <= curr.value) {
      return lerpRgb(prev.rgb, curr.rgb, (delta - prev.value) / (curr.value - prev.value));
    }
  }
  return DELTA_STOPS[DELTA_STOPS.length - 1].rgb;
}

export const NDVI_LEGEND_SWATCHES = [
  { label: '0.0–0.14 (جرداء)', color: 'rgb(217, 203, 179)' },
  { label: '0.15–0.26 (خفيف)', color: 'rgb(165, 189, 88)' },
  { label: '0.27–0.45 (متوسط)', color: 'rgb(82, 163, 77)' },
  { label: '0.46–0.65 (كثيف)', color: 'rgb(28, 126, 56)' },
  { label: '0.65+ (غابات)', color: 'rgb(14, 78, 45)' },
] as const;

export const DELTA_LEGEND_SWATCHES = [
  { label: 'تراجع كبير (-0.25)', color: 'rgb(185, 28, 28)' },
  { label: 'تراجع (-0.10)', color: 'rgb(234, 88, 12)' },
  { label: 'تغيّر طفيف (0)', color: 'rgb(228, 226, 220)' },
  { label: 'تحسّن (+0.10)', color: 'rgb(34, 165, 89)' },
  { label: 'تحسّن كبير (+0.25)', color: 'rgb(16, 108, 56)' },
] as const;
