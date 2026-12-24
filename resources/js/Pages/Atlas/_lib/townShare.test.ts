import { describe, expect, it } from 'vitest';
import { drawSources } from './townShare';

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
