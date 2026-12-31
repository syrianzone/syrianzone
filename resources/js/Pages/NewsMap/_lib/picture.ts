import { dateOf, dayText, clockText, periodText, type Reading } from '@/Domain/newsMap/time';
import { markLabel, topicsText } from '@/Domain/newsMap/topics';
import { changesTitle, placeText, sourceName } from '@/Domain/newsMap/words';
import type { View } from '@/Domain/newsMap/select';
import type { Story } from '@/Domain/newsMap/types';
import { formatNumber } from '@/Lib/number';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { LOOKS, toneOf, type Look } from '../_map/look';
import { FONT_FAMILY } from '../_map/core';
import { THING_SHAPES } from '../_map/thingShapes';
import type { ColorScheme } from '@/Lib/theme';

/**
 * The picture to share: the map drawn again at the picture's own size, and the
 * words beside or above it. It travels without its page, so it says the place,
 * the days with their year, the source and the address by itself.
 */

/** The shapes social media asks for: a story, a post, and a wide post whose words stand beside the map. */
const SHAPES = { tall: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] } as const;
export type Shape = keyof typeof SHAPES;

export interface PictureSubject {
  view: View;
  reading: Reading;
  stories: readonly Story[];
  open: Story | null;
  /** The line under an open story. */
  note: string;
}

export interface Headline {
  title: string;
  when: string;
  note: string;
  place: string;
}

/** What the picture and the shared text say. */
export function headlineOf({ view, reading, stories, open, note }: PictureSubject): Headline {
  if (open) {
    const said = open.number && open.title.replace(/,/g, '').includes(String(open.number.value)) && !note.includes('،');
    return { title: open.title, when: `${dayText(Math.floor(open.at), reading)}، ${clockText(open.toldAt)}`, note: said && !open.detour ? '' : note, place: placeText(open, view.where) };
  }
  return {
    title: changesTitle(stories.length, view.where),
    when: periodText(view.period, reading),
    note: [topicsText(view.topics), view.mark ? markLabel(view.mark) : ''].filter(Boolean).join('، '),
    place: '',
  };
}

const MARGIN = 64;
const ROW = 122;
const MONTHS = SYRIAN_MONTHS_AR.join('|');
const LAST_MONTH = new RegExp(`(${MONTHS})(?! \\d{4})(?!.*(?:${MONTHS}))`);

type Pen = CanvasRenderingContext2D;

const large = (pen: Pen, size: number) => {
  pen.font = `800 ${size}px Beiruti`;
  pen.wordSpacing = `${size * 0.12}px`;
};
const plain = (pen: Pen, size: number, weight: number) => {
  pen.font = `${weight} ${size}px ${FONT_FAMILY}`;
  pen.wordSpacing = '0px';
};

function wrap(pen: Pen, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && pen.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return line ? [...lines, line] : lines;
}

/** The same number of lines, as even as they can be. */
function wrapEvenly(pen: Pen, text: string, width: number): string[] {
  const count = wrap(pen, text, width).length;
  let [low, high] = [width / 2, width];
  while (high - low > 8) {
    const middle = (low + high) / 2;
    if (wrap(pen, text, middle).length > count) low = middle;
    else high = middle;
  }
  return wrap(pen, text, high);
}

function fitTitle(pen: Pen, texts: string[], width: number, from: number, most: number): { size: number; lines: string[] } {
  let size = from;
  let lines: string[] = [];
  for (const text of texts) {
    size = from;
    do {
      size -= 4;
      large(pen, size);
      lines = wrapEvenly(pen, text, width);
    } while (lines.length > most && size > 48);
    if (lines.length <= most) return { size, lines };
  }
  if (lines.length <= most + 1) return { size, lines };
  lines = wrap(pen, lines.join(' '), width).slice(0, most + 1);
  let last = lines[most];
  while (pen.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, '');
  return { size, lines: [...lines.slice(0, most), `${last.replace(/[،.\s]+$/, '')}…`] };
}

/** The largest size, going down by one, at which a line fits. */
function fitLine(pen: Pen, text: string, width: number, from: number, weight: number) {
  let size = from;
  do plain(pen, size--, weight);
  while (pen.measureText(text).width > width);
}

function plan(shape: Shape, subject: PictureSubject) {
  const [width, height] = SHAPES[shape];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d')!;
  const wide = shape === 'wide';
  const words = headlineOf(subject);
  const { open } = subject;
  const lead = words.place ? 92 : 0;
  const [left, right] = [wide ? width - 720 + MARGIN : MARGIN, width - MARGIN];
  pen.direction = 'rtl';
  pen.textBaseline = 'alphabetic';
  const title = fitTitle(pen, open ? [words.title, open.short] : [words.title], right - left, wide && open ? 84 : 76, wide ? 6 : shape === 'tall' ? 5 : 3);
  const head = MARGIN + lead + title.lines.length * title.size * 1.24 + 76 + (words.note ? 46 : 0);
  const foot = wide ? 176 : 138;
  // Headlines stand under the map of a tall picture, or under the words of a wide one.
  const room = wide ? height - head - foot : shape === 'tall' ? 720 : 0;
  const listed = open ? [] : subject.stories.slice(0, Math.max(0, Math.min(5, Math.floor((room - 66) / ROW))));
  const rest = listed.length ? subject.stories.length - listed.length : 0;
  const under = listed.length ? listed.length * ROW + (rest ? 56 : 10) : 0;
  const top = wide && !listed.length ? Math.max(0, (height - foot - head) / 2) : 0;
  const map = wide ? { x: 0, y: 0, width: left - MARGIN, height } : { x: 0, y: head, width, height: height - head - under - foot };
  return { canvas, pen, width, height, wide, words, lead, left, right, title, head, foot, listed, rest, under, top, map };
}

function icon(pen: Pen, x: number, y: number, radius: number, thing: string, color: string) {
  const scale = (radius * 1.16) / 24;
  pen.save();
  pen.translate(x - 12 * scale, y - 12 * scale);
  pen.scale(scale, scale);
  Object.assign(pen, { strokeStyle: color, lineWidth: 2, lineCap: 'round', lineJoin: 'round' });
  for (const shape of THING_SHAPES[thing] ?? []) pen.stroke(new Path2D(shape));
  pen.restore();
}

type Plan = ReturnType<typeof plan>;

function drawList({ pen, listed, rest, left, right, wide, top, head, height, foot, under }: Plan, look: Look) {
  const from = wide ? top + head : height - foot - under;
  listed.forEach((story, index) => {
    const y = from + index * ROW;
    pen.strokeStyle = `rgba(${look.edge},.35)`;
    pen.lineWidth = 2;
    pen.beginPath();
    pen.moveTo(left, y);
    pen.lineTo(right, y);
    pen.stroke();
    icon(pen, right - 24, y + 44, 24, story.thing, `rgb(${toneOf(look, story.mark)})`);
    pen.fillStyle = look.title;
    pen.textAlign = 'right';
    plain(pen, 32, 600);
    const lines = wrap(pen, story.short, right - left - 76);
    if (lines.length > 2) lines[1] += '…';
    lines.slice(0, 2).forEach((line, i) => pen.fillText(line, right - 72, y + 52 + i * 46));
  });
  if (!rest) return;
  pen.fillStyle = look.sub;
  plain(pen, 30, 600);
  pen.fillText(`\u2066+${formatNumber(rest)}\u2069`, right - 72, from + listed.length * ROW + 36);
}

function drawWords({ pen, words, lead, left, right, title, top }: Plan, { open, reading }: PictureSubject, look: Look) {
  pen.textAlign = 'right';
  pen.fillStyle = look.title;
  large(pen, title.size);
  title.lines.forEach((line, i) => pen.fillText(line, right, top + MARGIN + lead + title.size * 0.86 + i * title.size * 1.24));
  if (open) {
    const middle = top + MARGIN + 30;
    pen.fillStyle = `rgb(${toneOf(look, open.mark)})`;
    pen.beginPath();
    pen.arc(right - 32, middle, 32, 0, 7);
    pen.fill();
    icon(pen, right - 32, middle, 32, open.detour ? 'road' : open.thing, look.on);
    pen.fillStyle = look.sub;
    fitLine(pen, words.place, right - left - 90, 38, 700);
    pen.fillText(words.place, right - 84, middle + 13);
  }
  // A picture travels without its page, so its date always says the year.
  const when = words.when.replace(LAST_MONTH, `$1 ${dateOf(reading.days - 1).getUTCFullYear()}`);
  const y = top + MARGIN + lead + title.lines.length * title.size * 1.24 + 40;
  fitLine(pen, when, right - left, 32, 500);
  pen.fillStyle = look.sub;
  pen.fillText(when, right, y);
  if (!words.note) return;
  fitLine(pen, words.note, right - left, 32, 600);
  pen.fillStyle = look.num;
  pen.fillText(words.note, right, y + 46);
}

async function drawFoot({ pen, left, right, height, foot, wide }: Plan, open: Story | null, look: Look) {
  const logo = await loadImage(look.logo);
  const top = height - foot;
  const logoWidth = (62 * logo.width) / logo.height;
  pen.drawImage(logo, right - logoWidth, top + 38, logoWidth, 62);
  pen.textAlign = 'left';
  pen.direction = 'ltr';
  pen.fillStyle = look.title;
  plain(pen, 32, 600);
  pen.fillText('syrian.zone', left, top + 66);
  plain(pen, 21, 500);
  pen.fillStyle = look.quiet;
  const mapBy = '© OpenStreetMap © CARTO';
  pen.fillText(mapBy, left, top + 100);
  const source = `المصدر: ${open ? sourceName(open.link) : 'سانا والوزارات والمحافظات والإخبارية السورية'}`;
  const after = pen.measureText(mapBy).width + 40;
  pen.direction = 'rtl';
  pen.fillText(source, wide ? left : left + after, top + (wide ? 134 : 100));
}

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`image ${url}`));
  image.src = url;
});

export async function drawPicture(
  shape: Shape,
  subject: PictureSubject,
  scheme: ColorScheme,
  drawMap: (width: number, height: number) => Promise<HTMLCanvasElement>,
): Promise<File> {
  const look = LOOKS[scheme];
  await Promise.all([document.fonts.load('800 60px Beiruti'), document.fonts.load(`600 32px ${FONT_FAMILY}`), document.fonts.load(`700 32px ${FONT_FAMILY}`)]);
  const picture = plan(shape, subject);
  const { canvas, pen, width, height, map } = picture;
  pen.fillStyle = look.page;
  pen.fillRect(0, 0, width, height);
  pen.drawImage(await drawMap(map.width, map.height), map.x, map.y, map.width, map.height);
  drawList(picture, look);
  drawWords(picture, subject, look);
  await drawFoot(picture, subject.open, look);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('empty picture');
  return new File([blob], `syrian-zone-${subject.reading.readAt.slice(0, 10)}-${shape}.png`, { type: 'image/png' });
}
