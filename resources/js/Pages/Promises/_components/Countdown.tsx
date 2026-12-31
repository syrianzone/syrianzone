import { useEffect, useState } from 'react';
import { cn } from '@/Lib/utils';
import { calendarCounterCaption, dayWord, daysPhrase, hoursPhrase, minutesPhrase } from '@/Domain/promises/format';
import { STATE_META, isOpenState } from '@/Domain/promises/status';
import type { PromiseCounter, PromiseState } from '@/Domain/promises/types';

interface Props {
    state: PromiseState;
    counter: PromiseCounter;
    /** Date-only anchors for the calendar caption; deadline also drives the live clock. */
    deadlineDate?: string | null;
    statementDate?: string;
    /** `sm` fits the narrow counter column of a list row. */
    size?: 'sm' | 'md' | 'lg';
    /** Adds a ticking days/hours/minutes clock under the number (detail page). */
    live?: boolean;
}

/** How each verdict is said in a sentence ("تحقق بعد الموعد بـ…"). */
const VERDICT: Partial<Record<PromiseState, string>> = {
    fulfilled: 'تحقق',
    partially_fulfilled: 'تحقق جزئياً',
    broken: 'حُكم بأنه لم يتحقق',
    postponed: 'أُجّل',
    retracted: 'سُحب',
};

/** The caption under the number of days, and the full sentence for screen readers. */
function describe(state: PromiseState, { mode, value }: PromiseCounter): { caption: string; spoken: string } {
    const n = value ?? 0;
    const days = daysPhrase(n);
    const verdict = VERDICT[state] ?? STATE_META[state].label;

    switch (mode) {
        case 'left': return { caption: 'حتى الموعد', spoken: `بقي ${days} حتى الموعد` };
        case 'today': return { caption: 'الموعد اليوم', spoken: 'الموعد اليوم' };
        case 'overdue': return { caption: 'من التأخير', spoken: `تجاوز الموعد بـ${days}` };
        case 'since': return { caption: 'منذ إطلاق الوعد', spoken: `مضى ${days} منذ إطلاق الوعد` };
        case 'early': return { caption: 'قبل الموعد', spoken: `${verdict} قبل الموعد بـ${days}` };
        case 'ontime': return { caption: 'في يوم الموعد', spoken: `${verdict} في يوم الموعد` };
        case 'late': return { caption: 'بعد الموعد', spoken: `${verdict} بعد الموعد بـ${days}` };
        case 'took': return { caption: 'بعد إطلاقه', spoken: `${verdict} بعد ${days} من إطلاقه` };
        case 'closed': return { caption: STATE_META[state].label, spoken: verdict };
    }
}

/**
 * The big number on a promise. Its meaning comes from the server
 * (Promise::counter) so every surface agrees: open promises count down, or up
 * once overdue; closed ones freeze on the verdict date.
 * Whole days are computed in Syrian time server-side; the live clock only
 * starts after hydration so the server render and the client match.
 *
 * The visual is aria-hidden and a single sr-only sentence carries the meaning,
 * so screen readers hear "بقي 47 يوماً حتى الموعد", not "47" then a caption.
 */
export default function Countdown({ state, counter, deadlineDate, statementDate, size = 'md', live = false }: Props) {
    const open = isOpenState(state);
    const { caption, spoken } = describe(state, counter);
    const calendarCaption = calendarCounterCaption(counter, { deadlineDate, statementDate });
    const Icon = STATE_META[state].icon;
    // The number counts days even where the caption says it in months or years.
    const unit = counter.value === null || counter.mode === 'today' ? null : dayWord(counter.value);
    // Two days are one word in Arabic (يومان), so the unit stands in for the numeral.
    const dual = counter.value === 2;
    const numeralSize = { sm: 'text-2xl sm:text-4xl', md: 'text-5xl', lg: 'text-6xl md:text-7xl' }[size];

    return (
        <div className="flex flex-col items-center text-center">
            <span className="sr-only">{spoken}</span>
            {counter.value === null ? (
                <Icon aria-hidden="true" className={cn({ sm: 'h-7 w-7 sm:h-9 sm:w-9', md: 'h-12 w-12', lg: 'h-16 w-16' }[size], STATE_META[state].tone)} />
            ) : (
                <span
                    aria-hidden="true"
                    className={cn(
                        'flex items-baseline font-black leading-none',
                        size === 'sm' ? 'gap-1.5 max-sm:flex-col max-sm:items-center max-sm:gap-0.5' : 'gap-2',
                        open ? STATE_META[state].tone : 'text-muted-foreground',
                    )}
                >
                    {!dual && (
                        <span dir="ltr" translate="no" className={cn('tabular-nums', numeralSize)}>
                            {counter.mode === 'overdue' ? `+${counter.value}` : counter.value}
                        </span>
                    )}
                    {unit && (
                        <span className={dual ? numeralSize : cn('font-bold', { sm: 'text-xs sm:text-sm', md: 'text-base', lg: 'text-xl' }[size])}>
                            {unit}
                        </span>
                    )}
                </span>
            )}
            {size === 'sm' ? (
                // Phones get the short caption; the calendar wording needs the wider column.
                <span aria-hidden="true" className="mt-1 text-xs font-medium leading-tight text-muted-foreground">
                    <span className="sm:hidden">{caption}</span>
                    <span className="max-sm:hidden">{calendarCaption ?? caption}</span>
                </span>
            ) : (
                <span aria-hidden="true" className="mt-1.5 text-sm font-medium text-muted-foreground">{calendarCaption ?? caption}</span>
            )}
            {live && counter.mode === 'left' && deadlineDate && <LiveClock deadlineDate={deadlineDate} />}
        </div>
    );
}

/** Syria has been on UTC+3 year-round since 2022; used only if Intl can't say. */
const FALLBACK_DAMASCUS_OFFSET_MINUTES = 3 * 60;

/**
 * Damascus's UTC offset at a given instant, from the browser's time-zone data,
 * so a future rule change is picked up without a code change. Client-only.
 */
function damascusOffsetMinutes(at: number): number {
    try {
        const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Damascus', timeZoneName: 'longOffset' })
            .formatToParts(at)
            .find((part) => part.type === 'timeZoneName')?.value;
        const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(zone ?? '');
        if (match) {
            return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0));
        }
    } catch {
        // Older engines without longOffset fall through to the fixed offset.
    }
    return FALLBACK_DAMASCUS_OFFSET_MINUTES;
}

/** Time left until the end of the deadline day in Syria, as days/hours/minutes. */
function LiveClock({ deadlineDate }: { deadlineDate: string }) {
    const [now, setNow] = useState<number | null>(null);

    useEffect(() => {
        setNow(Date.now());
        const id = window.setInterval(() => setNow(Date.now()), 30_000);
        return () => window.clearInterval(id);
    }, []);

    if (now === null) return null;

    const [y, m, d] = deadlineDate.split('-').map(Number);
    // End of the deadline day (23:59:59) in Syrian time, as a UTC instant.
    const endWallClock = Date.UTC(y, m - 1, d, 23, 59, 59);
    const end = endWallClock - damascusOffsetMinutes(endWallClock) * 60_000;
    const diff = Math.max(0, end - now);
    const days = Math.floor(diff / 86_400_000);
    const hours = Math.floor((diff % 86_400_000) / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const parts: Array<[string, string]> = [[String(days), 'يوم'], [pad(hours), 'ساعة'], [pad(minutes), 'دقيقة']];

    return (
        <div className="mt-4 flex items-stretch gap-2">
            <span className="sr-only">
                {`الوقت المتبقي: ${daysPhrase(days)} و${hoursPhrase(hours)} و${minutesPhrase(minutes)}`}
            </span>
            {parts.map(([value, unit]) => (
                <span key={unit} aria-hidden="true" className="flex min-w-14 flex-col items-center rounded-md border border-border bg-muted/60 px-2.5 py-1.5">
                    <span className="text-lg font-bold leading-tight tabular-nums text-foreground" dir="ltr" translate="no">{value}</span>
                    <span className="text-xs text-muted-foreground">{unit}</span>
                </span>
            ))}
        </div>
    );
}
