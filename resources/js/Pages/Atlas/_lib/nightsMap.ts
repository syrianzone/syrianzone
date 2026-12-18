import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { ATLAS_MAP, GOVERNORATE_SHAPES, type Box } from './geometry';

const { width, height, projection } = ATLAS_MAP;
export const NIGHTS_FULL_FRAME = { x: 0, y: 0, w: width, h: height };

export function nightsNationalCrop({ left, right, top, bottom }: typeof ATLAS_MAP.outlineBounds): Box {
  const padding = 35;
  const crop = { x: left - padding, y: top - padding, w: right - left + 2 * padding, h: bottom - top + 2 * padding };
  return crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= width && crop.y + crop.h <= height
    ? crop : NIGHTS_FULL_FRAME;
}

export const NIGHTS_NATIONAL_CROP = nightsNationalCrop(ATLAS_MAP.outlineBounds);

/** Centred uniform fit in viewport pixels, with an inverse in Atlas drawing units. */
export function fitNightsMap(crop: Box, width: number, height: number) {
  const scale = Math.min(width / crop.w, height / crop.h);
  const w = crop.w * scale;
  const h = crop.h * scale;
  const x = (width - w) / 2;
  const y = (height - h) / 2;
  return {
    scale,
    viewport: { x, y, w, h },
    toViewport: (drawingX: number, drawingY: number) => ({
      x: x + (drawingX - crop.x) * scale, y: y + (drawingY - crop.y) * scale,
    }),
    toDrawing: (viewportX: number, viewportY: number) => ({
      x: crop.x + (viewportX - x) / scale, y: crop.y + (viewportY - y) / scale,
    }),
  };
}

export function nightsFocusCrop(national: Box, gov?: string): Box {
  const focus = gov && GOVERNORATE_SHAPES.get(gov)?.focus;
  if (!focus) return national;
  const zoom = Math.max(1, Math.min(3, national.w / (focus.w * 1.25), national.h / (focus.h * 1.25)));
  const w = national.w / zoom;
  const h = national.h / zoom;
  return {
    x: Math.max(national.x, Math.min(national.x + national.w - w, focus.x + (focus.w - w) / 2)),
    y: Math.max(national.y, Math.min(national.y + national.h - h, focus.y + (focus.h - h) / 2)),
    w,
    h,
  };
}

export const NIGHTS_ANCHORS = [
  { id: 'aleppo', dx: -1, dy: -1 },
  { id: 'damascus', dx: 1, dy: 1 },
  { id: 'deir-ez-zor', dx: 1, dy: 1 },
  { id: 'homs', dx: -1, dy: 1 },
  { id: 'raqqa', dx: 0, dy: -1 },
  { id: 'hasakah', dx: 1, dy: -1 },
].map(({ id, dx, dy }) => {
  const { lat, lng, nameAr } = GOVERNORATES_BY_ID[id];
  return {
    id, dx, dy, nameAr,
    x: (lng - projection.minLon) * projection.kx * projection.scale,
    y: (projection.maxLat - lat) * projection.scale,
  };
});

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function nightsLocatorLimit(fittedWidth: number) {
  return fittedWidth >= 400 ? 6 : 3;
}

/** Place labels in viewport pixels. Month values deliberately never enter this layout. */
export function nightsLocators(fit: ReturnType<typeof fitNightsMap>, fontSize: number, measure: (text: string) => number,
  { divider, gov, limit = nightsLocatorLimit(fit.viewport.w) }: { divider?: number; gov?: string; limit?: number } = {}) {
  const pane = fit.viewport;
  const occupied: Box[] = [];
  if (divider !== undefined) {
    const dividerX = pane.x + pane.w * divider;
    const gripX = Math.max(pane.x, Math.min(pane.x + pane.w - 44, dividerX - 22));
    occupied.push({ x: gripX, y: pane.y + pane.h / 2 - 22, w: 44, h: 44 });
  }
  const mark = gov && GOVERNORATE_SHAPES.get(gov)?.label;
  if (mark) {
    const point = fit.toViewport(mark.x, mark.y);
    occupied.push({ x: point.x - 8, y: point.y - 8, w: 16, h: 16 });
  }

  const anchors = NIGHTS_ANCHORS.map((locator) => ({ ...locator, anchor: fit.toViewport(locator.x, locator.y) }));
  for (const { anchor } of anchors) occupied.push({ x: anchor.x - 5, y: anchor.y - 5, w: 10, h: 10 });
  const names = [];
  for (const { id, dx, dy, nameAr, anchor } of anchors) {
    if (names.length >= limit) break;
    if (anchor.x < pane.x + 8 || anchor.y < pane.y + 8 || anchor.x > pane.x + pane.w - 8 || anchor.y > pane.y + pane.h - 8) continue;

    const w = measure(nameAr) + 10;
    const h = Math.ceil(fontSize * 1.4) + 4;
    const candidates = [[dx, dy], [-dx, dy], [dx, -dy], [-dx, -dy], [0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const [horizontal, vertical] of candidates) {
      const x = anchor.x + horizontal * (w / 2 + 9);
      const y = anchor.y + vertical * (h / 2 + 6);
      const box = { x: x - w / 2, y: y - h / 2, w, h };
      if (box.x < pane.x + 4 || box.y < pane.y + 4 || box.x + w > pane.x + pane.w - 4 || box.y + h > pane.y + pane.h - 4 ||
          occupied.some((other) => overlaps(box, other))) continue;
      occupied.push(box);
      names.push({ id, nameAr, anchor, label: { x, y },
        leader: { x: x - horizontal * (w / 2 - 1), y: y - vertical * (h / 2 - 1) }, box });
      break;
    }
  }
  return names;
}
