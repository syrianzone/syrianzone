import { useEffect, useState } from 'react';
import { normalizeArabic } from '@/Lib/arabic';
import facesUrl from '../../../data/house-faces.bin?url';
import portraits from '../../../data/house-portraits.json';
import type { Member2026 } from './members2026';

export type PortraitSize = 'small' | 'large';

type Named = Pick<Member2026, 'member_number' | 'name_ar'>;

/** Who has a photo, by member number: whose it is, and what the file is called. */
const PHOTOS: Readonly<Record<string, { name: string; file: string }>> = portraits;

/** The small photos that came together, by member number. */
const packed = new Map<string, string>();

/** A member's photo, or null: none was found, or the number now belongs to someone else. */
export function portraitUrl(member: Named, size: PortraitSize): string | null {
    const photo = PHOTOS[member.member_number];
    if (!photo || normalizeArabic(photo.name) !== normalizeArabic(member.name_ar)) return null;
    if (size === 'large') return `/images/house/${photo.file}.webp`;
    return packed.get(member.member_number) ?? `/images/house/${photo.file}-s.webp`;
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

/** The photos in a pack one by one: a WebP file gives its own length in its first bytes. */
export function unpack(pack: ArrayBuffer): Blob[] {
    const view = new DataView(pack);
    const photos: Blob[] = [];
    let start = 0;
    while (start < pack.byteLength) {
        const end = start + 8 + view.getUint32(start + 4, true);
        photos.push(new Blob([pack.slice(start, end)], { type: 'image/webp' }));
        start = end;
    }
    return photos;
}

let faces: Promise<void> | null = null;

/** Everyone's small photo in one request (`npm run faces:house`), ready to be drawn when it resolves. */
function loadFaces(): Promise<void> {
    faces ??= (async () => {
        const response = await fetch(facesUrl);
        if (!response.ok) throw new Error(`Could not load ${facesUrl}.`);
        const photos = unpack(await response.arrayBuffer());
        await Promise.all(Object.keys(PHOTOS).map(async (number, i) => {
            const url = URL.createObjectURL(photos[i]);
            await loadImage(url);
            packed.set(number, url);
        }));
    })();
    return faces;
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

/** Which photos a page may ask for: none before it stands, and only small ones for a reader who saves data. */
export function usePortraitSizes(everyone: boolean): { map: PortraitSize | null; card: PortraitSize | null } {
    const [sizes, setSizes] = useState<{ map: PortraitSize | null; card: PortraitSize | null }>({ map: null, card: null });
    useEffect(() => {
        let gone = false;
        const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        const show = () => { if (!gone) setSizes({ map: saving ? null : 'small', card: saving ? 'small' : 'large' }); };
        // Without the pack every seat asks for its own photo.
        if (everyone && !saving) loadFaces().then(show, show);
        else show();
        return () => { gone = true; };
    }, [everyone]);
    return sizes;
}
