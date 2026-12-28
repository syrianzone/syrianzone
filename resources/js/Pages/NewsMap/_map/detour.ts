import type { Detour, LngLat, Side, Way } from '@/Domain/newsMap/types';
import { easeOut, type Core } from './core';

/**
 * A closed junction and the ways around it. The authority announces only the
 * closure; the ways around were computed from the map's streets beforehand.
 */
const TURN = 6;

/** The ways to show: all of them in turn, or those from the side the reader pressed. */
export const waysFrom = (detour: Detour, side: Side | null): Way[] => detour.ways.filter((way) => side === null || way.from === side);

export function wayNow(detour: Detour, side: Side | null, t: number, still: boolean): Way {
  const ways = waysFrom(detour, side);
  return ways[still || t >= 60 || t < 0 ? 0 : Math.floor(t / TURN) % ways.length];
}

/** Draws a line up to a share of its length and gives back where the pen stopped. */
function track(core: Core, line: readonly LngLat[], share: number, style: string, width: number, dash: number[] = []) {
  const { g } = core;
  const points = line.map((point) => core.at(point));
  let total = 0;
  const lengths = points.map((point, i) => (total += i ? Math.hypot(point.x - points[i - 1].x, point.y - points[i - 1].y) : 0));
  const until = share * total;
  let end = { x: points[0].x, y: points[0].y };
  g.beginPath();
  g.moveTo(end.x, end.y);
  for (let i = 1; i < points.length; i++) {
    const part = lengths[i] <= until ? 1 : (until - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    end = { x: points[i - 1].x + (points[i].x - points[i - 1].x) * part, y: points[i - 1].y + (points[i].y - points[i - 1].y) * part };
    g.lineTo(end.x, end.y);
    if (part < 1) break;
  }
  g.setLineDash(dash);
  g.strokeStyle = style;
  g.lineWidth = width;
  g.stroke();
  g.setLineDash([]);
  return end;
}

/** One way at a time: the usual way in broken red, then the way around it drawn from its start. */
export function paintDetour(core: Core, detour: Detour, side: Side | null, t: number, still: boolean) {
  const { g, look, small } = core;
  const rest = still || t >= 60;
  const way = wayNow(detour, side, t, still);
  const shown = rest ? 1 : easeOut((Math.max(0, t) % TURN) / 3.2);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  track(core, way.before, 1, `rgba(${look.red},.75)`, 3, [2, 8]);
  track(core, way.now, shown, `rgba(${look.gold},.22)`, 15);
  const end = track(core, way.now, shown, `rgb(${look.gold})`, 4.5);
  if (shown < 1) core.glow(end.x, end.y, 24, look.gold, 0.9);
  for (const { side: name, at } of detour.sides) {
    const point = core.at(way.from === name ? way.now[0] : way.to === name ? way.now[way.now.length - 1] : at);
    const on = way.from === name || (way.to === name && shown === 1);
    g.beginPath();
    g.arc(point.x, point.y, on ? 8 : 6, 0, 7);
    g.fillStyle = way.to === name && on ? `rgb(${look.gold})` : look.need;
    g.fill();
    g.strokeStyle = on ? `rgb(${look.gold})` : look.dim;
    g.lineWidth = on ? 3 : 2;
    g.stroke();
  }
  const center = core.at(detour.at);
  core.barrier(center.x, center.y, small ? 12 : 15, still);
}

/** The end of the junction under a press, if it is close enough. */
export function sideAt(core: Core, detour: Detour, x: number, y: number): Side | null {
  const nearest = detour.sides
    .map(({ side, at }) => ({ side, distance: Math.hypot(core.at(at).x - x, core.at(at).y - y) }))
    .sort((a, b) => a.distance - b.distance)[0];
  return nearest && nearest.distance <= 34 ? nearest.side : null;
}
