import { useMemo } from 'react';
import { readThemeColor, useColorScheme, useThemeId, type ColorScheme } from '@/Lib/theme';

export interface JisrMapPalette {
  scheme: ColorScheme;
  ocean: string;
  coastHalo: string;
  graticule: string;
  land: string;
  landBorder: string;
  disputedFill: string;
  disputedLine: string;
  syriaFill: string;
  syriaBorder: string;
  targetFill: string;
  targetBorder: string;
  optimalFill: string;
  optimalBorder: string;
  alternativeFill: string;
  alternativeBorder: string;
  unrelatedFill: string;
  unrelatedBorder: string;
  revealedFill: string;
  revealedBorder: string;
  tourWinRibbon: string;
  tourWinGlow: string;
  tourSurrenderRibbon: string;
  tourSurrenderGlow: string;
  bridgeIdle: string;
  bridgeIdleGlow: string;
  bridgeHalf: string;
  bridgeHalfGlow: string;
  bridgeActive: string;
  bridgeActiveGlow: string;
  bridgeWinning: string;
  bridgeWinningGlow: string;
  bridgeCasing: string;
  bridgeFilament: string;
  labelText: string;
  labelHalo: string;
  microRing: string;
}

/**
 * Resolve concrete map colors from the active Syrian Zone theme tokens so the
 * WebGL map harmonizes with all 14 themes (`nili`, `nili-night`, `qashani`,
 * `basalt`, `high-contrast`, etc.) and supports an optional Okabe-Ito
 * color-blind-safe classification palette.
 */
export function resolveJisrMapPalette(
  scheme: ColorScheme,
  colorBlindMode: boolean,
): JisrMapPalette {
  const isDark = scheme === 'dark';
  const primary = readThemeColor('--primary') ?? (isDark ? '#7ba36e' : '#3d5a3b');
  const success = readThemeColor('--success') ?? (isDark ? '#22c55e' : '#0f7a4d');
  const warning = readThemeColor('--warning') ?? (isDark ? '#f59e0b' : '#b45309');
  const destructive = readThemeColor('--destructive') ?? (isDark ? '#ef4444' : '#b91c1c');
  const info = readThemeColor('--info') ?? (isDark ? '#38bdf8' : '#1d6fa5');
  const card = readThemeColor('--card') ?? (isDark ? '#1e2636' : '#f7f5ee');
  const border = readThemeColor('--border') ?? (isDark ? '#334155' : '#cfc9bc');
  const foreground = readThemeColor('--foreground') ?? (isDark ? '#f8fafc' : '#18181b');

  const optimalFill = colorBlindMode
    ? (isDark ? '#38bdf8' : '#0072b2')
    : (isDark ? '#22c55e' : success);
  const optimalBorder = colorBlindMode
    ? (isDark ? '#7dd3fc' : '#004c7a')
    : (isDark ? '#4ade80' : '#0b5c39');

  const alternativeFill = colorBlindMode
    ? (isDark ? '#fbbf24' : '#e69f00')
    : (isDark ? '#f59e0b' : warning);
  const alternativeBorder = colorBlindMode
    ? (isDark ? '#fde68a' : '#9a6700')
    : (isDark ? '#fbbf24' : '#8a4006');

  const unrelatedFill = colorBlindMode
    ? (isDark ? '#f472b6' : '#cc338b')
    : (isDark ? '#ef4444' : destructive);
  const unrelatedBorder = colorBlindMode
    ? (isDark ? '#f9a8d4' : '#941e63')
    : (isDark ? '#f87171' : '#8f1919');

  const syriaFill = colorBlindMode ? (isDark ? '#a78bfa' : '#6d28d9') : primary;
  const syriaBorder = isDark ? '#f8fafc' : '#0f172a';
  const targetFill = colorBlindMode ? (isDark ? '#2dd4bf' : '#0f766e') : info;
  const targetBorder = isDark ? '#e0f2fe' : '#0c4a6e';

  return {
    scheme,
    ocean: isDark ? '#0c1829' : '#d2e4f3',
    coastHalo: isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(14, 116, 144, 0.18)',
    graticule: isDark ? 'rgba(148, 163, 184, 0.13)' : 'rgba(30, 58, 95, 0.10)',
    land: card,
    landBorder: border,
    disputedFill: isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.25)',
    disputedLine: isDark ? '#94a3b8' : '#64748b',
    syriaFill,
    syriaBorder,
    targetFill,
    targetBorder,
    optimalFill,
    optimalBorder,
    alternativeFill,
    alternativeBorder,
    unrelatedFill,
    unrelatedBorder,
    revealedFill: isDark ? '#38bdf8' : '#0284c7',
    revealedBorder: isDark ? '#bae6fd' : '#075985',
    tourWinRibbon: isDark ? '#fde047' : '#ca8a04',
    tourWinGlow: isDark ? 'rgba(253, 224, 71, 0.55)' : 'rgba(202, 138, 4, 0.45)',
    tourSurrenderRibbon: isDark ? '#38bdf8' : '#0284c7',
    tourSurrenderGlow: isDark ? 'rgba(56, 189, 248, 0.52)' : 'rgba(2, 132, 199, 0.40)',
    bridgeIdle: isDark ? '#38bdf8' : '#0369a1',
    bridgeIdleGlow: isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(3, 105, 161, 0.18)',
    bridgeHalf: isDark ? '#fbbf24' : '#d97706',
    bridgeHalfGlow: isDark ? 'rgba(251, 191, 36, 0.42)' : 'rgba(217, 119, 6, 0.30)',
    bridgeActive: isDark ? '#34d399' : '#059669',
    bridgeActiveGlow: isDark ? 'rgba(52, 211, 153, 0.48)' : 'rgba(5, 150, 105, 0.34)',
    bridgeWinning: isDark ? '#fde047' : '#ca8a04',
    bridgeWinningGlow: isDark ? 'rgba(253, 224, 71, 0.65)' : 'rgba(202, 138, 4, 0.48)',
    bridgeCasing: isDark ? 'rgba(12, 24, 41, 0.85)' : 'rgba(255, 255, 255, 0.88)',
    bridgeFilament: isDark ? '#f8fafc' : '#fefce8',
    labelText: foreground,
    labelHalo: isDark ? 'rgba(12, 24, 41, 0.94)' : 'rgba(255, 255, 255, 0.94)',
    microRing: isDark ? '#0c1829' : '#ffffff',
  };
}

export function useJisrMapPalette(colorBlindMode: boolean): JisrMapPalette {
  const scheme = useColorScheme();
  const themeId = useThemeId();
  return useMemo(
    () => resolveJisrMapPalette(scheme, colorBlindMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scheme, themeId, colorBlindMode],
  );
}

/**
 * Create a crisp diagonal stripe pattern ImageData for MapLibre `fill-pattern`.
 */
export function makeDiagonalHatch(
  strokeColor: string,
  fillColor: string,
  size = 12,
  lineWidth = 2.2,
): { width: number; height: number; data: Uint8Array } {
  if (typeof document === 'undefined') {
    return { width: size, height: size, data: new Uint8Array(size * size * 4) };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: size, height: size, data: new Uint8Array(size * size * 4) };
  }
  ctx.fillStyle = fillColor;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(-size, size);
  ctx.lineTo(size, -size);
  ctx.moveTo(0, size);
  ctx.lineTo(size, 0);
  ctx.moveTo(0, 2 * size);
  ctx.lineTo(2 * size, 0);
  ctx.stroke();

  const img = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: new Uint8Array(img.data.buffer) };
}
