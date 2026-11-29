import { useSyncExternalStore } from 'react';
import themeData from '../../data/themes.json';
import { useClientHints } from '@/Lib/clientHints';
import { writePreferenceCookie } from '@/Lib/theme';

export const FONT_KEY = themeData.font.key;
/** The cookie that mirrors FONT_KEY for the server (App\\Support\\ClientHints). */
export const FONT_COOKIE = themeData.font.cookie;

export type FontPreference = 'ibm-plex' | 'system';

function isFontPreference(value: string | null | undefined): value is FontPreference {
  return value === 'system' || value === 'ibm-plex';
}

function defaultFont(cohort: 'syrian' | 'other'): FontPreference {
  const value = themeData.font.defaults[cohort];
  if (!isFontPreference(value)) {
    throw new Error(`themes.json: font.defaults.${cohort} is not a font id`);
  }
  return value;
}

export function getFontPreference(isSyrianIp?: boolean): FontPreference {
  try {
    const saved = localStorage.getItem(FONT_KEY);
    if (isFontPreference(saved)) {
      return saved;
    }
    const defaultSyrian = isSyrianIp ?? (typeof window !== 'undefined' && Boolean((window as Window & { IS_SYRIAN_IP?: boolean }).IS_SYRIAN_IP));
    return defaultSyrian ? defaultFont('syrian') : defaultFont('other');
  } catch {
    return defaultFont('other');
  }
}

export function applyFont(font: FontPreference) {
  try {
    localStorage.setItem(FONT_KEY, font);
  } catch {}
  writePreferenceCookie(FONT_COOKIE, font);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-font', font);
  }
}

/**
 * Apply a font picked in another tab (the `storage` event only fires in the
 * other tabs). Call once at boot.
 */
export function watchFontStorage(): () => void {
  const onStorage = (event: StorageEvent) => {
    // key is null when another tab cleared storage altogether
    if (event.key !== FONT_KEY && event.key !== null) return;
    document.documentElement.setAttribute('data-font', getFontPreference());
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

function subscribeToFont(onChange: () => void): () => void {
  const observer =
    typeof document === 'undefined'
      ? null
      : new MutationObserver(onChange);
  observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-font'] });
  return () => observer?.disconnect();
}

/**
 * The font currently applied to the document, reactive — the appearance menu's
 * pressed state. Read it here instead of observing `data-font` yourself; the
 * server snapshot is the font the server read from the request (the cookie, or
 * the visitor's cohort default) so SSR markup hydrates unchanged.
 */
export function useFontPreference(): FontPreference {
  const { font } = useClientHints();
  const serverFont = isFontPreference(font) ? font : defaultFont('other');
  return useSyncExternalStore(subscribeToFont, getFontPreference, () => serverFont);
}
