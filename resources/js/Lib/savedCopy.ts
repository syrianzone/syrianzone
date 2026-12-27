/**
 * Copies of pages kept on the device by `public/sw.js`. A page opened from its
 * saved copy carries `props.savedCopyAt`: the date the copy was saved.
 */

const dayInSyria = (date: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(date);

/** Whether the page on screen was saved on an earlier day in Syria, or on a day nobody can tell. */
export function savedOnAnotherDay(savedCopyAt: string | undefined, now = new Date()): boolean {
    if (savedCopyAt === undefined) return false;
    const saved = new Date(savedCopyAt);
    return Number.isNaN(saved.getTime()) || dayInSyria(saved) !== dayInSyria(now);
}
