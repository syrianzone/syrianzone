import { useSyncExternalStore } from 'react';
import { useClientHints } from '@/Lib/clientHints';
import { Monitor, Sun, Moon, Palette, type LucideIcon } from 'lucide-react';
import themeData from '../../data/themes.json';
import ogTokens from '../../og/tokens.json';

// The registry, the storage keys and the font defaults live in
// resources/data/themes.json so the pre-paint script (resources/views/app.blade.php)
// and this module read the same record. <html> carries data-theme (the applied
// theme id) and data-scheme (its light/dark scheme) together; CSS keys the shared
// dark tokens and Tailwind's dark: variant off data-scheme alone.

export interface PrioritiesPalette {
  gradient: string;
  accentBg: string;
  accentText: string;
  badgeBg: string;
  headerSubtitle: string;
  urlText: string;
}

export interface ThemeConfig {
  id: string;
  nameAr: string;
  nameEn: string;
  shortNameAr?: string;
  emoji: string;
  icon: LucideIcon;
  isDark: boolean;
  /** Swatch background for the theme picker: the theme's --background. */
  bg: string;
  /** Swatch accent for the theme picker: the theme's --primary. */
  primary: string;
  group: 'system' | 'standard' | 'heritage' | 'madar';
  priorities?: PrioritiesPalette;
}

export const THEME_KEY = themeData.theme.key;
/** The cookie that mirrors THEME_KEY for the server (App\\Support\\ClientHints). */
export const THEME_COOKIE = themeData.theme.cookie;
export const SYSTEM_THEME = themeData.theme.system;
export const SYSTEM_THEME_DEFAULTS = themeData.theme.defaults;

const THEME_ICONS: Record<string, LucideIcon> = {
  monitor: Monitor,
  sun: Sun,
  moon: Moon,
  palette: Palette,
};

type ThemeEntry = (typeof themeData.themes)[number];

function isThemeGroup(value: string): value is ThemeConfig['group'] {
  return value === 'system' || value === 'standard' || value === 'heritage' || value === 'madar';
}

function toThemeConfig(entry: ThemeEntry): ThemeConfig {
  const icon = THEME_ICONS[entry.icon];
  if (!icon) throw new Error(`themes.json: theme "${entry.id}" names an unknown icon "${entry.icon}"`);
  if (!isThemeGroup(entry.group)) throw new Error(`themes.json: theme "${entry.id}" names an unknown group "${entry.group}"`);
  return {
    id: entry.id,
    nameAr: entry.nameAr,
    nameEn: entry.nameEn,
    ...('shortNameAr' in entry ? { shortNameAr: entry.shortNameAr } : {}),
    emoji: entry.emoji,
    icon,
    isDark: entry.isDark,
    bg: entry.bg,
    primary: entry.primary,
    group: entry.group,
    ...('priorities' in entry ? { priorities: entry.priorities } : {}),
  };
}

export const THEME_REGISTRY: ThemeConfig[] = themeData.themes.map(toThemeConfig);

export function getThemeById(id: string): ThemeConfig | undefined {
  return THEME_REGISTRY.find((t) => t.id === id);
}

export interface ShareCardPalette {
  /** The `light` theme draws a dark-on-light card; every other theme is the reverse. */
  isLight: boolean;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  /** Panel fill and hairline inside the card. */
  cardBg: string;
  cardBorder: string;
}

/**
 * The text palette a 360×640 story card draws on its `priorities` gradient. The
 * gradient is a theme record; these sets are not — the card is painted by
 * html2canvas, which cannot read CSS tokens — so they live here once and both
 * share cards (`Compass/components/CompassShareCard`, `PrioritiesApp`) read them
 * instead of keeping a copy each.
 */
export function shareCardPalette(themeId: string): ShareCardPalette {
  const isLight =
    themeId === 'light' ||
    themeId === 'nili' ||
    themeId === 'qashani' ||
    themeId === 'limestone' ||
    themeId === 'jasmine';
  return isLight
    ? {
        isLight,
        textPrimary: '#0f172a',
        textSecondary: '#475569',
        textMuted: '#64748b',
        cardBg: 'rgba(255,255,255,0.75)',
        cardBorder: 'rgba(203,213,225,0.8)',
      }
    : {
        isLight,
        textPrimary: '#ffffff',
        textSecondary: '#94a3b8',
        textMuted: 'rgba(255,255,255,0.5)',
        cardBg: 'rgba(15,23,42,0.5)',
        cardBorder: 'rgba(148,163,184,0.22)',
      };
}

export interface ShareBrandTokens {
  themeId: 'nili' | 'nili-night';
  isDark: boolean;
  ground: string;
  card: string;
  mutedSurface: string;
  border: string;
  ink: string;
  muted: string;
  primary: string;
  primaryRgb: string;
  primaryForeground: string;
  node: string;
  nodeSoft: string;
  nodeInk: string;
  orbit: string;
  bowl: string;
  success: string;
  warning: string;
  info: string;
  destructive: string;
}

type OgColourway = (typeof ogTokens)['light'];

const hexToRgbTriplet = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');

function shareTokensFrom(c: OgColourway, themeId: 'nili' | 'nili-night', isDark: boolean): ShareBrandTokens {
  return {
    themeId,
    isDark,
    ground: c.background,
    card: c.card,
    mutedSurface: c.muted,
    border: c.border,
    ink: c.foreground,
    muted: c.mutedForeground,
    primary: c.primary,
    primaryRgb: hexToRgbTriplet(c.primary),
    primaryForeground: c.primaryForeground,
    node: c.node,
    nodeSoft: c.nodeSoft,
    nodeInk: c.nodeInk,
    orbit: c.orbit,
    bowl: c.bowl,
    success: c.success,
    warning: c.warning,
    info: c.info,
    destructive: c.destructive,
  };
}

// The same colours the server-drawn share cards use (resources/og/tokens.json,
// exported from app.css by `npm run og:tokens`), so a downloaded image and a
// link preview of the same page cannot drift apart.
const MADAR_SHARE_LIGHT = shareTokensFrom(ogTokens.light, 'nili', false);
const MADAR_SHARE_DARK = shareTokensFrom(ogTokens.dark, 'nili-night', true);

/**
 * Concrete hex/rgb tokens for the Madar share-image system (matching
 * `resources/og/tokens.json`), safe for html2canvas-pro and 2D Canvas without
 * relying on CSS custom properties.
 */
export function resolveShareBrandTokens(themeId?: string): ShareBrandTokens {
  if (themeId === 'nili-night') return MADAR_SHARE_DARK;
  if (themeId === 'nili') return MADAR_SHARE_LIGHT;
  const theme = themeId ? getThemeById(themeId) : undefined;
  return theme?.isDark ? MADAR_SHARE_DARK : MADAR_SHARE_LIGHT;
}

export type ColorScheme = 'light' | 'dark';

function colorSchemeOf(themeId: string): ColorScheme {
  return getThemeById(themeId)?.isDark ? 'dark' : 'light';
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getThemePreference(): string {
  try {
    return localStorage.getItem(THEME_KEY) || SYSTEM_THEME;
  } catch {
    return SYSTEM_THEME;
  }
}

export function resolveTheme(pref: string): string {
  return pref === SYSTEM_THEME
    ? (darkQuery().matches ? SYSTEM_THEME_DEFAULTS.dark : SYSTEM_THEME_DEFAULTS.light)
    : pref;
}

// Apply the resolved theme id and its scheme together. The scheme also drives
// <meta name="color-scheme"> so native UI and the canvas match; no-ops without a
// document (SSR) or without the meta. The blade pre-paint script does the same
// before first paint; this covers switches after load.
function applyThemeAttributes(themeId: string) {
  if (typeof document === 'undefined') return;
  const scheme = colorSchemeOf(themeId);
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);
  root.setAttribute('data-scheme', scheme);
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute('content', scheme);
}

/**
 * Mirror a stored preference into its cookie, so the server renders the next
 * page with it (App\\Support\\ClientHints) and hydration changes nothing. The
 * pre-paint script in app.blade.php does the same on every load.
 */
export function writePreferenceCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax${secure}`;
}

export function applyTheme(pref: string) {
  try { localStorage.setItem(THEME_KEY, pref); } catch {}
  writePreferenceCookie(THEME_COOKIE, pref);
  applyThemeAttributes(resolveTheme(pref));
  notifyThemeChanged();
}

// Follow the device scheme while the preference is 'system', and a theme picked
// in another tab (the `storage` event only fires in the other tabs). Call once
// at boot.
export function watchSystemTheme(): () => void {
  const query = darkQuery();
  const onChange = () => {
    if (getThemePreference() === SYSTEM_THEME) {
      applyThemeAttributes(resolveTheme(SYSTEM_THEME));
      notifyThemeChanged();
    }
  };
  const onStorage = (event: StorageEvent) => {
    // key is null when another tab cleared storage altogether
    if (event.key !== THEME_KEY && event.key !== null) return;
    applyThemeAttributes(resolveTheme(getThemePreference()));
    notifyThemeChanged();
  };
  query.addEventListener('change', onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    query.removeEventListener('change', onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function getColorScheme(): ColorScheme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-scheme') === 'dark' ? 'dark' : 'light';
}

function subscribeToScheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] });
  return () => observer.disconnect();
}

/**
 * The theme id the server expects the page to render with: the stored
 * preference it read from the cookie, or the light default under `'system'`
 * (the device scheme never reaches the server). React re-reads the document
 * right after hydration, so a wrong guess only costs a re-render.
 */
function useServerThemeId(): string {
  const { theme } = useClientHints();
  return theme !== SYSTEM_THEME && getThemeById(theme) ? theme : SYSTEM_THEME_DEFAULTS.light;
}

/**
 * The scheme currently applied to the document, re-rendering on every theme
 * change. The server snapshot is the scheme of the theme the server expects
 * (`useServerThemeId`), so SSR markup hydrates unchanged.
 */
export function useColorScheme(): ColorScheme {
  const serverScheme = colorSchemeOf(useServerThemeId());
  return useSyncExternalStore(subscribeToScheme, getColorScheme, () => serverScheme);
}

/** The theme id currently applied to the document (`data-theme`). */
export function getThemeId(): string {
  if (typeof document === 'undefined') return SYSTEM_THEME_DEFAULTS.light;
  return document.documentElement.getAttribute('data-theme') || SYSTEM_THEME_DEFAULTS.light;
}

// `applyTheme` also reports here, because picking 'system' while already on the
// resolved theme changes the preference without changing the attribute.
const themeListeners = new Set<() => void>();

function notifyThemeChanged(): void {
  for (const listener of themeListeners) listener();
}

function subscribeToTheme(onChange: () => void): () => void {
  themeListeners.add(onChange);
  const observer =
    typeof document === 'undefined'
      ? null
      : new MutationObserver(onChange);
  observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => {
    themeListeners.delete(onChange);
    observer?.disconnect();
  };
}

/**
 * The theme id the page is rendering with, reactive. Use it instead of reading
 * `data-theme` yourself: a share card, a palette lookup or a preview all want
 * the applied theme, and the server snapshot is the theme the server expects
 * (`useServerThemeId`) so SSR markup hydrates unchanged.
 */
export function useThemeId(): string {
  const serverThemeId = useServerThemeId();
  return useSyncExternalStore(subscribeToTheme, getThemeId, () => serverThemeId);
}

/**
 * The stored theme preference (`'system'` or a registry id), reactive — the
 * appearance menu's pressed state. Distinct from `useThemeId()`: under
 * `'system'` the applied id is whatever the device scheme resolved to. The
 * server snapshot is the preference the server read from the theme cookie, so
 * the navbar swatch the server renders is the one the browser keeps.
 */
export function useThemePreference(): string {
  const serverPreference = useClientHints().theme;
  return useSyncExternalStore(subscribeToTheme, getThemePreference, () => serverPreference);
}

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** An app.css token value (`203 13.3% 11.8%`, alpha optional) as channels. */
export function parseHslToken(value: string): Rgba | null {
  const match = value.trim().match(/^([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:\s*\/\s*([\d.]+)%)?$/);
  if (!match) return null;
  const hue = Number(match[1]) / 30;
  const saturation = Number(match[2]) / 100;
  const lightness = Number(match[3]) / 100;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255);
  };
  return {
    r: channel(0),
    g: channel(8),
    b: channel(4),
    a: match[4] === undefined ? 1 : Number(match[4]) / 100,
  };
}

function readTokenChannels(variable: string, themeId?: string): Rgba | null {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  if (themeId !== undefined && root.getAttribute('data-theme') !== themeId) return null;
  return parseHslToken(getComputedStyle(root).getPropertyValue(variable));
}

/**
 * A live CSS token as a usable CSS colour, for renderers that must show the
 * colour the page is actually using (share images). Pass the theme id the
 * renderer was built for so a not-yet-applied theme falls back to its palette
 * instead of mixing two themes. Null on the server.
 */
export function readThemeColor(variable: string, themeId?: string): string | null {
  const color = readTokenChannels(variable, themeId);
  if (!color) return null;
  return color.a === 1
    ? `rgb(${color.r}, ${color.g}, ${color.b})`
    : `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`;
}

/** The same token as `r, g, b`, for renderers that compose their own rgba(). */
export function readThemeRgb(variable: string, themeId?: string): string | null {
  const color = readTokenChannels(variable, themeId);
  return color ? `${color.r}, ${color.g}, ${color.b}` : null;
}

/** `#5a714a` -> `90, 113, 74`, the channel form share cards compose rgba() from. */
export function hexToRgbString(hex: string): string {
  const digits = hex.replace('#', '');
  const full = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits;
  const value = Number.parseInt(full, 16);
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
}
