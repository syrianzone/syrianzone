import { describe, expect, it } from 'vitest';
import { WINDOW } from './townLights';
import { drawSources, showsGold } from './townShare';

/** A pen that writes every letter half as wide as the font is tall, and remembers where. */
function pen() {
  const lines: { left: number; right: number; text: string }[] = [];
  const context = {
    font: '',
    fillStyle: '',
    measureText: (text: string) => ({ width: text.length * 0.5 * Number(/([\d.]+)px/.exec(context.font)?.[1]) }),
    fillText: (text: string, right: number) => lines.push({ text, right, left: right - context.measureText(text).width }),
  };
  return { context: context as unknown as CanvasRenderingContext2D, lines };
}

describe('the sources under a town’s picture', () => {
  it.each(['أيلول 2026', 'تشرين الثاني 2026', 'كانون الأول 2024 – تشرين الثاني 2026'])('stay clear of the logo with %s', (period) => {
    const { context, lines } = pen();
    drawSources(context, [`العائدون من كانون الأول 2024 إلى ${period}: المنظمة الدولية للهجرة`, 'الضوء: NASA Black Marble'], 760);
    expect(lines).toHaveLength(2);
    for (const { left, right } of lines) {
      expect(left).toBeGreaterThanOrEqual(64);
      expect(right).toBeLessThanOrEqual(760 - 48);
    }
  });
});

describe('the key to the gold on a town’s picture', () => {
  /** One lit cell near a light that came back, so many cells from the town. */
  const seen = (cols: number, level: number, share = 1) => {
    const cells = WINDOW.cols * WINDOW.rows;
    const at = (WINDOW.rows / 2) * WINDOW.cols + WINDOW.cols / 2 + cols;
    return showsGold(new Uint8Array(cells).fill(level, at, at + 1), new Float32Array(cells).fill(share, at, at + 1));
  };

  it('is there when gold can be seen', () => {
    expect(seen(25, 200)).toBe(true);
  });

  it('is not there for gold beside the picture, or too faint to see', () => {
    expect(seen(40, 200)).toBe(false);
    expect(seen(25, 40)).toBe(false);
    expect(seen(25, 85, 0.6)).toBe(false);
  });
});
