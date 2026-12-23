import { parseHslToken } from '@/Lib/theme';
import { ATLAS_MAP, type Box } from './geometry';
import { buildCodeTable, paintCodes, readNightsRamp, type NightsManifest } from './nights';
import { NIGHT_CLASSES, type NightIsolation } from './nightsComparison';
import { RECURRENCE_CLASSES, type RecurrenceClass } from './nightsRecurrence';
import { fitNightsMap, NIGHTS_FULL_FRAME } from './nightsMap';

const { width, height, outline } = ATLAS_MAP;

const CATEGORIES = { change: NIGHT_CLASSES, recurrence: RECURRENCE_CLASSES } as const;
export type NightsRasterMode = 'radiance' | keyof typeof CATEGORIES;
export type NightsRasterIsolation = NightIsolation | RecurrenceClass;

function categoryTable(categories: readonly string[], style: CSSStyleDeclaration) {
  const table = new Uint8ClampedArray(256 * 4);
  for (const [index, category] of categories.entries()) {
    if (category === 'missing' || category === 'uncertain') continue;
    const color = parseHslToken(style.getPropertyValue(`--nights-${category.toLowerCase()}`));
    if (!color) throw new Error('Night lights category palette unavailable.');
    table.set([color.r, color.g, color.b, 255], index * 4);
  }
  return table;
}

export function createRaster(canvas: HTMLCanvasElement, manifest: NightsManifest, offsets: readonly number[], frame?: { crop: Box; style: CSSStyleDeclaration; width?: number }) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const crop = frame?.crop ?? NIGHTS_FULL_FRAME;
  const outputWidth = frame ? frame.width ?? 240 : width * dpr;
  canvas.width = Math.round(outputWidth);
  canvas.height = Math.round(outputWidth * crop.h / crop.w);
  const context = canvas.getContext('2d');
  const offscreen = document.createElement('canvas');
  const { cols, rows } = manifest.grid;
  offscreen.width = cols;
  offscreen.height = rows;
  const pixels = offscreen.getContext('2d');
  const style = frame?.style ?? getComputedStyle(canvas);
  const ramp = readNightsRamp(style);
  if (!context || !pixels || !ramp) throw new Error('Night lights renderer unavailable.');

  const border = new Path2D(outline);
  const inside = new Path2D();
  const cellWidth = width / cols;
  const cellHeight = height / rows;
  for (const offset of offsets) {
    inside.rect((offset % cols) * cellWidth, Math.floor(offset / cols) * cellHeight, cellWidth, cellHeight);
  }

  const tile = document.createElement('canvas');
  tile.width = 8;
  tile.height = 8;
  const stripes = tile.getContext('2d');
  if (!stripes) throw new Error('Night lights hatch unavailable.');
  stripes.strokeStyle = `hsl(${style.getPropertyValue('--nights-land-line')} / 0.75)`;
  stripes.lineWidth = 2;
  stripes.beginPath();
  stripes.moveTo(-2, 2);
  stripes.lineTo(2, -2);
  stripes.moveTo(-2, 10);
  stripes.lineTo(10, -2);
  stripes.moveTo(6, 10);
  stripes.lineTo(10, 6);
  stripes.stroke();
  const hatch = context.createPattern(tile, 'repeat');
  if (!hatch) throw new Error('Night lights hatch unavailable.');

  const dots = document.createElement('canvas');
  dots.width = 3;
  dots.height = 3;
  const dotContext = dots.getContext('2d');
  if (!dotContext) throw new Error('Night lights dot texture unavailable.');
  dotContext.fillStyle = `hsl(${style.getPropertyValue('--nights-uncertain')})`;
  dotContext.fillRect(0, 0, 3, 3);
  dotContext.fillStyle = `hsl(${style.getPropertyValue('--nights-ink')})`;
  dotContext.fillRect(1, 1, 1, 1);
  const dotPattern = context.createPattern(dots, 'repeat');
  if (!dotPattern) throw new Error('Night lights dot texture unavailable.');

  const fit = fitNightsMap(crop, canvas.width, canvas.height);
  const origin = fit.toViewport(0, 0);
  context.setTransform(fit.scale, 0, 0, fit.scale, origin.x, origin.y);
  return {
    context, pixels, offscreen, image: pixels.createImageData(cols, rows),
    fit, border, inside, hatch, dotPattern, cellWidth, cellHeight, offsets,
    land: `hsl(${style.getPropertyValue('--nights-land')})`,
    outlineInk: `hsl(${style.getPropertyValue('--nights-ink')})`,
    tables: {
      radiance: buildCodeTable(ramp, manifest),
      change: categoryTable(NIGHT_CLASSES, style),
      recurrence: categoryTable(RECURRENCE_CLASSES, style),
    },
  };
}

export function paintFrame(raster: ReturnType<typeof createRaster>, codes: Uint8Array, mode: NightsRasterMode = 'radiance', isolation?: NightsRasterIsolation) {
  const { context, pixels, image, offscreen, border, inside, hatch, cellWidth, cellHeight } = raster;
  if (codes.length * 4 !== image.data.length) throw new Error('Invalid night lights frame size.');
  paintCodes(codes, raster.tables[mode], image.data);
  pixels.putImageData(image, 0, 0);

  const cols = offscreen.width;
  const categories: readonly string[] = mode === 'radiance' ? [] : CATEGORIES[mode];
  const missingClass = categories.indexOf('missing');
  const uncertain = categories.indexOf('uncertain');
  const chosen = isolation ? categories.indexOf(isolation) : -1;
  const missing = new Path2D();
  for (const i of raster.offsets) {
    if (codes[i] !== 255 && codes[i] !== missingClass) continue;
    missing.rect((i % cols) * cellWidth, Math.floor(i / cols) * cellHeight, cellWidth, cellHeight);
  }

  context.save();
  context.resetTransform();
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
  context.save();
  context.clip(border);
  context.fillStyle = raster.land;
  context.fillRect(0, 0, width, height);
  context.clip(inside);
  context.fillStyle = hatch;
  context.fill(missing);
  context.imageSmoothingEnabled = false;
  context.drawImage(offscreen, 0, 0, width, height);

  if (categories.length) {
    for (const i of raster.offsets) {
      const category = codes[i];
      if (category !== uncertain && (chosen < 0 || category === 255)) continue;
      const x = (i % cols) * cellWidth;
      const y = Math.floor(i / cols) * cellHeight;
      if (category === uncertain) {
        context.fillStyle = raster.dotPattern;
        context.fillRect(x, y, cellWidth, cellHeight);
      }
      if (chosen < 0) continue;
      if (category === chosen) {
        context.lineWidth = 0.9;
        context.strokeStyle = raster.outlineInk;
        context.strokeRect(x, y, cellWidth, cellHeight);
      } else {
        context.fillStyle = raster.land;
        context.globalAlpha = 0.8;
        context.fillRect(x, y, cellWidth, cellHeight);
        context.globalAlpha = 1;
      }
    }
  }
  context.restore();
}

let thumbnailSea: Path2D | undefined;
let thumbnailLines: Path2D | undefined;

export function paintThumbnail(raster: ReturnType<typeof createRaster>, codes: Uint8Array, style: CSSStyleDeclaration, governorate?: Path2D) {
  paintFrame(raster, codes);
  const { context, border } = raster;
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = `hsl(${style.getPropertyValue('--nights-sea')})`;
  context.fill(thumbnailSea ??= new Path2D(ATLAS_MAP.sea));
  context.fillStyle = `hsl(${style.getPropertyValue('--nights-bg')})`;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'source-over';
  context.strokeStyle = `hsl(${style.getPropertyValue('--nights-land-line')})`;
  context.lineWidth = 2;
  context.stroke(thumbnailLines ??= new Path2D(ATLAS_MAP.governorateLines));
  context.stroke(border);
  if (governorate) {
    context.strokeStyle = raster.land;
    context.lineWidth = 4;
    context.stroke(governorate);
    context.strokeStyle = raster.outlineInk;
    context.lineWidth = 2;
    context.stroke(governorate);
  }
}
