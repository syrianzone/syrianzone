import { periodAr } from '@/Domain/atlas/datasets';
import { lightLine, peopleText, TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';
import { cellOf, goldAt, loadNight, returnedLights, TOWN_NIGHTS, townWindow, WINDOW } from './townLights';
import { lightRamp } from './lightPalette';

/** Three sharp nights: before the dark, in it, and now. */
const NIGHTS = ['2012-10', '2016-01', TOWN_NIGHTS[TOWN_NIGHTS.length - 1]];
const WIDTH = 1080;
const HEIGHT = 1350;
const MAP_HEIGHT = 720;
const GAP = 6;
const PANE_WIDTH = (WIDTH - 2 * GAP) / 3;
/** The part of a night's window that a pane shows, in cells. */
const SHOWN_ROWS = 130;
const SHOWN_COLS = (SHOWN_ROWS * PANE_WIDTH) / MAP_HEIGHT;
const EDGE = 64;
const DISPLAY = '"Beiruti", sans-serif';
const TEXT = '"IBM Plex Sans Arabic", sans-serif';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src}.`));
    image.src = src;
  });
}

/** How much of the ground a cell's light covers, 0..1: the darker the cell, the more of the ground shows. */
function cover(level: number): number {
  const lit = Math.max(0, Math.min(1, (level / 255 - 0.12) / 0.4));
  return lit * lit * (3 - 2 * lit);
}

/** A night's window on a clear canvas. */
function nightCanvas(night: Uint8Array, colorAt: (level: number, cell: number) => number[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WINDOW.cols;
  canvas.height = WINDOW.rows;
  const image = new ImageData(WINDOW.cols, WINDOW.rows);
  night.forEach((level, i) => {
    image.data.set(colorAt(level, i), i * 4);
    image.data[i * 4 + 3] = 255 * cover(level);
  });
  canvas.getContext('2d')?.putImageData(image, 0, 0);
  return canvas;
}

/** How gold each cell around a town is: the lights that came back, as on the map. */
function goldAround(town: Town, towns: Town[]): Float32Array {
  const gold = new Float32Array(WINDOW.cols * WINDOW.rows);
  const middle = cellOf(town);
  for (const { col, row, reach } of returnedLights(towns)) {
    const [x, y] = [col - middle.col + WINDOW.cols / 2, row - middle.row + WINDOW.rows / 2];
    for (let j = Math.max(0, Math.floor(y - 2 * reach)); j <= Math.min(WINDOW.rows - 1, y + 2 * reach); j += 1) {
      for (let i = Math.max(0, Math.floor(x - 2 * reach)); i <= Math.min(WINDOW.cols - 1, x + 2 * reach); i += 1) {
        const at = j * WINDOW.cols + i;
        gold[at] = Math.max(gold[at], goldAt(Math.hypot(i - x, j - y), reach));
      }
    }
  }
  return gold;
}

/** Whether gold can be seen on the picture: a cell in the part that is shown, painted more gold than not. */
export function showsGold(night: Uint8Array, gold: Float32Array): boolean {
  return gold.some((share, i) =>
    share * cover(night[i]) > 0.5
    && Math.abs((i % WINDOW.cols) + 0.5 - WINDOW.cols / 2) < SHOWN_COLS / 2
    && Math.abs(Math.floor(i / WINDOW.cols) + 0.5 - WINDOW.rows / 2) < SHOWN_ROWS / 2);
}

/** Splits a line where it still reads as two: before «بعد», else at the word nearest the middle. */
export function twoLines(text: string): string[] {
  if (text.length < 24) return [text];
  const after = text.indexOf(' بعد ');
  const middle = text.length / 2;
  const at = after > 0 ? after : [...text.matchAll(/ /g)].map((match) => match.index).reduce((best, i) => (Math.abs(i - middle) < Math.abs(best - middle) ? i : best), 0);
  return [text.slice(0, at), text.slice(at + 1)];
}

/** Sets the font at `size`, or smaller when the text is wider than its room. */
function fitFont(context: CanvasRenderingContext2D, text: string, size: number, weight: number, family: string, room: number): number {
  context.font = `${weight} ${size}px ${family}`;
  const fitted = Math.min(size, (size * room) / context.measureText(text).width);
  context.font = `${weight} ${fitted}px ${family}`;
  return fitted;
}

/** The sources, on the left and always clear of the logo. Gives back where their lines start. */
export function drawSources(context: CanvasRenderingContext2D, sources: string[], logoLeft: number): number {
  const room = logoLeft - 48 - EDGE;
  const size = Math.min(...sources.map((text) => fitFont(context, text, 25, 400, TEXT, room)));
  context.font = `400 ${size}px ${TEXT}`;
  const start = EDGE + Math.max(...sources.map((text) => context.measureText(text).width));
  sources.forEach((text, i) => context.fillText(text, start, HEIGHT - 102 + i * 38));
  return start;
}

/** The town's picture for sharing, 1080 × 1350: its three nights, its name and its figures. */
export async function drawTownPicture(town: Town, towns: Town[], light: { before: number | null; now: number | null } | null, stage: HTMLElement, filename: string): Promise<File> {
  const style = getComputedStyle(stage);
  const color = (token: string) => `hsl(${style.getPropertyValue(`--nights-${token}`)})`;
  const [logo, nights] = await Promise.all([
    loadImage('/assets/logo-darkmode-v2.svg'),
    Promise.all(NIGHTS.map(async (ym) => townWindow(town, await loadNight(ym)))),
    document.fonts.load(`800 140px ${DISPLAY}`, town.name),
    document.fonts.load(`700 58px ${TEXT}`, town.name),
    document.fonts.load(`400 28px ${TEXT}`, town.name),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas.');
  const [steady, returned] = [lightRamp(style, 'steady'), lightRamp(style, 'returned')];
  const gold = goldAround(town, towns);
  const colorOf = (night: number) => (level: number, cell: number) => {
    const share = night === nights.length - 1 ? gold[cell] : 0;
    return [0, 1, 2].map((part) => steady[level * 4 + part] * (1 - share) + returned[level * 4 + part] * share);
  };
  const right = WIDTH - EDGE;
  context.direction = 'rtl';
  context.textBaseline = 'alphabetic';
  context.imageSmoothingQuality = 'high';
  context.fillStyle = color('bg');
  context.fillRect(0, 0, WIDTH, HEIGHT);

  // Three nights, the oldest on the right.
  nights.forEach((night, i) => {
    const x = WIDTH - PANE_WIDTH - i * (PANE_WIDTH + GAP);
    context.fillStyle = color('surface');
    context.fillRect(x, 0, PANE_WIDTH, MAP_HEIGHT);
    context.drawImage(nightCanvas(night, colorOf(i)), (WINDOW.cols - SHOWN_COLS) / 2, (WINDOW.rows - SHOWN_ROWS) / 2, SHOWN_COLS, SHOWN_ROWS, x, 0, PANE_WIDTH, MAP_HEIGHT);
    context.strokeStyle = color('ink');
    context.lineWidth = 4;
    context.beginPath();
    context.arc(x + PANE_WIDTH / 2, MAP_HEIGHT / 2, 28, 0, 2 * Math.PI);
    context.stroke();
    context.save();
    context.textAlign = 'center';
    context.font = `700 32px ${TEXT}`;
    context.fillStyle = color('ink');
    context.shadowColor = color('bg');
    context.shadowBlur = 12;
    context.fillText(periodAr(NIGHTS[i]), x + PANE_WIDTH / 2, MAP_HEIGHT - 34);
    context.restore();
  });

  // The figures, on the left.
  const figures = [
    ...(town.fromDisplacement ? [{ label: 'عادوا من النزوح', count: town.fromDisplacement, token: 'accent' }] : []),
    ...(town.fromAbroad ? [{ label: 'عادوا من الخارج', count: town.fromAbroad, token: 'accent' }] : []),
    ...(town.population ? [{ label: 'يسكنها اليوم', count: town.population, token: 'ink' }] : []),
  ];
  context.textAlign = 'right';
  const width = Math.max(150, ...figures.map(({ label, count }) => {
    context.font = `400 28px ${TEXT}`;
    const labelWidth = context.measureText(label).width;
    context.font = `700 54px ${TEXT}`;
    return Math.max(labelWidth, context.measureText(peopleText(count)).width);
  }));
  const figuresRight = EDGE + width;
  figures.forEach(({ label, count, token }, i) => {
    const y = 808 + i * 120;
    context.font = `400 28px ${TEXT}`;
    context.fillStyle = color('muted');
    context.fillText(label, figuresRight, y);
    context.font = `700 54px ${TEXT}`;
    context.fillStyle = color(token);
    context.fillText(peopleText(count), figuresRight, y + 58);
  });
  if (figures.length) {
    context.fillStyle = color('land-line');
    context.fillRect(figuresRight + 40, 780, 2, figures.length * 120 - 24);
  }

  // The name, as large as its column allows, and what its light says.
  const column = right - (figures.length ? figuresRight + 90 : EDGE);
  const fit = (text: string, size: number, weight: number, family: string) => fitFont(context, text, size, weight, family, column);
  const nameSize = fit(town.name, 140, 800, DISPLAY);
  context.fillStyle = color('ink');
  const nameBase = 776 + nameSize * 0.78;
  context.fillText(town.name, right, nameBase);
  const nameTail = context.measureText(town.name).actualBoundingBoxDescent;
  fit(town.place, 28, 400, TEXT);
  context.fillStyle = color('muted');
  // Lower when the name ends in a letter with a long tail, such as «ي».
  const placeBase = nameBase + Math.max(66, nameTail + 12 + context.measureText(town.place).actualBoundingBoxAscent);
  context.fillText(town.place, right, placeBase);
  const line = lightLine(town, light?.before ?? null, light?.now ?? null);
  if (line) {
    const lines = twoLines(line.text);
    const size = Math.min(...lines.map((text) => fit(text, 54, 700, TEXT)));
    context.font = `700 ${size}px ${TEXT}`;
    context.fillStyle = color(line.good ? 'accent' : 'ink');
    lines.forEach((text, i) => context.fillText(text, right, placeBase + 88 + i * size * 1.36));
  }

  const logoHeight = 92;
  const logoWidth = (logo.width / logo.height) * logoHeight;
  context.drawImage(logo, right - logoWidth, HEIGHT - 48 - logoHeight, logoWidth, logoHeight);
  context.fillStyle = color('muted');
  const sourceRight = drawSources(context, [`العائدون من ${periodAr(TOWNS_PAGE.since)} إلى ${periodAr(TOWNS_PAGE.reference_period)}: المنظمة الدولية للهجرة`, 'الضوء: NASA Black Marble'], right - logoWidth);
  // The gold is explained by the line above when it is this town's; else it needs its key.
  if (!town.relit && showsGold(nights[nights.length - 1], gold)) {
    context.fillStyle = color('accent');
    context.beginPath();
    context.arc(sourceRight - 9, HEIGHT - 161, 9, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = color('ink');
    context.fillText('عاد إليها الضوء', sourceRight - 32, HEIGHT - 152);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not write the picture.');
  return new File([blob], filename, { type: 'image/png' });
}
