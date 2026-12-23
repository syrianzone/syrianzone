import { MEDIA_BASE } from '@/Lib/media';

export { MEDIA_BASE, mediaUrl } from '@/Lib/media';

/** Shown when a government app has no icon of its own. */
export const DEFAULT_GOVAPP_ICON = `${MEDIA_BASE}/govapps/mofa/icon.webp`;

/**
 * The address to show after `failures` failed loads: the app's own icon, then
 * the default icon, then null (show the placeholder). Never repeats an address,
 * so a broken host cannot make an image retry forever.
 */
export function govAppIconSrc(icon: string | null | undefined, failures: number): string | null {
    const sources = icon && icon !== DEFAULT_GOVAPP_ICON ? [icon, DEFAULT_GOVAPP_ICON] : [DEFAULT_GOVAPP_ICON];

    return sources[failures] ?? null;
}
