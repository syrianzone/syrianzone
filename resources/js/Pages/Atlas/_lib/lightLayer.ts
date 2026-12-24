import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';
import { goldAt } from './townLights';

/** Where a night's cells lie: its north-west corner and the signed degrees it spans. */
export interface LightArea {
  cols: number;
  rows: number;
  west: number;
  north: number;
  across: number;
  down: number;
}

/** What the light shows: `night` is a position in the nights (1.4 is between the second and the third). */
export interface LightMoment {
  night: number;
  /** While the returns are told month by month: the night it starts from, and how far the rest of the country has come to the last one, 0..1. */
  film: { from: number; progress: number } | null;
}

/** A town whose light came back, on the light's grid, and how much of it is shown. */
export interface Glow {
  col: number;
  row: number;
  /** In cells of the light's grid. */
  reach: number;
  shown: number;
  /** 1 as it comes on, then fading. */
  flash: number;
}

/** The returned lights are stamped on a grid this many times coarser. */
const COARSE = 4;
/** The average of a wide cell draws a little brighter than the fine cells it covers. */
const WIDE_CELL = 0.9;

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
uniform vec4 u_box;
in vec2 a_corner;
out vec2 v_corner;
void main() {
  v_corner = a_corner;
  gl_Position = u_matrix * vec4(mix(u_box.xy, u_box.zw, a_corner), 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_from;
uniform sampler2D u_to;
uniform sampler2D u_glow;
uniform sampler2D u_ramp;
uniform vec3 u_rows;
uniform vec2 u_cells;
uniform vec4 u_from_grid;
uniform vec4 u_to_grid;
uniform vec2 u_gain;
uniform float u_mix;
uniform float u_film;
in vec2 v_corner;
out vec4 color;

// A cubic B-spline: smooth, but softer than the reading.
float soft(sampler2D light, vec2 uv, float lod) {
  vec2 size = vec2(textureSize(light, int(lod)));
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec2 g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0;
  vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f);
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1;
  vec2 b = w2 + w3;
  vec2 lo = (p - 0.5 + w1 / a) / size;
  vec2 hi = (p + 1.5 + w3 / b) / size;
  return a.y * (a.x * textureLod(light, lo, lod).r + b.x * textureLod(light, vec2(hi.x, lo.y), lod).r)
       + b.y * (a.x * textureLod(light, vec2(lo.x, hi.y), lod).r + b.x * textureLod(light, hi, lod).r);
}

// Catmull-Rom: as smooth, and it passes through every reading, so a lamp stays as sharp as NASA measured it.
float crisp(sampler2D light, vec2 uv) {
  vec2 size = vec2(textureSize(light, 0));
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p += 0.5 - f;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (1.5 * f - 2.5);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (0.5 * f - 0.5);
  vec3 x = vec3(p.x - 1.0, p.x + w2.x / (w1.x + w2.x), p.x + 2.0) / size.x;
  vec3 y = vec3(p.y - 1.0, p.y + w2.y / (w1.y + w2.y), p.y + 2.0) / size.y;
  vec3 across = vec3(w0.x, w1.x + w2.x, w3.x);
  vec3 down = vec3(w0.y, w1.y + w2.y, w3.y);
  float sum = 0.0;
  for (int i = 0; i < 3; i += 1) for (int j = 0; j < 3; j += 1) {
    sum += textureLod(light, vec2(x[i], y[j]), 0.0).r * across[i] * down[j];
  }
  return clamp(sum, 0.0, 1.0);
}

// A night at this point: its light, its halo and its wide haze. Nights come in
// two cell sizes; the blur is counted in the fine grid's cells for both.
vec3 read(sampler2D night, vec4 grid, vec2 place, float spread, float close) {
  vec2 uv = grid.xy + place * grid.zw;
  float wider = log2(u_cells.x / float(textureSize(night, 0).x));
  float lod = max(0.0, spread - wider);
  float light = lod < 1.0 ? soft(night, uv, 0.0) : textureLod(night, uv, lod - 0.6).r;
  // Close in, the lamps are drawn as measured; the faint edge of a district stays smooth.
  if (lod < 1.0 && close > 0.0) light = mix(light, crisp(night, uv), close * smoothstep(0.2, 0.5, light));
  float haze = max(0.0, floor(max(0.0, spread) - wider + 2.5));
  return vec3(light, soft(night, uv, haze), soft(night, uv, haze + 2.0));
}

void main() {
  vec2 uv = vec2(v_corner.x, v_corner.y * (u_rows.x + v_corner.y * (u_rows.y + v_corner.y * u_rows.z)));
  vec2 cells = uv * u_cells;
  float spread = log2(max(length(dFdx(cells)), length(dFdy(cells))));
  // Close in the scale is stretched, or a whole district would be one white sheet.
  float close = clamp(-spread / 4.0, 0.0, 1.0);
  vec2 glow = texture(u_glow, uv).rg;
  float k = u_film < 0.0 ? u_mix : max(u_film, glow.r);
  vec3 seen = mix(read(u_from, u_from_grid, uv, spread, close) * u_gain.x, read(u_to, u_to_grid, uv, spread, close) * u_gain.y, k);
  float light = seen.x;
  float halo = seen.y;
  float wide = seen.z;

  float gold = glow.r;
  float level = mix(clamp(light * 1.25, 0.0, 1.0), pow(light, 1.9), close);
  vec3 tone = mix(texture(u_ramp, vec2(level, 0.25)).rgb, texture(u_ramp, vec2(min(1.0, level + 0.18), 0.75)).rgb, gold);
  vec3 bloom = mix(texture(u_ramp, vec2(0.62, 0.25)).rgb, texture(u_ramp, vec2(0.6, 0.75)).rgb, gold);
  vec3 lit = tone * mix(smoothstep(0.12, 0.62, light) * (1.0 + 0.5 * gold), smoothstep(0.3, 0.92, light), close);
  lit += bloom * mix(0.5 * pow(halo, 1.6) + 0.35 * pow(wide, 1.5), 0.12 * pow(halo, 3.0), close);
  lit += bloom * gold * (0.16 * (1.0 - close) + 0.9 * glow.g) * smoothstep(0.35, 1.0, glow.r);
  // A little noise hides the steps between two dark shades.
  lit += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(lit, 0.0);
}`;

function compile(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No shader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`The light could not be drawn: ${gl.getProgramInfoLog(program)}`);
  return program;
}

const mercatorX = (lon: number) => (lon + 180) / 360;
const mercatorY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const latitudeAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/**
 * How far down the area's rows a point of the map lies, as `a·t + b·t² + c·t³` of its way down the map.
 * The exact latitude is too coarse in a graphics card's 32-bit numbers and drew stripes when close.
 */
export function rowCurve({ north, down }: Pick<LightArea, 'north' | 'down'>): [number, number, number] {
  const [top, bottom] = [mercatorY(north), mercatorY(north + down)];
  const [p, q] = [1 / 3, 2 / 3].map((t) => (latitudeAt(top + t * (bottom - top)) - north) / down);
  return [9 * p - 4.5 * q + 1, 18 * q - 22.5 * p - 4.5, 13.5 * (p - q) + 4.5];
}

/**
 * The night light as a MapLibre layer: NASA's 500 m cells, added to the dark
 * ground the way light adds up, with a halo from the same readings.
 */
export class LightLayer implements CustomLayerInterface {
  readonly id = 'town-light';
  readonly type = 'custom';
  readonly renderingMode = '2d';
  moment: LightMoment = { night: 0, film: null };
  private map: MapLibreMap | null = null;
  private program: WebGLProgram | null = null;
  private corners: WebGLVertexArrayObject | null = null;
  private readonly planes: { texture: WebGLTexture | null; area: LightArea }[] = [];
  private glowTexture: WebGLTexture | null = null;
  private rampTexture: WebGLTexture | null = null;
  private readonly waiting = new Map<number, { brightness: Uint8Array; area: LightArea }>();
  private readonly stamped: Uint8Array;
  private stampedChanged = true;
  private readonly coarse: { cols: number; rows: number };
  private readonly rows: [number, number, number];

  constructor(private readonly area: LightArea, private readonly ramps: Uint8Array) {
    this.coarse = { cols: Math.ceil(area.cols / COARSE), rows: Math.ceil(area.rows / COARSE) };
    this.rows = rowCurve(area);
    this.stamped = new Uint8Array(this.coarse.cols * this.coarse.rows * 2);
  }

  /** One night's brightness, cell by cell; a finer reading takes the place of a wider one. */
  setNight(index: number, brightness: Uint8Array, area: LightArea) {
    this.waiting.set(index, { brightness, area });
    this.map?.triggerRepaint();
  }

  /** Paints the returned lights that are shown. */
  setGlows(glows: Glow[]) {
    const { cols, rows } = this.coarse;
    this.stamped.fill(0);
    for (const { col, row, reach, shown, flash } of glows) {
      if (shown <= 0) continue;
      const [x, y, r] = [col / COARSE, row / COARSE, reach / COARSE];
      for (let j = Math.max(0, Math.floor(y - 2 * r)); j <= Math.min(rows - 1, Math.ceil(y + 2 * r)); j += 1) {
        for (let i = Math.max(0, Math.floor(x - 2 * r)); i <= Math.min(cols - 1, Math.ceil(x + 2 * r)); i += 1) {
          const distance = Math.hypot(i + 0.5 - x, j + 0.5 - y);
          const at = (j * cols + i) * 2;
          this.stamped[at] = Math.max(this.stamped[at], 255 * goldAt(distance, r) * shown);
          this.stamped[at + 1] = Math.max(this.stamped[at + 1], 255 * Math.exp(-((distance / r) ** 2)) * flash);
        }
      }
    }
    this.stampedChanged = true;
    this.map?.triggerRepaint();
  }

  show(moment: LightMoment) {
    this.moment = moment;
    this.map?.triggerRepaint();
  }

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    if (!(gl instanceof WebGL2RenderingContext)) throw new Error('WebGL 2 is needed.');
    this.map = map;
    this.program = compile(gl);
    this.corners = gl.createVertexArray();
    gl.bindVertexArray(this.corners);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(this.program, 'a_corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  render(gl: WebGLRenderingContext | WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    if (!(gl instanceof WebGL2RenderingContext) || !this.program) return;
    gl.activeTexture(gl.TEXTURE0);
    this.upload(gl);
    const { night, film } = this.moment;
    const last = this.planes.length - 1;
    const from = this.planes[film ? film.from : Math.floor(night)];
    const to = this.planes[film ? last : Math.min(Math.floor(night) + 1, last)];
    if (!from || !to) return;
    gl.useProgram(this.program);
    const textures = { u_from: from.texture, u_to: to.texture, u_glow: this.glowTexture, u_ramp: this.rampTexture };
    Object.entries(textures).forEach(([name, texture], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      this.uniform(gl, name, (at) => gl.uniform1i(at, unit));
    });
    const { cols, rows, west, north, across, down } = this.area;
    const gain = (area: LightArea) => (area.cols < cols ? WIDE_CELL : 1);
    const place = (name: string, area: LightArea) => this.uniform(gl, name, (at) =>
      gl.uniform4f(at, (west - area.west) / area.across, (north - area.north) / area.down, across / area.across, down / area.down));
    this.uniform(gl, 'u_matrix', (at) => gl.uniformMatrix4fv(at, false, defaultProjectionData.mainMatrix));
    this.uniform(gl, 'u_box', (at) => gl.uniform4f(at, mercatorX(west), mercatorY(north), mercatorX(west + across), mercatorY(north + down)));
    this.uniform(gl, 'u_cells', (at) => gl.uniform2f(at, cols, rows));
    this.uniform(gl, 'u_rows', (at) => gl.uniform3f(at, ...this.rows));
    place('u_from_grid', from.area);
    place('u_to_grid', to.area);
    this.uniform(gl, 'u_gain', (at) => gl.uniform2f(at, gain(from.area), gain(to.area)));
    this.uniform(gl, 'u_mix', (at) => gl.uniform1f(at, night - Math.floor(night)));
    this.uniform(gl, 'u_film', (at) => gl.uniform1f(at, film ? film.progress : -1));
    gl.bindVertexArray(this.corners);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  private uniform(gl: WebGL2RenderingContext, name: string, set: (at: WebGLUniformLocation | null) => void) {
    if (this.program) set(gl.getUniformLocation(this.program, name));
  }

  /** Textures are written here, inside MapLibre's own drawing turn, which puts its state back afterwards. */
  private upload(gl: WebGL2RenderingContext) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [index, { brightness, area }] of this.waiting) {
      gl.deleteTexture(this.planes[index]?.texture ?? null);
      this.planes[index] = { texture: this.texture(gl, gl.LINEAR_MIPMAP_LINEAR), area };
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, area.cols, area.rows, 0, gl.RED, gl.UNSIGNED_BYTE, brightness);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    this.waiting.clear();
    if (!this.rampTexture) {
      this.rampTexture = this.texture(gl, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.ramps);
    }
    if (this.stampedChanged) {
      this.glowTexture ??= this.texture(gl, gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, this.glowTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, this.coarse.cols, this.coarse.rows, 0, gl.RG, gl.UNSIGNED_BYTE, this.stamped);
      this.stampedChanged = false;
    }
  }

  private texture(gl: WebGL2RenderingContext, smaller: number) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smaller);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }
}
