import { Fragment } from 'react';
import { Image as ImageIcon, Minus, Plus } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { memberCount } from './data';
import { birthYearOf, standingOf, standingParts } from './generations';
import { MemberLink } from './GovernoratePanel';
import type { PortraitSize } from './portraits';
import { memberKey, type HouseMember } from './roster';
import { MemberFace } from './Seat';

const OLDEST = 1935;
const YOUNGEST = 2015;
/** Where the slider waits until the reader touches it. */
const MIDDLE = 1975;

interface Props {
    members: readonly HouseMember[];
    /** Null until the reader chose one. It stays in the browser. */
    year: number | null;
    onYear: (year: number) => void;
    onShare: () => void;
}

/** «أكبرهم من مواليد 1950 وأصغرهم من مواليد 1997», in two parts. */
function ageParts(members: readonly HouseMember[]): string[] {
    const years = members.flatMap((member) => birthYearOf(member) ?? []);
    return years.length ? [`أكبرهم من مواليد ${Math.min(...years)}`, `وأصغرهم من مواليد ${Math.max(...years)}`] : [];
}

/** The reader takes a seat among the members by the year they were born. */
export function YourYear({ members, year, onYear, onShare }: Props) {
    const move = (by: number) => onYear(Math.min(YOUNGEST, Math.max(OLDEST, year === null ? MIDDLE : year + by)));
    const standing = year === null ? [] : standingParts(standingOf(members, year));
    const sentence = standing.length ? ['أنت', ...standing] : ageParts(members);

    return (
        <div className="mb-2">
            <div className="flex items-center gap-1">
                <label htmlFor="your-year" className="text-lg font-bold">سنة ميلادك</label>
                <Button type="button" variant="ghost" size="icon" onClick={() => move(-1)} disabled={year === OLDEST} aria-label="سنة أبكر" className="ms-auto h-11 w-11">
                    <Minus className="h-5 w-5" aria-hidden="true" />
                </Button>
                <output htmlFor="your-year" aria-live="off" className="w-20 text-center font-display text-4xl font-extrabold leading-none tabular-nums">{year ?? '؟'}</output>
                <Button type="button" variant="ghost" size="icon" onClick={() => move(1)} disabled={year === YOUNGEST} aria-label="سنة أحدث" className="h-11 w-11">
                    <Plus className="h-5 w-5" aria-hidden="true" />
                </Button>
            </div>
            <input
                id="your-year"
                type="range"
                dir="rtl"
                min={OLDEST}
                max={YOUNGEST}
                value={year ?? MIDDLE}
                aria-valuetext={year === null ? 'لم تختر سنة' : String(year)}
                onChange={(event) => onYear(Number(event.target.value))}
                className="block h-10 w-full cursor-pointer touch-pan-y rounded-lg accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex min-h-12 items-center gap-3">
                <p aria-live="polite" className="me-auto font-bold leading-snug sm:text-lg">
                    {year !== null && <span className="sr-only">مواليد {year}: </span>}
                    {sentence.map((part) => <Fragment key={part}><span className="inline-block">{part}</span>{' '}</Fragment>)}
                </p>
                {standing.length > 0 && (
                    <Button type="button" variant="outline" size="icon" onClick={onShare} aria-label="صورة للمشاركة" className="h-11 w-11 flex-none bg-card">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    </Button>
                )}
            </div>
        </div>
    );
}

/** Who was born in the reader's year. */
export function SameYear({ members, year, photo, className }: { members: readonly HouseMember[]; year: number; photo: PortraitSize | null; className?: string }) {
    const { same } = standingOf(members, year);
    return (
        <div className={className}>
            <p className="font-bold">{same.length ? memberCount(same.length) : 'لا أحد من الأعضاء'} من مواليد {year}</p>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3 lg:grid-cols-2">
                {same.map((member) => (
                    <li key={memberKey(member)} className="relative flex items-center gap-2 rounded-lg py-1 hover:bg-foreground/10">
                        <MemberFace member={member} photo={photo && 'small'} className="w-10" />
                        <MemberLink member={member} className="min-w-0 text-[13px] font-bold leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring" />
                    </li>
                ))}
            </ul>
        </div>
    );
}
