import { memberCount } from './data';
import { groupOf, seatGroups, toneOf } from './dimensions';
import { generationsLayout, standingOf, standingParts } from './generations';
import { loadImage, portraitUrl, type PortraitSize } from './portraits';
import { memberKey, type HouseMember } from './roster';
import { FIGURE, PHOTO, points, SEAT, WINDOW } from './shapes';
import { COLUMN, RADIUS, ROW, type Spot } from './tiles';

const WIDTH = 1080;
const HEIGHT = 1350;
const EDGE = 64;
const RIGHT = WIDTH - EDGE;
const ROOM = WIDTH - 2 * EDGE;
const DISPLAY = '"Beiruti", sans-serif';
const TEXT = '"IBM Plex Sans Arabic", sans-serif';
const ADDRESS = 'syrian.zone/house';
const SITE = `https://${ADDRESS}`;
/** Where the faces stand, between the words above and below. */
const FACES = { top: 402, bottom: 1150 };

/** What is on the picture: one governorate's members, or the reader's place among all of them. */
export type Shared = { governorate: string; name: string } | { year: number };

const asked = (count: number): string => (count > 1 ? 'كم واحداً منهم تعرف؟' : 'هل تعرف من يمثلها؟');

/** «32 بالانتخابات» */
const chosenBy = ({ key, count }: { key: string; count: number }): string => `${count} ${key === 'انتخابات' || key === 'تعيين' ? `بال${key}` : key}`;

/** The words that go with a picture. */
export function postOf(shared: Shared, members: readonly HouseMember[]): { title: string; text: string; link: string } {
    if ('year' in shared) {
        return {
            title: `مواليد ${shared.year} في مجلس الشعب`,
            text: `أنا من مواليد ${shared.year}: ${standingParts(standingOf(members, shared.year)).join(' ')} في مجلس الشعب.\n\nوأنت، من أي جيل؟`,
            link: `${SITE}?view=ages`,
        };
    }
    const chosen = seatGroups(members, 'selection').map(chosenBy).join(' و');
    return {
        title: `أعضاء مجلس الشعب عن محافظة ${shared.name}`,
        text: `أعضاء مجلس الشعب عن محافظة ${shared.name}: ${memberCount(members.length)}، ${members.length > 1 ? chosen : chosen.replace('1 ', '')}.\n\n${asked(members.length)}`,
        link: `${SITE}?governorate=${shared.governorate}`,
    };
}

type ColorOf = (token: string) => string;

interface Sheet {
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D;
    color: ColorOf;
    logo: HTMLImageElement;
}

/** A font that does not arrive leaves its words to the next one in the list: the picture says the same. */
const font = (face: string, words: string): Promise<unknown> => document.fonts.load(face, words).catch(() => null);

/** An empty sheet in the stage's colours, its fonts and the logo ready. */
async function openSheet(stage: HTMLElement, words: string): Promise<Sheet> {
    const [logo] = await Promise.all([
        loadImage('/assets/logo-darkmode-v2.svg'),
        font(`800 140px ${DISPLAY}`, words),
        font(`700 58px ${TEXT}`, words),
        font(`400 28px ${TEXT}`, words),
    ]);
    const style = getComputedStyle(stage);
    const color: ColorOf = (token) => `hsl(${style.getPropertyValue(`--${token}`)})`;
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas.');
    context.direction = 'rtl';
    context.textAlign = 'right';
    context.imageSmoothingQuality = 'high';
    context.fillStyle = color('background');
    context.fillRect(0, 0, WIDTH, HEIGHT);
    const glow = context.createRadialGradient(WIDTH / 2, 780, 80, WIDTH / 2, 780, 860);
    glow.addColorStop(0, color('stage-glow'));
    glow.addColorStop(1, color('background'));
    context.fillStyle = glow;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    return { canvas, context, color, logo };
}

/** One line from the right edge, smaller when it is wider than its room. */
function line({ context, color }: Sheet, text: string, y: number, size: number, weight: number, family: string, token: string, room = ROOM): void {
    context.font = `${weight} ${size}px ${family}`;
    context.font = `${weight} ${Math.min(size, (size * room) / context.measureText(text).width)}px ${family}`;
    context.fillStyle = color(token);
    context.fillText(text, RIGHT, y);
}

/** One member, the same seat as on the page. */
function drawSeat({ context, color }: Sheet, { x, y, scale = 1 }: Spot, tone: { seat: string; ink: string }, photo: HTMLImageElement | null): void {
    const path = (corners: Parameters<typeof points>[0]) => new Path2D(`M${points(corners).replaceAll(' ', 'L')}Z`);
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    context.fillStyle = color(tone.seat);
    context.fill(path(SEAT));
    if (photo) {
        context.clip(path(WINDOW));
        context.drawImage(photo, PHOTO.x, PHOTO.y, PHOTO.size, PHOTO.size);
    } else {
        context.fillStyle = color(tone.ink);
        context.fill(new Path2D(FIGURE));
    }
    context.restore();
}

const toneTokens = (member: HouseMember) => {
    const tone = toneOf(groupOf(member, 'selection'));
    return { seat: `seat-${tone}`, ink: `seat-${tone}-ink` };
};

/** Everyone's photo; a member without one keeps the figure. */
async function photosOf(members: readonly HouseMember[], size: PortraitSize): Promise<Map<string, HTMLImageElement | null>> {
    return new Map(await Promise.all(members.map(async (member): Promise<[string, HTMLImageElement | null]> => {
        const url = portraitUrl(member, size);
        return [memberKey(member), url ? await loadImage(url).catch(() => null) : null];
    })));
}

/** What the two colours mean, from the right edge: «32 بالانتخابات», «15 بالتعيين». */
function drawKey(sheet: Sheet, members: readonly HouseMember[], y: number): void {
    const { context, color } = sheet;
    context.font = `700 36px ${TEXT}`;
    let x = RIGHT;
    seatGroups(members, 'selection').forEach((group) => {
        const tone = toneOf(group.key);
        drawSeat(sheet, { x: x - 17, y: y - 12, scale: 1.1 }, { seat: `seat-${tone}`, ink: `seat-${tone}-ink` }, null);
        const text = chosenBy(group);
        context.fillStyle = color('foreground');
        context.fillText(text, x - 50, y);
        x -= 50 + context.measureText(text).width + 48;
    });
}

/** The question, the logo and the address. */
async function close({ canvas, context, color, logo }: Sheet, question: string, filename: string): Promise<File> {
    const height = 84;
    const width = (logo.width / logo.height) * height;
    context.drawImage(logo, EDGE, HEIGHT - 58 - height, width, height);
    const sheet = { canvas, context, color, logo };
    line(sheet, question, HEIGHT - 106, 50, 700, TEXT, 'foreground', ROOM - width - 48);
    line(sheet, ADDRESS, HEIGHT - 60, 28, 400, TEXT, 'muted-foreground');
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not write the picture.');
    return new File([blob], filename, { type: 'image/png' });
}

/** Rows of one, one less, one... seats, as large as `count` of them can be in a frame around 0,0. */
export function honeycomb(count: number, width: number, height: number): Spot[] {
    const LARGEST = 7.6;
    const rowsWith = (perRow: number): number[] => {
        const rows: number[] = [];
        for (let left = count, row = 0; left > 0; row++) {
            const seats = Math.max(1, perRow - (row % 2));
            rows.push(Math.min(left, seats));
            left -= seats;
        }
        return rows;
    };
    const best = Array.from({ length: count }, (_, i) => i + 1).map((perRow) => {
        const rows = rowsWith(perRow);
        const scale = Math.min(LARGEST, width / (perRow * COLUMN), height / ((rows.length - 1) * ROW + 2 * RADIUS));
        return { perRow, rows, scale };
    }).reduce((a, b) => (b.scale >= a.scale ? b : a));
    const { perRow, rows, scale } = best;
    const tall = ((rows.length - 1) * ROW + 2 * RADIUS) * scale;
    return rows.flatMap((seats, row) => {
        const full = Math.max(1, perRow - (row % 2));
        // Whole steps only: half a step would leave the honeycomb. A single row may stand in the middle.
        const shift = rows.length === 1 ? (full - seats) / 2 : Math.floor((full - seats) / 2);
        return Array.from({ length: seats }, (_, i) => ({
            x: ((full - 1) / 2 - i - shift) * COLUMN * scale,
            y: -tall / 2 + (RADIUS + row * ROW) * scale,
            scale,
        }));
    });
}

/** A governorate's members, face beside face. */
export async function drawGovernorate(name: string, members: readonly HouseMember[], stage: HTMLElement, filename: string): Promise<File> {
    const [sheet, photos] = await Promise.all([openSheet(stage, name), photosOf(members, 'large')]);
    line(sheet, name, 178, 150, 800, DISPLAY, 'foreground');
    line(sheet, `${memberCount(members.length)} في مجلس الشعب`, 262, 44, 400, TEXT, 'muted-foreground');
    drawKey(sheet, members, 344);
    const middle = (FACES.top + FACES.bottom) / 2;
    const spots = honeycomb(members.length, ROOM, FACES.bottom - FACES.top);
    members.forEach((member, i) => {
        const { x, y, scale } = spots[i];
        drawSeat(sheet, { x: WIDTH / 2 + x, y: middle + y, scale }, toneTokens(member), photos.get(memberKey(member)) ?? null);
    });
    return close(sheet, asked(members.length), filename);
}

/** Everyone in lines by their decade, and the reader among them. */
export async function drawGeneration(year: number, members: readonly HouseMember[], stage: HTMLElement, filename: string): Promise<File> {
    const [sheet, photos] = await Promise.all([openSheet(stage, 'أنا'), photosOf(members, 'small')]);
    const { context, color } = sheet;
    line(sheet, `أنا من مواليد ${year}`, 168, 124, 800, DISPLAY, 'foreground');
    line(sheet, `${standingParts(standingOf(members, year)).join(' ')} في مجلس الشعب`, 256, 44, 700, TEXT, 'foreground');
    drawKey(sheet, members, 340);
    const zoom = ROOM / 500;
    const layout = generationsLayout(members, { width: 500, height: (FACES.bottom - FACES.top) / zoom, names: 100 }, year);
    const inSheet = ({ x, y, scale = 1 }: Spot): Spot => ({ x: EDGE + x * zoom, y: FACES.top + y * zoom, scale: scale * zoom });
    members.forEach((member) => {
        const spot = layout.spots.get(memberKey(member));
        if (spot) drawSeat(sheet, inSheet(spot), toneTokens(member), photos.get(memberKey(member)) ?? null);
    });
    layout.generations.forEach(({ label, count, y }) => {
        const at = FACES.top + y * zoom + 9;
        context.font = `700 27px ${TEXT}`;
        context.fillStyle = color('foreground');
        context.fillText(label, RIGHT, at);
        const start = RIGHT - context.measureText(`${label} `).width;
        context.font = `400 27px ${TEXT}`;
        context.fillStyle = color('muted-foreground');
        if (count) context.fillText(String(count), start, at);
    });
    if (layout.you) {
        const { x, y, scale = 1 } = inSheet(layout.you);
        drawSeat(sheet, { x, y, scale }, { seat: 'foreground', ink: 'foreground' }, null);
        context.font = `700 ${15 * scale}px ${TEXT}`;
        context.textAlign = 'center';
        context.fillStyle = color('background');
        context.fillText('أنا', x, y + 5 * scale);
        context.textAlign = 'right';
    }
    return close(sheet, 'وأنت، من أي جيل؟', filename);
}
