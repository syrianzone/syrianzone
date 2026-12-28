// The canvas behind the game: the street by itself on the first and last screens, or the bus with the street in its windows.
import type { City } from './cities';
import { lightOf, type Light } from './light';
import { fringe, neon, paintShell } from './shell';
import { drawStreet, type Box, type CarPictures, type StreetFrame } from './street';

/** What is seen: the inside around the back window, or the open street with its horizon at a share of the height. */
export type Outlook = { rear: Box } | { horizon: number };

interface PaintFrame {
  city: City;
  /** Seconds since the last frame, or 0 for who asked for less motion. */
  dt: number;
  /** How fast the bus goes. */
  speed: number;
  party?: boolean;
  passer?: StreetFrame['passer'];
}

export class Painter {
  private readonly c: CanvasRenderingContext2D;
  private readonly pictures: CarPictures;
  private readonly sheet = document.createElement('canvas');
  /** The light the walls were painted in. */
  private painted: Light | null = null;
  private outlook: Outlook = { horizon: 0.5 };
  private width = 0;
  private height = 0;
  private dpr = 1;
  private sharpest = 2;
  private time = 0;
  private gone = 0;
  /** Frames and seconds since the last count. */
  private counted = { frames: 0, seconds: 0 };

  constructor(canvas: HTMLCanvasElement, pictures: CarPictures) {
    this.c = canvas.getContext('2d')!;
    this.pictures = pictures;
  }

  size(width: number, height: number, outlook: Outlook): void {
    const { canvas } = this.c;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.sharpest);
    this.painted = null;
    this.width = width;
    this.height = height;
    this.outlook = outlook;
    canvas.width = Math.round(width * this.dpr);
    canvas.height = Math.round(height * this.dpr);
    canvas.style.height = `${height}px`;
  }

  /** Fewer than 36 frames a second for two seconds: this phone gets fewer points to draw. */
  private keepUp(dt: number): void {
    const { frames, seconds } = this.counted;
    this.counted = { frames: frames + 1, seconds: seconds + dt };
    if (seconds + dt < 2) return;
    this.counted = { frames: 0, seconds: 0 };
    if (frames / 2 >= 36 || this.sharpest <= 1) return;
    this.sharpest = this.sharpest > 1.5 ? 1.5 : 1;
    this.size(this.width, this.height, this.outlook);
  }

  draw({ city, dt, speed, party = false, passer = null }: PaintFrame): void {
    const { c, width, height, outlook, pictures } = this;
    if (width === 0 || height === 0) return;
    this.keepUp(dt);
    const rear = 'rear' in outlook ? outlook.rear : null;
    const light = lightOf(city);
    this.time += dt;
    // Towards the bus on the first screen, away from it when we look back.
    this.gone += dt * speed * (rear ? 3.4 : -2.4);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const view = rear ?? { x: 0, y: 0, w: width, h: height };
    const horizon = 'horizon' in outlook ? outlook.horizon : null;
    drawStreet(c, { city, light, view, width, height, horizon, time: this.time, gone: this.gone, passer, pictures });
    if (!rear) return;
    c.drawImage(this.walls(light, rear), 0, 0, width, height);
    fringe(c, rear, this.time);
    neon(c, light, rear, width, this.time, party);
  }

  private walls(light: Light, rear: Box): HTMLCanvasElement {
    if (this.painted === light) return this.sheet;
    this.painted = light;
    this.sheet.width = this.c.canvas.width;
    this.sheet.height = this.c.canvas.height;
    const c = this.sheet.getContext('2d')!;
    c.scale(this.dpr, this.dpr);
    paintShell(c, light, rear, this.width, this.height);
    return this.sheet;
  }
}
