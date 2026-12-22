import { describe, expect, it } from 'vitest';
import { renderMoonPixels, type MoonTextureData } from './moonRenderer';

function syntheticFlatTexture(width = 32, height = 16): MoonTextureData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 128;     // flat nx = 0
    data[i + 1] = 128; // flat ny = 0
    data[i + 2] = 180; // uniform mid-bright lunar regolith albedo
    data[i + 3] = 255;
  }
  return { width, height, data };
}

function lumaAt(buf: Uint8ClampedArray, size: number, px: number, py: number): number {
  const idx = (py * size + px) * 4;
  return (buf[idx] + buf[idx + 1] + buf[idx + 2]) / 3;
}

describe('NASA LRO moonRenderer', () => {
  const size = 64;
  const tex = syntheticFlatTexture();

  it('produces transparent corners outside the lunar disc and opaque center pixels', () => {
    const out = new Uint8ClampedArray(size * size * 4);
    renderMoonPixels(out, size, tex, {
      sunDirection: { x: 0, y: 0, z: 1 },
      librationLonRad: 0,
      librationLatRad: 0,
    });

    // Corner is outside the unit disk
    expect(out[3]).toBe(0);
    // Center is opaque and brightly lit at Full Moon
    const centerAlpha = out[(32 * size + 32) * 4 + 3];
    expect(centerAlpha).toBe(255);
    expect(lumaAt(out, size, 32, 32)).toBeGreaterThan(140);
  });

  it('lights the right hemisphere at First Quarter and the left hemisphere at Last Quarter', () => {
    const fq = new Uint8ClampedArray(size * size * 4);
    renderMoonPixels(fq, size, tex, {
      sunDirection: { x: 1, y: 0, z: 0 },
      librationLonRad: 0,
      librationLatRad: 0,
    });
    expect(lumaAt(fq, size, 48, 32)).toBeGreaterThan(lumaAt(fq, size, 16, 32) + 80);

    const lq = new Uint8ClampedArray(size * size * 4);
    renderMoonPixels(lq, size, tex, {
      sunDirection: { x: -1, y: 0, z: 0 },
      librationLonRad: 0,
      librationLatRad: 0,
    });
    expect(lumaAt(lq, size, 16, 32)).toBeGreaterThan(lumaAt(lq, size, 48, 32) + 80);
  });

  it('keeps the New Moon dim with subtle earthshine across the disc', () => {
    const nm = new Uint8ClampedArray(size * size * 4);
    renderMoonPixels(nm, size, tex, {
      sunDirection: { x: 0, y: 0, z: -1 },
      librationLonRad: 0,
      librationLatRad: 0,
    });
    const center = lumaAt(nm, size, 32, 32);
    expect(center).toBeGreaterThan(15);
    expect(center).toBeLessThan(95);
  });
});
