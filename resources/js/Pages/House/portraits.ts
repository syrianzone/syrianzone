import { useEffect, useState } from 'react';
import { normalizeArabic } from '@/Lib/arabic';
import portraits from '../../../data/house-portraits.json';
import type { Member2026 } from './members2026';

export type PortraitSize = 'small' | 'large';

type Named = Pick<Member2026, 'member_number' | 'name_ar'>;

const NAMES: Readonly<Record<string, string>> = portraits;

/** A member's photo, or null: none was found, or the number now belongs to someone else. */
export function portraitUrl(member: Named, size: PortraitSize): string | null {
    const name = NAMES[member.member_number];
    if (!name || normalizeArabic(name) !== normalizeArabic(member.name_ar)) return null;
    return `/images/house/${member.member_number}${size === 'small' ? '-s' : ''}.webp`;
}

/** Photos the browser already has, so a picture drawn again needs no figures first. */
const loaded = new Map<string, Promise<HTMLImageElement>>();
const ready = new Set<string>();

export function loadImage(url: string): Promise<HTMLImageElement> {
    const known = loaded.get(url);
    if (known) return known;
    const loading = new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            ready.add(url);
            resolve(image);
        };
        image.onerror = () => {
            loaded.delete(url);
            reject(new Error(`Could not load ${url}.`));
        };
        image.src = url;
    });
    loaded.set(url, loading);
    return loading;
}

/** The best photo that has arrived, up to `size`; null while the figure should stand in. */
export function usePortrait(member: Named, size: PortraitSize | null): string | null {
    const small = size && portraitUrl(member, 'small');
    const large = size === 'large' ? portraitUrl(member, 'large') : null;
    const [, setArrived] = useState<string | null>(null);
    useEffect(() => {
        let gone = false;
        [small, large].forEach((url) => {
            if (!url || ready.has(url)) return;
            // Without its photo a seat keeps the figure.
            loadImage(url).then(() => { if (!gone) setArrived(url); }, () => undefined);
        });
        return () => { gone = true; };
    }, [small, large]);
    return [large, small].find((url) => url && ready.has(url)) ?? null;
}

/** How long the first picture's light takes to reach every tile. */
const ENTRANCE_MS = 1500;

/** Which photos a page may ask for: none before it stands, and only small ones for a reader who saves data. */
export function usePortraitSizes(entering: boolean): { map: PortraitSize | null; card: PortraitSize | null } {
    const [sizes, setSizes] = useState<{ map: PortraitSize | null; card: PortraitSize | null }>({ map: null, card: null });
    useEffect(() => {
        const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        const timer = setTimeout(() => setSizes({ map: saving ? null : 'small', card: saving ? 'small' : 'large' }), entering ? ENTRANCE_MS : 0);
        return () => clearTimeout(timer);
    }, [entering]);
    return sizes;
}
