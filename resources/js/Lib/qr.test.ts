import { describe, expect, it } from 'vitest';
import { encodeQrMatrix, qrMatrixToSvgPath } from './qr';

describe('ISO/IEC 18004 QR code encoder', () => {
  it('encodes short and checklist deep-link URLs into valid QR matrices with finder patterns', () => {
    const urls = [
      'https://syrian.zone/aman',
      'https://syrian.zone/aman/checklist?list=post_sanctions_cleanup',
      'https://syrian.zone/aman/checklist?list=whatsapp_lockdown',
      'https://syrian.zone/aman/checklist?list=wallet_card_safety',
      'https://syrian.zone/aman/checklist?list=parents_phone_setup',
    ];

    for (const url of urls) {
      const matrix = encodeQrMatrix(url);
      expect(matrix.size).toBe(matrix.version * 4 + 17);
      expect(matrix.modules).toHaveLength(matrix.size);

      // Verify all three 7x7 finder pattern corners are solid dark 3x3 centers.
      const corners = [
        [0, 0],
        [0, matrix.size - 7],
        [matrix.size - 7, 0],
      ];
      for (const [r0, c0] of corners) {
        expect(matrix.modules[r0][c0]).toBe(true);
        expect(matrix.modules[r0 + 3][c0 + 3]).toBe(true);
        expect(matrix.modules[r0 + 1][c0 + 1]).toBe(false);
      }

      // Verify fixed dark module at (size - 8, 8).
      expect(matrix.modules[matrix.size - 8][8]).toBe(true);

      const { path, viewBoxSize } = qrMatrixToSvgPath(matrix, 2);
      expect(viewBoxSize).toBe(matrix.size + 4);
      expect(path.startsWith('M')).toBe(true);
    }
  });

  it('scales across Version 1 to Version 10 cleanly and rejects oversized payloads', () => {
    expect(encodeQrMatrix('hi').version).toBe(1);
    expect(encodeQrMatrix('https://syrian.zone/aman/checklist?list=post_sanctions_cleanup').version).toBe(4);
    expect(encodeQrMatrix('a'.repeat(130)).version).toBe(8);
    expect(() => encodeQrMatrix('a'.repeat(250))).toThrow();
  });
});
