/**
 * The wheel as SVG markup, drawn once for the screen, the printed sheet and the
 * exported image. It is a string because the 365 day cells are over a thousand
 * nodes that never change on their own. Only `poster` receives a visitor's
 * text, and escapes it.
 *
 * The drawing is 1000 x 1000, plus 50 above for the start arrow. Day 1 is at
 * the top and the year runs clockwise.
 */
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import {
  CATEGORIES, CATEGORY_IDS, HIJRI_MONTHS, HIJRI_STARTS, SEASON_LABELS, VIEWS, eventTokens, gregorianText, hijri,
  hijriText, isWeekend, seasonSpans, truncateChars, utc, viewRange, weekdayName, type WheelEvent, type WheelState,
} from './yearWheel';

export const WHEEL_VIEW_BOX = '0 -50 1000 1050';
export const WHEEL_FONT = 'IBM Plex Sans Arabic,Tahoma,sans-serif';
const DISPLAY = 'font-family="Beiruti,sans-serif" font-weight="800"';
const TAU = 2 * Math.PI;

const color = (token: string) => `hsl(var(${token}))`;
const degrees = (angle: number) => (angle * 180) / Math.PI;
const point = (r: number, angle: number) => `${(500 + r * Math.sin(angle)).toFixed(2)} ${(500 - r * Math.cos(angle)).toFixed(2)}`;

export function escapeXml(text: string): string {
  // Strip XML 1.0 disallowed control characters (e.g. NUL) so serialized SVG stays well-formed.
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** A ring segment between two radii and two angles. */
function segment(r0: number, r1: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${point(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${point(r1, a1)}L${point(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${point(r0, a0)}Z`;
}

export function angleOf(day: number, [from, to]: [number, number]): number {
  return ((day - from) / (to - from + 1)) * TAU;
}

/** The outline of one day's cell. */
export function dayPath(day: number, range: [number, number], outer = 494): string {
  return segment(405, outer, angleOf(day, range), angleOf(day + 1, range));
}

/** The day under a point given in fractions of the drawing's width, from its top left corner. */
export function dayAtPoint(x: number, y: number, [from, to]: [number, number]): number | null {
  const dx = x * 1000 - 500;
  const dy = y * 1000 - 550;
  const distance = Math.hypot(dx, dy);
  if (distance < 211 || distance > 500) return null;
  const turn = (Math.atan2(dx, -dy) + TAU) % TAU;
  return from + Math.min(to - from, Math.floor((turn / TAU) * (to - from + 1)));
}

export function wheelMarkup(state: WheelState, events: WheelEvent[], options: { ramadan: boolean; paper?: boolean }): string {
  const range = viewRange(state.v);
  const [from, to] = range;
  const { off } = state;
  const at = (day: number) => angleOf(day, range);
  const gap = `stroke="${color('--card')}" stroke-width="2"`;
  const fillRing = (r0: number, r1: number, d0: number, d1: number, token: string, extra = '') =>
    `<path d="${segment(r0, r1, at(d0), at(d1))}" fill="${color(token)}" ${extra}/>`;
  const tick = (r0: number, r1: number, day: number, token: string, width: number) =>
    `<path d="M${point(r0, at(day))}L${point(r1, at(day))}" stroke="${color(token)}" stroke-width="${width}"/>`;
  /** Text along the ring, turned over in the bottom half so it stays upright. */
  const along = (text: string, r: number, angle: number, size: number, token: string, room: number) => {
    const turn = degrees(angle);
    const fit = Math.min(size, room / (text.length * 0.5));
    return `<text transform="translate(${point(r, angle)})rotate(${turn > 90 && turn < 270 ? turn + 180 : turn})" font-size="${fit.toFixed(1)}" fill="${color(token)}" dy=".34em">${text}</text>`;
  };
  /** Text along the radius, readable on both sides. */
  const spoke = (text: string | number, r: number, angle: number, size: number, token: string, bold = false) => {
    const turn = degrees(angle) - 90;
    return `<text transform="translate(${point(r, angle)})rotate(${angle > Math.PI ? turn + 180 : turn})" font-size="${size}" fill="${color(token)}" dy=".34em"${bold ? ' font-weight="700"' : ''}>${text}</text>`;
  };

  let out = `<circle cx="500" cy="500" r="494" fill="${color('--card')}"/><circle cx="500" cy="500" r="387" fill="none" stroke="${color('--muted')}" stroke-width="30"/><circle cx="500" cy="500" r="353" fill="none" stroke="${color('--muted')}" stroke-width="26"/>`;

  // Days: weekday, Gregorian and Hijri number. A holiday colours the whole cell.
  const closed = new Map<number, 'o' | 'b'>();
  for (const e of events) {
    if (e.category !== 'o' && e.category !== 'b') continue;
    for (let d = e.start; d <= e.end; d++) if (closed.get(d) !== 'o') closed.set(d, e.category);
  }
  for (let d = from; d <= to; d++) {
    const kind = closed.get(d);
    const fill = kind ? CATEGORIES[kind].fill : isWeekend(d) ? '--muted' : null;
    const text = kind ? CATEGORIES[kind].text : '--foreground';
    const middle = at(d + 0.5);
    const h = hijri(d, off);
    if (fill) out += fillRing(405, 494, d, d + 1, fill);
    out += spoke(weekdayName(d), 471, middle, 7.2, text)
      + spoke(utc(d).getUTCDate(), 437, middle, 8, text, true)
      + spoke(h.day, 416, middle, 7.4, kind ? text : '--primary', true);
    if (d > from && h.day === 1) out += tick(405, 427, d, '--primary', 1.4);
  }

  for (let d = from; d <= to;) {
    const u = utc(d);
    const next = Math.min(to + 1, Date.UTC(u.getUTCFullYear(), u.getUTCMonth() + 1, 1) / 86_400_000);
    out += fillRing(294, 336, d, next, `--yw-g${u.getUTCMonth()}`, gap)
      + along(SYRIAN_MONTHS_AR[u.getUTCMonth()], 315, at((d + next) / 2), 23, '--yw-on-g', 140)
      + tick(427, 494, d, '--foreground', 1.6);
    d = next;
  }
  for (let d = from; d <= to;) {
    const h = hijri(d, off);
    const next = Math.min(to + 1, HIJRI_STARTS[h.at + 1] + off);
    const ramadan = h.month === 8 && options.ramadan;
    out += fillRing(250, 291, d, next, ramadan ? '--primary' : `--yw-m${h.month}`, gap);
    if (next - d > 9) {
      out += along(HIJRI_MONTHS[h.month], 270, at((d + next) / 2), 19, ramadan ? '--primary-foreground' : '--yw-on-m', (next - d) * 3.9);
    }
    d = next;
  }
  for (const [first, after, season] of seasonSpans(from, to)) {
    out += fillRing(211, 247, first, after, `--yw-${season}`, gap);
    if (after - first > 15) out += along(SEASON_LABELS[season], 230, at((first + after) / 2), 18, '--foreground', 110);
  }

  // Dates: the true span on the ring, then numbered markers nudged apart where they would touch.
  for (const ring of [
    { personal: false, r: 387, half: 15, marker: 11.5 },
    { personal: true, r: 353, half: 13, marker: 10.5 },
  ]) {
    const marks = events
      .filter((e) => (e.category === 'p') === ring.personal)
      .map((event) => {
        const start = Math.max(event.start, from);
        const after = Math.min(event.end, to) + 1;
        return { event, start, after, angle: at((start + after) / 2) };
      })
      .sort((a, b) => a.angle - b.angle);
    for (const m of marks) out += fillRing(ring.r - ring.half, ring.r + ring.half, m.start, m.after, eventTokens(m.event).fill);
    const room = Math.min((2 * ring.marker + 1.5) / ring.r, TAU / Math.max(1, marks.length));
    for (let pass = 0; pass < 300 && marks.length > 1; pass++) {
      let moved = false;
      marks.forEach((m, i) => {
        const last = i === marks.length - 1;
        const other = marks[last ? 0 : i + 1];
        const distance = other.angle + (last ? TAU : 0) - m.angle;
        if (distance < room - 1e-4) {
          m.angle -= (room - distance) / 2;
          other.angle += (room - distance) / 2;
          moved = true;
        }
      });
      if (!moved) break;
    }
    for (const m of marks) {
      const [x, y] = point(ring.r, m.angle).split(' ');
      const { fill, text } = eventTokens(m.event);
      out += `<circle cx="${x}" cy="${y}" r="${ring.marker}" fill="${color(fill)}" stroke="${color('--card')}" stroke-width="1.5"/><text x="${x}" y="${y}" dy=".35em" font-size="${m.event.no > 99 ? 9 : 12}" font-weight="700" fill="${color(text)}">${m.event.no}</text>`;
    }
  }
  out += `<circle cx="500" cy="500" r="494" fill="none" stroke="${color('--foreground')}" stroke-width="2.5"/><circle cx="500" cy="500" r="405" fill="none" stroke="${color('--border')}"/>`;

  // Where the year starts, and which way to read it.
  out += `<path d="M500 3L486 -24H514Z" fill="${color('--foreground')}"/><text x="474" y="-8" font-size="21" font-weight="700" text-anchor="start" fill="${color('--foreground')}">البداية: ${gregorianText(from)}</text>`
    + `<path d="M${point(516, 0.07)}A516 516 0 0 1 ${point(516, 0.385)}" fill="none" stroke="${color('--primary')}" stroke-width="5" stroke-linecap="round"/><path transform="translate(${point(516, 0.4)})rotate(${degrees(0.4)})" d="M14 0L-8 -12V12Z" fill="${color('--primary')}"/><text transform="translate(${point(534, 0.225)})rotate(${degrees(0.225)})" font-size="20" font-weight="700" fill="${color('--primary')}">اتجاه القراءة</text>`;

  // Centre: open circular dial with subtle inner hairline; screen adds the chosen day below the saffron node divider.
  out += `<circle cx="500" cy="500" r="198" fill="none" stroke="${color('--border')}" stroke-width="1"/>`;
  const [titleY, hijriY] = options.paper ? [502, 558] : [434, 474];
  out += `<text x="500" y="${titleY}" font-size="${state.v === 'y' ? 96 : 62}" fill="${color('--foreground')}" ${DISPLAY}>${VIEWS[state.v].title}</text>`
    + `<text x="500" y="${hijriY}" font-size="28" font-weight="700" fill="${color('--primary')}">${hijri(from, off).year} – ${hijri(to, off).year} هـ</text>`;
  return out;
}

/** One A-series portrait page: Al-Madar header, wheel, and numbered list. For print and image. */
export function posterMarkup(state: WheelState, events: WheelEvent[], ramadan: boolean): string {
  const width = 1000;
  const height = 1414;
  const { off } = state;
  const text = (value: string | number, x: number, y: number, size: number, token: string, anchor = 'start', extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color(token)}" text-anchor="${anchor}" ${extra}>${value}</text>`;

  // Al-Madar poster header: brand eyebrow + saffron node + Beiruti display title + legend
  let out = `<rect width="${width}" height="${height}" fill="${color('--card')}"/>`
    + `<circle cx="944" cy="36" r="5" fill="${color('--yw-saffron')}"/>`
    + text('المساحة السورية  ·  الروزنامة السورية', 930, 41, 14, '--muted-foreground', 'start', 'font-weight="700"')
    + text('دائرة السنة السورية', 950, 82, 42, '--foreground', 'start', DISPLAY)
    + `<path d="M50 98H950" stroke="${color('--border')}" stroke-width="1.5"/>`;
  CATEGORY_IDS.filter((id) => events.some((e) => e.category === id)).forEach((id, i) => {
    const x = 470 - (i % 3) * 145;
    const y = 48 + Math.floor(i / 3) * 28;
    const sample = events.find((e) => e.category === id)!;
    out += `<rect x="${x - 16}" y="${y - 12}" width="16" height="16" rx="4" fill="${color(eventTokens(sample).fill)}"/>` + text(CATEGORIES[id].label, x - 24, y + 2, 15, '--foreground');
  });
  out += `<svg x="85" y="106" width="830" height="871.5" viewBox="${WHEEL_VIEW_BOX}">${wheelMarkup(state, events, { ramadan, paper: true })}</svg><path d="M50 986H950" stroke="${color('--border')}" stroke-width="1.5"/>`;

  const columns = 4;
  const columnWidth = 228;
  const [top, bottom] = [1000, 1368];
  const most = columns * 14;
  const listed = events.slice(0, events.length > most ? most - 1 : most);
  const rows = Math.max(6, Math.ceil(listed.length / columns));
  const rowHeight = (bottom - top) / rows;
  const z = Math.min(1, rowHeight / 44);
  listed.forEach((e, i) => {
    const x = 950 - Math.floor(i / rows) * columnWidth;
    const y = top + (i % rows) * rowHeight + 14 * z;
    const { fill, text: on } = eventTokens(e);
    const name = truncateChars(e.name, 30, true);
    const one = e.start === e.end;
    const textX = x - 30 * z;
    out += `<circle cx="${x - 11 * z}" cy="${y}" r="${11 * z}" fill="${color(fill)}"/>`
      + text(e.no, x - 11 * z, y + 4.2 * z, 12 * z, on, 'middle', 'font-weight="700"')
      + text(escapeXml(name), textX, y + 4 * z, Math.min(14.5, 350 / name.length) * z, '--foreground', 'start', 'font-weight="700"')
      + text(one ? `${weekdayName(e.start)} ${gregorianText(e.start)}` : `${gregorianText(e.start)} – ${gregorianText(e.end)}`, textX, y + 18 * z, 11.5 * z, '--foreground')
      + text(one ? hijriText(e.start, off) : `${hijriText(e.start, off)} – ${hijriText(e.end, off)}`, textX, y + 31 * z, 10.5 * z, '--primary');
  });
  if (listed.length < events.length) out += text(`و${events.length - listed.length} مواعيد أخرى`, 50, 1366, 12, '--muted-foreground', 'end');
  out += `<path d="M50 1372H950" stroke="${color('--border')}" stroke-width="1"/>`
    + text('الهجري حسب أم القرى. رمضان والأعياد الهجرية متوقعة وتثبت بالرؤية. نهاية دوام المدارس من مصدر غير رسمي.', 950, 1396, 11.5, '--muted-foreground')
    + `<circle cx="212" cy="1392" r="4" fill="${color('--yw-saffron')}"/>`
    + text('syrian.zone/roznama/year', 50, 1396, 12.5, '--primary', 'start', 'font-weight="700" direction="ltr"');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="${WHEEL_FONT}" text-anchor="middle" direction="rtl">${out}</svg>`;
}
