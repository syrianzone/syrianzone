import maplibregl from 'maplibre-gl';
import type { LngLat, Story } from '@/Domain/newsMap/types';
import { easeOut, type Core } from './core';
import type { Ground } from './prepare';

/** One story, drawn on its real place. `t` is the seconds since the camera arrived. */

/** Stories about a building: it stands at the place, and its windows light one after another. */
export const BUILDINGS = new Set(['school', 'uni', 'health', 'bread', 'gate', 'cross', 'office', 'garden', 'market', 'work', 'consul']);
/** What runs through the streets when it comes back. */
export const FLOWS = new Set(['water', 'light', 'sewage', 'fuel', 'river', 'phone', 'bus']);

type Point = [number, number];

const PLANE = () => new Path2D('M15 0C15-1.6 12-2 9-2L4-2-3-12-6-12-2.6-2-9-2-11.5-5.4-13.6-5.4-12.3 0-13.6 5.4-11.5 5.4-9 2-2.6 2-6 12-3 12 4 2 9 2C12 2 15 1.6 15 0Z');
let plane: Path2D | null = null;

export function drawPlane(g: CanvasRenderingContext2D, color: string) {
  plane ??= PLANE();
  g.fillStyle = color;
  g.fill(plane);
}

export function paintStory(core: Core, story: Story, ground: Ground, t: number, still: boolean) {
  const { g, look, small, width, height } = core;
  const { net } = ground;
  const to = (point: LngLat): Point => {
    const { x, y } = core.at(point);
    return [x, y];
  };
  const arrived = still ? 1 : easeOut(t / 3.4);
  const front = arrived * ground.reach;
  const stopped = story.mark === 'stopped';
  const started = story.mark === 'started';
  const needed = story.mark === 'needed';
  const tone = core.tone(story.mark);
  const pulse = still ? 0.8 : 0.72 + 0.28 * Math.sin(t * 2.4);
  const flows = FLOWS.has(story.thing) || story.thing === 'road' || story.thing === 'home' || ground.lit.length > 0 || ground.lamps.length > 0 || (story.thing === 'consul' && story.mark === 'open');
  const outline = (ring: LngLat[]) => {
    g.beginPath();
    core.trace(ring);
    g.closePath();
  };
  const disc = (x: number, y: number, r: number) => {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (story.road) {
    paintRoad(core, story, arrived);
    return;
  }
  if (ground.runways.length > 0) {
    paintAirport(core, ground, story, t, arrived, still);
    return;
  }
  if (ground.water.length > 0) {
    paintWater(core, ground, story, t, arrived, still);
    return;
  }

  if (flows && ground.cleared.length === 0) {
    const [near, far, edge, wide] = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (const [a, b, size] of net.pieces) {
      const distance = net.far[a];
      if (distance > front || distance > ground.reach) break;
      const [p, q] = [to(net.points[a]), to(net.points[b])];
      if ((p[0] < 0 && q[0] < 0) || (p[0] > width && q[0] > width) || (p[1] < 0 && q[1] < 0) || (p[1] > height && q[1] > height)) continue;
      const path = arrived < 1 && distance > front - 170 ? edge : distance < ground.reach * 0.55 ? near : far;
      path.moveTo(...p);
      path.lineTo(...q);
      if (size === 2 && path !== edge && story.thing === 'road') {
        wide.moveTo(...p);
        wide.lineTo(...q);
      }
    }
    const strength = ground.lamps.length > 0 ? 0.35 : 1;
    const stroke = (path: Path2D, style: string, lineWidth: number) => {
      g.strokeStyle = style;
      g.lineWidth = lineWidth;
      g.stroke(path);
    };
    g.setLineDash(started || needed ? [7, 8] : []);
    if (!started && !needed) for (const path of [near, far]) stroke(path, `rgba(${tone},${0.13 * strength})`, 9);
    stroke(near, `rgba(${tone},${0.85 * strength})`, 2.4);
    stroke(far, `rgba(${tone},${0.5 * strength})`, 1.9);
    stroke(wide, `rgba(${tone},.95)`, 6);
    g.lineCap = 'butt';
    g.setLineDash([]);
    stroke(edge, look.hot, 3.4);
  }

  const size = Math.min(1, Math.max(0.3, (core.map.getZoom() - 12.6) / 2.6));
  for (const home of ground.lit) {
    if (home.far > front) break;
    const [x, y] = to(home.center);
    const fresh = still ? 0 : Math.max(0, 1 - (front - home.far) / 220);
    outline(home.outline);
    if (started || needed) {
      g.strokeStyle = `rgba(${tone},${needed ? pulse : 0.95})`;
      g.lineWidth = 1.5;
      g.stroke();
    } else if (stopped) {
      g.fillStyle = look.shut;
      g.fill();
      g.strokeStyle = `rgba(${tone},.9)`;
      g.lineWidth = 1.3;
      g.stroke();
    } else {
      core.glow(x, y, (11 + fresh * 18) * size * (0.55 + 0.45 * home.light), tone, (0.24 * size + fresh * 0.55) * home.light);
      outline(home.outline);
      g.fillStyle = fresh > 0.3 ? look.homeNew : look.home;
      g.fill();
    }
  }

  for (const lamp of ground.lamps) {
    if (lamp.far > front) break;
    const [x, y] = to(lamp.center);
    const fresh = still ? 0 : Math.max(0, 1 - (front - lamp.far) / 160);
    if (started) {
      g.strokeStyle = `rgb(${tone})`;
      g.lineWidth = 1.6;
      disc(x, y - 13, 3);
      g.stroke();
    } else {
      core.glow(x, y, (26 + fresh * 16) * Math.max(0.55, size), tone, 0.5);
      core.glow(x, y - 13, 9 + fresh * 9, look.spark, 0.95);
    }
    g.strokeStyle = look.post;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - 12);
    g.stroke();
    g.fillStyle = look.bulb;
    disc(x, y - 13, started ? 1.2 : 2.2);
    g.fill();
  }

  for (const { way, delay } of ground.walkers) {
    const along = still ? 0.15 + 0.8 * delay : Math.min(1, Math.max(0, (t - delay * 2.4) / 3));
    if (along <= 0 || (along >= 1 && !still)) continue;
    const [x, y] = to(way[Math.min(way.length - 1, Math.floor(along * (way.length - 1)))]);
    core.glow(x, y, 6, look.gold, 0.5);
    g.fillStyle = look.bulb;
    disc(x, y, 2.1);
    g.fill();
  }

  ground.trees.forEach((tree, i) => {
    const grown = still ? 1 : easeOut((t - (i / ground.trees.length) * 2.8) / 0.6);
    if (grown <= 0) return;
    const [x, y] = to(tree.center);
    const h = (12 + (i % 4) * 1.6) * grown;
    g.fillStyle = look.tree[started ? 1 : 0];
    g.beginPath();
    g.moveTo(x, y - h);
    g.bezierCurveTo(x + h * 0.42, y - h * 0.4, x + h * 0.3, y, x, y);
    g.bezierCurveTo(x - h * 0.3, y, x - h * 0.42, y - h * 0.4, x, y - h);
    g.fill();
  });

  ground.fields.forEach((field, i) => {
    const grown = still ? 1 : easeOut((t - (i / ground.fields.length) * 2.2) / 1.5);
    if (grown <= 0) return;
    const rows = field.furrows.map(([a, b]): [Point, Point] => [to(a), to(b)]);
    const last = rows.length - 1;
    const gap = Math.hypot(rows[1][0][0] - rows[0][0][0], rows[1][0][1] - rows[0][0][1]) || 4;
    const wide = Math.max(1.6, Math.min(5, gap * 0.5));
    g.globalAlpha = grown;
    g.fillStyle = look.soil;
    g.beginPath();
    g.moveTo(...rows[0][0]);
    g.lineTo(...rows[0][1]);
    g.lineTo(...rows[last][1]);
    g.lineTo(...rows[last][0]);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
    g.lineCap = 'round';
    g.strokeStyle = stopped || needed ? `rgb(${tone})` : look.tree[0];
    g.lineWidth = started || needed ? wide * 0.8 : wide;
    if (started || needed) g.setLineDash([0.1, wide * 2.1]);
    rows.forEach(([a, b], k) => {
      const drawn = Math.min(1, Math.max(0, grown * rows.length - k));
      if (!drawn) return;
      const along = (share: number): Point => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
      g.beginPath();
      g.moveTo(...along(0.03));
      g.lineTo(...along(0.03 + 0.94 * drawn));
      g.stroke();
    });
    g.setLineDash([]);
  });

  ground.cleared.forEach((home, i) => {
    const done = still ? (i % 5 < 3 ? 1 : 0) : easeOut((t - 0.4 - (i / ground.cleared.length) * 3) / 0.7);
    const [x, y] = to(home.center);
    if (done < 1) {
      const left = 1 - done;
      g.fillStyle = story.thing === 'mine' ? `rgba(${look.red},${0.9 * left})` : `rgba(${look.dust},${0.95 * left})`;
      for (let k = 0; k < 5; k++) {
        const angle = k * 1.7 + i;
        const r = 2 + k * 1.3;
        g.fillRect(x + Math.cos(angle) * r * 1.5 - 2, y + Math.sin(angle) * r - done * 8 - 2, 4.4 * left + 1, 3.6 * left + 1);
      }
    }
    if (done > 0) {
      outline(home.outline);
      g.strokeStyle = `rgba(${look.gold},${done})`;
      g.lineWidth = 1.5;
      g.stroke();
    }
  });

  // A building stands at the place; everything else gets its icon there, so water never looks like light.
  const [x, y] = to(ground.center);
  const empty = !flows && ground.trees.length === 0 && ground.fields.length === 0 && ground.cleared.length === 0 && story.thing !== 'farm';
  if (BUILDINGS.has(story.thing) || empty) paintHouse(core, x, y, story, still ? 1 : easeOut((t - 0.2) / 1.6), pulse);
  else {
    const r = (small ? 14 : 19) * (still ? 1 : easeOut(t / 0.6));
    if (r > 3) core.sign(x, y, r, story.thing, story.mark);
  }
}

function paintRoad(core: Core, story: Story, arrived: number) {
  const { g, look } = core;
  const tone = core.tone(story.mark);
  const started = story.mark === 'started';
  const line = story.road!.line.map((point) => core.at(point));
  let total = 0;
  const lengths = line.map((point, i) => (total += i ? Math.hypot(point.x - line[i - 1].x, point.y - line[i - 1].y) : 0));
  const until = arrived * total;
  const draw = (style: string, lineWidth: number, whole = false) => {
    g.beginPath();
    line.forEach((point, i) => {
      if (!whole && lengths[i] > until) return;
      if (i) g.lineTo(point.x, point.y);
      else g.moveTo(point.x, point.y);
    });
    g.strokeStyle = style;
    g.lineWidth = lineWidth;
    g.stroke();
  };
  if (story.steps[0].mark === 'started' && !started) {
    // It was under way first.
    g.setLineDash([10, 9]);
    draw(`rgba(${look.gold},.75)`, 3, true);
  }
  g.setLineDash(started ? [10, 9] : []);
  if (!started) draw(`rgba(${tone},.2)`, 15);
  draw(`rgb(${tone})`, 4.5);
  g.setLineDash([]);
  const next = lengths.findIndex((length) => length > until);
  if (arrived < 1 && next > 0) core.glow(line[next - 1].x, line[next - 1].y, 26, tone, 0.9);
}

function paintAirport(core: Core, ground: Ground, story: Story, t: number, arrived: number, still: boolean) {
  const { g, look } = core;
  const tone = core.tone(story.mark);
  const started = story.mark === 'started';
  for (const strip of ground.strips) {
    g.beginPath();
    core.trace(strip.line);
    g.setLineDash(started ? [6, 6] : []);
    g.strokeStyle = strip.runway ? `rgba(${tone},${0.2 * arrived})` : `rgba(${look.taxi},${0.5 * arrived})`;
    g.lineWidth = strip.runway ? 15 : 1.6;
    g.stroke();
    g.setLineDash([]);
  }
  ground.runways.forEach((runway, index) => {
    const [a, b] = runway.map((point) => core.at(point));
    const lights = Math.max(12, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 11));
    for (let i = 0; i <= lights; i++) {
      if (i / lights > arrived) break;
      const x = a.x + ((b.x - a.x) * i) / lights;
      const y = a.y + ((b.y - a.y) * i) / lights;
      if (!started) core.glow(x, y, 13, tone, 0.5);
      g.fillStyle = started ? `rgb(${tone})` : look.bulb;
      g.beginPath();
      g.arc(x, y, started ? 1.7 : 2.5, 0, 7);
      g.fill();
    }
    if (index || story.mark !== 'open') return;
    const along = still ? 0.72 : ((t - 2.2) % 7) / 3.6;
    if (along <= 0 || along >= 1.25) return;
    const run = along * along;
    const x = a.x + (b.x - a.x) * run;
    const y = a.y + (b.y - a.y) * run;
    const height = Math.max(0, run - 0.62) * 150;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const alpha = Math.min(1, (1.25 - along) * 4);
    g.save();
    g.globalAlpha = alpha * 0.35;
    g.translate(x, y);
    g.rotate(angle);
    drawPlane(g, 'rgb(5,6,15)');
    g.restore();
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y - height);
    g.rotate(angle);
    g.scale(1 + height / 130, 1 + height / 130);
    drawPlane(g, look.plane);
    g.restore();
  });
}

function paintWater(core: Core, ground: Ground, story: Story, t: number, arrived: number, still: boolean) {
  const { g, look, width, height, small } = core;
  const center = core.at(ground.center);
  const reach = Math.hypot(width, height) * 0.75;
  const water = new Path2D();
  for (const polygon of ground.water) {
    for (const ring of polygon) {
      ring.forEach((point, i) => {
        const { x, y } = core.at(point);
        if (i) water.lineTo(x, y);
        else water.moveTo(x, y);
      });
      water.closePath();
    }
  }
  const color = story.mark === 'stopped' ? look.red : look.pool;
  const light = g.createRadialGradient(center.x, center.y, 0, center.x, center.y, Math.max(1, reach * arrived));
  light.addColorStop(0, `rgba(${color},.85)`);
  light.addColorStop(0.75, `rgba(${color},.42)`);
  light.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = light;
  g.fill(water);
  g.save();
  g.clip(water);
  for (let i = 0; i < 5; i++) {
    const spread = still ? (i + 0.5) / 5 : (t * 0.16 + i / 5) % 1;
    g.strokeStyle = `rgba(${look.wave},${0.42 * (1 - spread) * arrived})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(center.x, center.y, spread * reach * 0.8 * arrived, 0, 7);
    g.stroke();
  }
  g.restore();
  core.badge(center.x, center.y, small ? 15 : 20, story.thing, core.tone(story.mark));
}

const WIDTHS: Record<string, number> = { uni: 3.4, health: 3, school: 3.2, market: 3.4, gate: 3.6, cross: 3.6 };
const STOREYS: Record<string, number> = { health: 4, uni: 3, school: 2, office: 3, work: 3 };

/** A public building in the drawn style of the city; its windows light one after another. */
export function paintHouse(core: Core, x: number, y: number, story: Story, built: number, pulse: number) {
  const { g, look } = core;
  const tone = core.tone(story.mark);
  const hollow = story.mark === 'started' || story.mark === 'needed';
  const stopped = story.mark === 'stopped';
  const wide = WIDTHS[story.thing] ?? 2.6;
  const storeys = STOREYS[story.thing] ?? 2;
  const deep = 2;
  const unit = 17;
  const [left, back] = [-wide / 2, -deep / 2];
  const height = storeys * 0.95 * Math.max(0.02, Math.min(1, built * 1.5));
  const at = (a: number, b: number, z: number): Point => [x + (a - b) * 0.866 * unit, y + (a + b) * 0.5 * unit - z * unit];
  const face = (corners: Point[], fill: string, stroke?: string) => {
    g.beginPath();
    corners.forEach((corner, i) => (i ? g.lineTo(...corner) : g.moveTo(...corner)));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (!stroke) return;
    g.strokeStyle = stroke;
    g.lineWidth = 1.2;
    g.setLineDash(hollow ? [4, 3] : []);
    g.stroke();
    g.setLineDash([]);
  };
  core.glow(x, y, 150 * built, tone, stopped ? 0.22 : hollow ? 0.2 * pulse : 0.42);
  const edge = `rgba(${tone},.95)`;
  const walls = hollow || stopped ? look.off : look.lit;
  face([at(left, back + deep, 0), at(left + wide, back + deep, 0), at(left + wide, back + deep, height), at(left, back + deep, height)], walls[0], edge);
  face([at(left + wide, back + deep, 0), at(left + wide, back, 0), at(left + wide, back, height), at(left + wide, back + deep, height)], walls[1], edge);
  face([at(left, back, height), at(left + wide, back, height), at(left + wide, back + deep, height), at(left, back + deep, height)], walls[2], edge);

  const front = Math.round(wide / 0.72);
  const side = 3;
  const windows = storeys * (front + side);
  if (built > 0.6) {
    let count = 0;
    for (let floor = 0; floor < storeys; floor++) {
      const [z, top] = [floor * 0.95 + 0.3, floor * 0.95 + 0.72];
      for (let k = 0; k < front + side; k++) {
        const lit = !stopped && !hollow && count++ / windows < (built - 0.6) / 0.4;
        const color = lit ? look.lit[3] : stopped ? look.dark : look.off[3];
        if (k < front) {
          const w = wide / front;
          const a = left + w * (k + 0.28);
          face([at(a, back + deep, z), at(a + w * 0.46, back + deep, z), at(a + w * 0.46, back + deep, top), at(a, back + deep, top)], color);
        } else {
          const w = deep / side;
          const b = back + w * (k - front + 0.28);
          face([at(left + wide, b, z), at(left + wide, b + w * 0.46, z), at(left + wide, b + w * 0.46, top), at(left + wide, b, top)], color);
        }
      }
    }
  }
  const [mx, my] = at(0, 0, height);
  g.globalAlpha = Math.min(1, built * 1.4);
  g.strokeStyle = edge;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(mx, my);
  g.lineTo(mx, my - 20);
  g.stroke();
  core.badge(mx, my - 37, 17, story.thing, tone);
  g.globalAlpha = 1;
}

export function shapeBounds(core: Core, id: string): maplibregl.LngLatBounds {
  const bounds = new maplibregl.LngLatBounds();
  for (const ring of core.shapes?.[id] ?? []) for (const point of ring) bounds.extend(point);
  return bounds;
}

/** News that names only its governorate: the whole governorate, never a guessed point in it. */
export function paintGovernorates(core: Core, story: Story, t: number) {
  const { g, small } = core;
  const shown = core.still ? 1 : easeOut(t / 1.8);
  const tone = core.tone(story.mark);
  const ids = story.places.flatMap((place) => place.governorate ?? []);
  g.beginPath();
  for (const id of ids) for (const ring of core.shapes?.[id] ?? []) core.trace(ring);
  g.fillStyle = `rgba(${tone},${0.15 * shown})`;
  g.fill();
  g.strokeStyle = `rgba(${tone},${shown})`;
  g.lineWidth = 2.4;
  g.setLineDash(story.mark === 'open' ? [] : [8, 7]);
  g.stroke();
  g.setLineDash([]);
  const middles = ids.map((id) => core.at(shapeBounds(core, id).getCenter().toArray()));
  if (ids.length === 1) {
    paintHouse(core, middles[0].x, middles[0].y, story, shown, 1);
    return;
  }
  g.globalAlpha = shown;
  for (const { x, y } of middles) core.badge(x, y, small ? 15 : 21, story.thing, tone);
  g.globalAlpha = 1;
}
