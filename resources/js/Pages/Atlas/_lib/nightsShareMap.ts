import { ATLAS_MAP, GOVERNORATE_SHAPES, type Box } from './geometry';
import type { NightsManifest } from './nights';
import type { NightsSelection } from './nightsComparison';
import { nightsFocusCrop, nightsLocators } from './nightsMap';
import { createRaster, paintFrame } from './nightsRaster';

export function paintNightsShareMap({ manifest, selection, crop, codes, reference, offsets, nameLimit, style }: {
  manifest: NightsManifest;
  selection: NightsSelection;
  crop: Box;
  codes: Uint8Array;
  reference?: Uint8Array;
  offsets: readonly number[];
  nameLimit: number;
  style: CSSStyleDeclaration;
}) {
  const focus = nightsFocusCrop(crop, selection.gov);
  const canvas = document.createElement('canvas');
  const raster = createRaster(canvas, manifest, offsets, { crop: focus, style, width: 1200 });
  const { context } = raster;
  const { x, y, w, h } = focus;
  const { width, height } = canvas;
  const pixel = 1 / raster.fit.scale;
  const split = 1 - selection.split / 100;
  const divider = raster.fit.viewport.x + raster.fit.viewport.w * split;
  const ink = (token: string, alpha = 1) => `hsl(${style.getPropertyValue(`--nights-${token}`)} / ${alpha})`;

  paintFrame(raster, codes, selection.view === 'change' || selection.view === 'recurrence' ? selection.view : 'radiance');
  if (reference) {
    const layer = document.createElement('canvas');
    paintFrame(createRaster(layer, manifest, offsets, { crop: focus, style, width }), reference);
    context.save();
    context.resetTransform();
    context.beginPath();
    context.rect(divider, 0, width - divider, height);
    context.clip();
    context.drawImage(layer, 0, 0);
    context.restore();
  }

  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = ink('sea');
  context.fill(new Path2D(ATLAS_MAP.sea));
  context.fillStyle = ink('surface');
  context.fillRect(x, y, w, h);
  context.globalCompositeOperation = 'source-over';

  function stroke(path: string, color: string, weight: number) {
    context.strokeStyle = color;
    context.lineWidth = weight * pixel;
    context.lineJoin = 'round';
    context.stroke(new Path2D(path));
  }

  stroke(ATLAS_MAP.governorateLines, ink('land-line', 0.55), 1.8);
  stroke(ATLAS_MAP.outline, ink('outline', 0.85), 3);
  const shape = selection.gov && GOVERNORATE_SHAPES.get(selection.gov)?.d;
  if (shape) {
    stroke(shape, ink('bg'), 9);
    stroke(shape, ink('accent'), 5);
  }

  if (nameLimit) {
    context.resetTransform();
    context.font = '500 32px "IBM Plex Sans Arabic"';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = ink('ink');
    for (const { anchor, label, leader, nameAr } of nightsLocators(raster.fit, 32, (name) => context.measureText(name).width, {
      gov: selection.gov, divider: reference ? split : undefined, limit: nameLimit,
    })) {
      context.strokeStyle = ink('muted');
      context.lineWidth = 2;
      context.stroke(new Path2D(`M${anchor.x},${anchor.y}L${leader.x},${leader.y}`));
      context.beginPath();
      context.arc(anchor.x, anchor.y, 4, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = ink('bg');
      context.lineWidth = 6;
      context.strokeText(nameAr, label.x, label.y);
      context.fillText(nameAr, label.x, label.y);
    }
  }

  if (reference && selection.split > 0 && selection.split < 100) {
    context.resetTransform();
    context.fillStyle = ink('bg');
    context.fillRect(divider - 3, 0, 6, height);
    context.fillStyle = ink('ink');
    context.fillRect(divider - 1, 0, 2, height);
  }

  const image = canvas.toDataURL('image/png');
  if (image === 'data:,') throw new Error('Night lights image encoding failed.');
  return image;
}
