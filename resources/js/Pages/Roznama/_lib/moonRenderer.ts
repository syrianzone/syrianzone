/**
 * Physically based NASA LRO Moon renderer ported from
 * `kde-moonphase-wallpaper/contents/shaders/moon.frag`.
 *
 * Uses the channel-packed near-side NASA SVS CGI Moon Kit texture
 * (`/assets/roznama/moon-normal.webp`, public domain: LROC WAC + LOLA LDEM_16):
 *   R = tangent-space normal X (east, 0.5 = flat)
 *   G = tangent-space normal Y (north/up, 0.5 = flat)
 *   B = lunar surface albedo luminance (Rec.709 sRGB)
 *
 * Cropped cleanly to the visible near-side longitude band `u ∈ [0.20, 0.80]`
 * (`[-108°, +108°]`), giving full optical-libration margin at a fraction of the
 * full-sphere file size.
 */
import type { MoonState } from '@/Lib/astronomy';

export const MOON_TEXTURE_URL = '/assets/roznama/moon-normal.webp';

/** Near-side equirectangular longitude crop bounds baked into moon-normal.webp. */
const U_MIN = 0.2;
const U_SPAN = 0.6;
const TAU = Math.PI * 2;

export interface MoonTextureData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface MoonRenderOptions {
  /** Crater normal-relief multiplier (default 1.85). */
  normalStrength?: number;
  /** Ambient earthshine illumination on the night hemisphere (default 0.065). */
  earthshine?: number;
  /** Optional subtle sky tint (0..1 RGB) blended gently into unlit deep shadow. */
  shadowTint?: readonly [number, number, number];
}

// Precomputed gamma LUTs avoid Math.pow inside the inner pixel loop.
const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  SRGB_TO_LIN[i] = Math.pow(i / 255, 2.2);
}

const LIN_LUT_SIZE = 1024;
const LIN_TO_SRGB = new Uint8Array(LIN_LUT_SIZE + 1);
for (let i = 0; i <= LIN_LUT_SIZE; i++) {
  LIN_TO_SRGB[i] = Math.round(Math.pow(i / LIN_LUT_SIZE, 1 / 2.2) * 255);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function linToByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 255;
  return LIN_TO_SRGB[Math.round(v * LIN_LUT_SIZE)];
}

let cachedTexturePromise: Promise<MoonTextureData | null> | null = null;

/** Load and decode the NASA LRO channel-packed texture once per browser session. */
export function loadMoonTexture(url = MOON_TEXTURE_URL): Promise<MoonTextureData | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  if (url === MOON_TEXTURE_URL && cachedTexturePromise) {
    return cachedTexturePromise;
  }

  const promise = new Promise<MoonTextureData | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h);
        resolve({ width: w, height: h, data: pixels.data });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  if (url === MOON_TEXTURE_URL) {
    cachedTexturePromise = promise;
  }
  return promise;
}

/**
 * Render the physically shaded NASA LRO Moon into an RGBA `Uint8ClampedArray`
 * buffer of dimensions `size × size`. Pure CPU math — works cleanly in every
 * browser without WebGL context limits or GPU memory overhead.
 */
export function renderMoonPixels(
  out: Uint8ClampedArray,
  size: number,
  texture: MoonTextureData,
  moon: Pick<MoonState, 'sunDirection' | 'librationLonRad' | 'librationLatRad'>,
  options: MoonRenderOptions = {},
): void {
  const normalStrength = Math.max(0, Math.min(4, options.normalStrength ?? 1.85));
  const earthshine = Math.max(0, Math.min(1, options.earthshine ?? 0.068));
  const tint = options.shadowTint;

  const { width: tw, height: th, data: tdata } = texture;
  const maxTx = tw - 1;
  const maxTy = th - 1;

  // Normalized sun direction
  const sLen = Math.hypot(moon.sunDirection.x, moon.sunDirection.y, moon.sunDirection.z) || 1;
  const lx = moon.sunDirection.x / sLen;
  const ly = moon.sunDirection.y / sLen;
  const lz = moon.sunDirection.z / sLen;

  // Precompute trig for optical libration rotations
  const lon = moon.librationLonRad;
  const lat = moon.librationLatRad;
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);
  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);

  const limbAA = Math.max(0.007, 2.8 / size);
  const invSize = 1 / size;

  for (let py = 0; py < size; py++) {
    const y = ((py + 0.5) * invSize - 0.5) * 2.04;
    const y2 = y * y;
    const rowOffset = py * size * 4;

    for (let px = 0; px < size; px++) {
      const x = ((px + 0.5) * invSize - 0.5) * 2.04;
      const r2 = x * x + y2;
      const idx = rowOffset + px * 4;

      if (r2 >= 1.0) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        continue;
      }

      const r = Math.sqrt(r2);
      const alpha = 1.0 - smoothstep(1.0 - limbAA, 1.0, r);
      if (alpha <= 0) {
        out[idx + 3] = 0;
        continue;
      }

      const nx = x;
      const ny = -y;
      const nz = Math.sqrt(Math.max(0, 1.0 - r2));

      // Rotate view normal into body-fixed lunar frame: rotateY(N, lon) then rotateX(..., -lat)
      const ryX = cosLon * nx + sinLon * nz;
      const ryY = ny;
      const ryZ = -sinLon * nx + cosLon * nz;

      const bx = ryX;
      const by = cosLat * ryY + sinLat * ryZ;
      const bz = -sinLat * ryY + cosLat * ryZ;

      const uFull = 0.5 + Math.atan2(bx, bz) / TAU;
      const v = Math.max(0, Math.min(1, 0.5 - Math.asin(Math.max(-1, Math.min(1, by))) / Math.PI));
      const uCrop = Math.max(0, Math.min(1, (uFull - U_MIN) / U_SPAN));

      // Bilinear sample from channel-packed NASA LRO texture
      const fx = uCrop * maxTx;
      const fy = v * maxTy;
      const x0 = fx | 0;
      const y0 = fy | 0;
      const x1 = x0 < maxTx ? x0 + 1 : maxTx;
      const y1 = y0 < maxTy ? y0 + 1 : maxTy;
      const wx = fx - x0;
      const wy = fy - y0;

      const i00 = (y0 * tw + x0) * 4;
      const i10 = (y0 * tw + x1) * 4;
      const i01 = (y1 * tw + x0) * 4;
      const i11 = (y1 * tw + x1) * 4;

      const w00 = (1 - wx) * (1 - wy);
      const w10 = wx * (1 - wy);
      const w01 = (1 - wx) * wy;
      const w11 = wx * wy;

      const sampleR = (tdata[i00] * w00 + tdata[i10] * w10 + tdata[i01] * w01 + tdata[i11] * w11) / 255;
      const sampleG = (tdata[i00 + 1] * w00 + tdata[i10 + 1] * w10 + tdata[i01 + 1] * w01 + tdata[i11 + 1] * w11) / 255;
      const sampleBByte = Math.round(
        tdata[i00 + 2] * w00 + tdata[i10 + 2] * w10 + tdata[i01 + 2] * w01 + tdata[i11 + 2] * w11,
      );

      // Reconstruct view-space tangent frame (T, Bt, N) matching moon.frag
      let tbx = bz;
      let tbz = -bx;
      const tbLen = Math.hypot(tbx, tbz);
      if (tbLen > 1e-4) {
        tbx /= tbLen;
        tbz /= tbLen;
      } else {
        tbx = 1;
        tbz = 0;
      }

      // rotateX(Tb, lat) -> rotateY(..., -lon)
      const rxX = tbx;
      const rxY = -sinLat * tbz;
      const rxZ = cosLat * tbz;

      let tx = cosLon * rxX - sinLon * rxZ;
      let ty = rxY;
      let tz = sinLon * rxX + cosLon * rxZ;

      const dotNT = nx * tx + ny * ty + nz * tz;
      tx -= nx * dotNT;
      ty -= ny * dotNT;
      tz -= nz * dotNT;
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-4) {
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;
      } else {
        tx = 1;
        ty = 0;
        tz = 0;
      }

      const btx = ny * tz - nz * ty;
      const bty = nz * tx - nx * tz;
      const btz = nx * ty - ny * tx;

      // Tangent-space crater normal scaled near limb to prevent grazing spikes
      const limbFade = 0.35 + 0.65 * smoothstep(0.0, 0.25, nz);
      const ntx = (sampleR * 2 - 1) * normalStrength * limbFade;
      const nty = (sampleG * 2 - 1) * normalStrength * limbFade;
      const ntz = Math.sqrt(Math.max(0, 1 - Math.min(0.98, ntx * ntx + nty * nty)));

      let nlx = tx * ntx + btx * nty + nx * ntz;
      let nly = ty * ntx + bty * nty + ny * ntz;
      let nlz = tz * ntx + btz * nty + nz * ntz;
      const nlLen = Math.hypot(nlx, nly, nlz) || 1;
      nlx /= nlLen;
      nly /= nlLen;
      nlz /= nlLen;

      // Lommel-Seeliger + Lambert regolith BRDF (moon.frag §6)
      const mu0 = Math.max(0, nlx * lx + nly * ly + nlz * lz);
      const mu = Math.max(0, nz);
      const ls = mu0 / Math.max(mu0 + mu, 1e-4);
      const diffuse = (ls * 1.6 * 0.65 + mu0 * 0.35) * smoothstep(-0.02, 0.06, mu0);

      // Earthshine + subtle ambient on the unlit hemisphere (moon.frag §7)
      const night = 1.0 - smoothstep(-0.03, 0.1, mu0);
      const earth = earthshine * night * (0.55 + 0.45 * mu);
      const light = diffuse + 0.008 + earth;

      // Linear albedo luminance with warm lunar tint from moon.frag
      const baseLin = SRGB_TO_LIN[Math.max(0, Math.min(255, sampleBByte))];
      let cr = baseLin * 1.045 * light;
      let cg = baseLin * 1.0 * light;
      let cb = baseLin * 0.885 * light;

      if (tint && night > 0.01) {
        const k = 0.014 * night;
        cr += tint[0] * k;
        cg += tint[1] * k;
        cb += tint[2] * k;
      }

      // Film-style highlight rolloff + sRGB encode (moon.frag §8)
      cr *= 1.16;
      cg *= 1.16;
      cb *= 1.16;
      cr = cr / (1 + cr * 0.35);
      cg = cg / (1 + cg * 0.35);
      cb = cb / (1 + cb * 0.35);

      out[idx] = linToByte(cr);
      out[idx + 1] = linToByte(cg * 0.994);
      out[idx + 2] = linToByte(cb * 0.985);
      out[idx + 3] = Math.round(alpha * 255);
    }
  }
}

/** Convenience wrapper that paints the NASA Moon directly onto an HTMLCanvasElement. */
export function drawMoonToCanvas(
  canvas: HTMLCanvasElement,
  texture: MoonTextureData,
  moon: Pick<MoonState, 'sunDirection' | 'librationLonRad' | 'librationLatRad'>,
  size = 384,
  options: MoonRenderOptions = {},
): boolean {
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const img = ctx.createImageData(size, size);
  renderMoonPixels(img.data, size, texture, moon, options);
  ctx.putImageData(img, 0, 0);
  return true;
}
