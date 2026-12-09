/**
 * Lightweight flag helpers:
 * - Syria always uses Syrian Zone's official 3-star green-white-black SVG flag
 *   already hosted in `public/syid-assets/downloads/syrian-flag.svg`.
 * - Every other country/territory renders its standard Unicode regional-indicator
 *   flag emoji with zero external assets or dependencies.
 */
export const SYRIAN_FLAG_SVG_URL = '/syid-assets/downloads/syrian-flag.svg';

const REGIONAL_INDICATOR_A = 0x1f1e6;

export function countryFlagEmoji(code: string): string {
  const upper = code.trim().toUpperCase();
  if (upper.length !== 2) return '🏳️';
  const c0 = upper.charCodeAt(0) - 65;
  const c1 = upper.charCodeAt(1) - 65;
  if (c0 < 0 || c0 > 25 || c1 < 0 || c1 > 25) return '🏳️';
  return String.fromCodePoint(REGIONAL_INDICATOR_A + c0, REGIONAL_INDICATOR_A + c1);
}
