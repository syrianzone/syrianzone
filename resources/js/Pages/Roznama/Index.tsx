import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from '@inertiajs/react';
import {
    Calendar, Sparkles, AlertCircle, Info, CalendarDays,
    ExternalLink, Settings,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Badge } from '@/Components/ui/badge';
import { Switch } from '@/Components/ui/switch';
import { Label } from '@/Components/ui/label';
import { Node } from '@/Components/brand/Node';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { api, API_V1, apiErrorMessage, type ApiEnvelope } from '@/Lib/api';
import {
    accountPatchForLocation,
    isDeviceLocation,
    resolvePlaceLabel,
    resolveWeatherPoint,
    useLocationPreference,
    type LocationPatch,
} from '@/Domain/location/preference';
import { PRAYER_METHODS } from '@/Domain/prayer/methods';
import { hijriDateLabel } from '@/Domain/prayer/hijri';
import { usePrayerTimes } from '@/Domain/prayer/times';
import PrayerSettingsFields from '@/Domain/prayer/PrayerSettingsFields';
import ResponsiveSettingsDialog from '@/Domain/prayer/ResponsiveSettingsDialog';
import { todayInSyria, todayKey, useMuslimPrefs } from '@/Domain/settings/prefs';
import { saveAccountSettings } from '@/Domain/settings/accountSettings';
import { useWeather } from '@/Domain/weather/weather';
import { formatGregorianSyrian, formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { usePageDialog } from '@/Lib/appShell';
import {
    GOVERNORATES_BY_ID,
    governorateNameForF3aliaProvince,
} from '@/Domain/geography/governorates';
import { daysBetweenIso } from '@/Domain/prayer/ramadan';
import { variableHolidays, type VariableHolidayId } from './_lib/variableHolidays';
import { CelestialObservatory, type RoznamaServerToday } from './_components/CelestialObservatory';

interface EventCategory {
    nameAr: string;
    nameEn: string;
}

/** The server proxy's normalized events payload. */
interface ProxiedEvent {
    id: string;
    name: string;
    description: string;
    url: string;
    address: string;
    is_online: boolean;
    is_free: boolean;
    ticket_price: number | null;
    event_date: string;
    event_time: string | null;
    province: string;
    provinceName: string;
    category: string | null;
    organizer: string | null;
}

interface EventsPayload {
    governorate: string;
    is_fallback: boolean;
    events: ProxiedEvent[];
}

interface F3aliaEvent {
    id: string;
    name: string;
    description: string;
    address: string;
    isOnline: boolean;
    eventLink: string;
    province: string;
    provinceName: string;
    isFree: boolean;
    ticketPrice: number;
    eventDate: string;
    eventTime: string | null;
    category: EventCategory | null;
}

/** Upstream event links reach an href: only http(s) passes, else the platform. */
const F3ALIA_HOME = 'https://app.f3alia.com';
function safeEventUrl(raw: string | null | undefined): string {
    return typeof raw === 'string' && /^https?:\/\//i.test(raw.trim()) ? raw.trim() : F3ALIA_HOME;
}

interface ActiveHoliday {
    nameAr: string;
    nameEn: string;
    date: Date;
    description: string;
    isNew?: boolean;
}

const VARIABLE_HOLIDAYS: Array<{ id: VariableHolidayId; nameAr: string; nameEn: string; description: string }> = [
    { id: 'eid-fitr', nameAr: 'عيد الفطر السعيد', nameEn: 'Eid al-Fitr', description: 'عطلة عيد الفطر السعيد (3 أيام).' },
    { id: 'eid-adha', nameAr: 'عيد الأضحى المبارك', nameEn: 'Eid al-Adha', description: 'عطلة عيد الأضحى المبارك (4 أيام).' },
    { id: 'hijri-new-year', nameAr: 'رأس السنة الهجرية', nameEn: 'Islamic New Year', description: 'رأس السنة الهجرية الجديدة.' },
    { id: 'mawlid', nameAr: 'المولد النبوي الشريف', nameEn: "Prophet's Birthday", description: 'ذكرى المولد النبوي الشريف.' },
    { id: 'western-easter', nameAr: 'عيد الفصح المجيد (غربي)', nameEn: 'Western Easter', description: 'عيد الفصح المجيد (التقويم الغربي).' },
    { id: 'eastern-easter', nameAr: 'عيد الفصح المجيد (شرقي)', nameEn: 'Eastern Easter', description: 'عيد الفصح المجيد (التقويم الشرقي).' },
];

// Fixed national holidays + the variable (lunar/Easter) ones (reviewed or computed).
function holidaysForYear(year: number): ActiveHoliday[] {
    const list: ActiveHoliday[] = [
        { nameAr: 'رأس السنة الميلادية', nameEn: "New Year's Day", date: new Date(year, 0, 1), description: 'بداية العام الميلادي الجديد' },
        { nameAr: 'عيد الثورة السورية', nameEn: 'Syrian Revolution Day', date: new Date(year, 2, 18), description: 'ذكرى انطلاق الثورة السورية عام 2011، اعتمد كعيد وطني رسمي بموجب المرسوم 188 لعام 2025.', isNew: true },
        { nameAr: 'عيد الأم', nameEn: "Mother's Day", date: new Date(year, 2, 21), description: 'تكريم للأم ودورها في المجتمع.' },
        { nameAr: 'عيد الجلاء', nameEn: 'Evacuation Day', date: new Date(year, 3, 17), description: 'ذكرى جلاء آخر جندي فرنسي عن الأراضي السورية عام 1946.' },
        { nameAr: 'عيد العمال العالمي', nameEn: "International Workers' Day", date: new Date(year, 4, 1), description: 'تكريم للعمال وجهودهم.' },
        { nameAr: 'عيد التحرير الوطني', nameEn: 'National Liberation Day', date: new Date(year, 11, 8), description: 'العيد الوطني الجديد المعتمد بموجب المرسوم 188 لعام 2025 احتفاءً بسقوط الاستبداد عام 2024.', isNew: true },
        { nameAr: 'عيد الميلاد المجيد', nameEn: 'Christmas Day', date: new Date(year, 11, 25), description: 'ذكرى ميلاد السيد المسيح عليه السلام.' },
    ];

    // Reviewed dates where the table has the year, computed ones past it.
    const vars = variableHolidays(year);
    for (const holiday of VARIABLE_HOLIDAYS) {
        for (const at of vars[holiday.id] ?? []) {
            list.push({
                nameAr: holiday.nameAr,
                nameEn: holiday.nameEn,
                date: new Date(year, at.month - 1, at.day),
                description: holiday.description,
            });
        }
    }

    return list.sort((a, b) => a.date.getTime() - b.date.getTime());
}

interface RoznamaRamadanLead {
    hijriYear: number;
    expectedStartDate: string;
    expectedEndDate: string;
    daysLeft: number;
    status: 'upcoming' | 'during' | 'after';
}

interface RoznamaPageProps {
    serverYear?: number;
    serverToday?: RoznamaServerToday;
    ramadan?: RoznamaRamadanLead;
}

function parseIsoCalendarDate(iso?: string): Date | null {
    if (!iso) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Deterministic Damascus midday instant from `YYYY-MM-DD` so SSR & initial hydration match. */
function parseIsoDamascusMidday(iso?: string, fallbackYear?: number): Date {
    const match = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
    if (match) {
        return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 9, 0, 0));
    }
    return new Date(Date.UTC(fallbackYear ?? 2026, 0, 1, 9, 0, 0));
}

export default function Index({ serverYear, serverToday, ramadan }: RoznamaPageProps) {
    // One location preference, shared with Home, /muslim and the board.
    const location = useLocationPreference();
    // The calculation method is part of `Domain/settings/prefs`: the choice is
    // stored on this device and mirrored to the account, the same as /muslim.
    const { prefs, setPrefs, isLoggedIn } = useMuslimPrefs();
    const method = prefs.method;
    const chosenMethod = PRAYER_METHODS.find((m) => m.id === method);
    const [roznamaSettingsOpen, setRoznamaSettingsOpen] = usePageDialog('roznama-settings');

    const handleMethodChange = (next: number) => {
        setPrefs({ method: next });
    };

    const ssrMidday = useMemo(
        () => parseIsoDamascusMidday(serverToday?.iso, serverYear),
        [serverToday?.iso, serverYear],
    );

    const [todayDate, setTodayDate] = useState<Date>(() => ssrMidday);
    const [mounted, setMounted] = useState(false);
    const { weather } = useWeather(location, { enabled: mounted });
    const {
        timings: prayerTimes,
        hijri,
        loading,
        error: prayerError,
        timeZone: prayerTimeZone,
        reload: reloadPrayerTimes,
    } = usePrayerTimes(location, method, { enabled: mounted });
    const error = prayerError
        ? prayerError.timedOut
            ? 'انتهت مهلة جلب المواقيت. حاول مجدداً.'
            : prayerError.message || 'حدث خطأ أثناء الاتصال بالخادم'
        : null;

    const [events, setEvents] = useState<F3aliaEvent[]>([]);
    const [showOtherGovEvents, setShowOtherGovEvents] = useState(false);
    const [loadingEvents, setLoadingEvents] = useState(true);
    const [eventsError, setEventsError] = useState<string | null>(null);

    const nextEvent = useMemo(() => (events.length > 0 ? events[0] : null), [events]);

    // Storage can throw (blocked site data, private mode): the toggle still works.
    const [hidePassed, setHidePassed] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        try {
            return localStorage.getItem('sz-hide-passed-holidays') === 'true';
        } catch {
            return false;
        }
    });
    useEffect(() => {
        try {
            localStorage.setItem('sz-hide-passed-holidays', String(hidePassed));
        } catch {
            // not persisted on this device
        }
    }, [hidePassed]);

    useEffect(() => {
        setMounted(true);
        setTodayDate(new Date());
        // Refresh day boundary once per minute (midnight rollover) without 1Hz root re-renders.
        const timer = setInterval(() => setTodayDate(new Date()), 60_000);
        return () => clearInterval(timer);
    }, []);

    // The national calendar day, not this browser's: the same boundary the
    // prayer log and the timings API use. One value for the holiday filter, the
    // "days left" badge and the events filter, recomputed once per day.
    const syriaDayKey = mounted ? todayKey(todayDate) : (serverToday?.iso ?? todayKey(todayDate));
    const lastPrayerDayKeyRef = useRef<string | null>(null);
    useEffect(() => {
        if (!mounted) return;
        if (lastPrayerDayKeyRef.current === null) {
            lastPrayerDayKeyRef.current = syriaDayKey;
            return;
        }
        if (lastPrayerDayKeyRef.current !== syriaDayKey) {
            lastPrayerDayKeyRef.current = syriaDayKey;
            reloadPrayerTimes();
        }
    }, [mounted, syriaDayKey, reloadPrayerTimes]);

    useEffect(() => {
        if (!mounted) return;

        const ctrl = new AbortController();
        let superseded = false;
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            ctrl.abort();
        }, 10000);

        const fetchF3aliaEvents = async () => {
            setLoadingEvents(true);
            setEventsError(null);
            try {
                const payload = (await api.get<ApiEnvelope<EventsPayload>>(`${API_V1}/events/today`, {
                    params: {
                        governorate: showOtherGovEvents ? 'all' : location.city,
                    },
                    signal: ctrl.signal,
                })).data;
                if (superseded) return;
                const fetchedEvents = (payload.events ?? []).map((e) => ({
                    id: e.id,
                    name: e.name,
                    description: e.description,
                    address: e.address,
                    isOnline: e.is_online,
                    eventLink: safeEventUrl(e.url),
                    province: e.province,
                    provinceName: e.provinceName,
                    isFree: e.is_free,
                    ticketPrice: e.ticket_price ?? 0,
                    eventDate: e.event_date,
                    eventTime: e.event_time ?? '',
                    category: e.category ? { nameAr: e.category, nameEn: '' } : null,
                })) as F3aliaEvent[];
                const upcoming = fetchedEvents
                    .filter((e) => e.eventDate >= syriaDayKey)
                    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
                setEvents(upcoming);
            } catch (err) {
                if (superseded) return;
                setEventsError(
                    timedOut
                        ? 'انتهت مهلة جلب الفعاليات. حاول مجدداً.'
                        : apiErrorMessage(err, 'فشل تحميل الفعاليات'),
                );
            } finally {
                clearTimeout(timer);
                if (!superseded) {
                    setLoadingEvents(false);
                }
            }
        };

        fetchF3aliaEvents();
        return () => {
            superseded = true;
            clearTimeout(timer);
            ctrl.abort();
        };
    }, [location.city, showOtherGovEvents, mounted, syriaDayKey]);

    /** Device storage belongs to Domain/location; the account mirror is ours. */
    const handleLocationChange = (patch: LocationPatch) => {
        const accountPatch = accountPatchForLocation(patch);
        if (isLoggedIn && Object.keys(accountPatch).length > 0) saveAccountSettings(accountPatch);
    };

    /** An event's `YYYY-MM-DD` is a calendar date: never parse it as UTC midnight. */
    const formatEventDate = (value: string) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        return m
            ? formatGregorianSyrian(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), 'latn')
            : formatGregorianSyrianShort(value, 'latn');
    };

    const apiHijri = hijriDateLabel(hijri);

    // Once per year, aligned with the Syria calendar day used by startOfToday.
    const currentYear = mounted ? todayInSyria(todayDate).getFullYear() : (serverYear ?? todayDate.getUTCFullYear());
    const holidays = useMemo(() => holidaysForYear(currentYear), [currentYear]);

    const startOfToday = useMemo(
        () => (mounted ? todayInSyria(todayDate) : (parseIsoCalendarDate(serverToday?.iso) ?? new Date(currentYear, 0, 1))),
        [mounted, syriaDayKey, serverToday?.iso, currentYear],
    );

    const nextHoliday = useMemo(() => {
        const next = holidays.find((h) => h.date >= startOfToday) ?? holidaysForYear(currentYear + 1)[0];
        const daysLeft = Math.ceil((next.date.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
        return { ...next, daysLeft };
    }, [holidays, currentYear, startOfToday]);

    const filteredHolidays = useMemo(() => {
        if (!hidePassed) return holidays;
        return holidays.filter((h) => h.date >= startOfToday);
    }, [holidays, hidePassed, startOfToday]);

    const damascus = GOVERNORATES_BY_ID['damascus'];
    const activeGov = GOVERNORATES_BY_ID[location.city] ?? damascus;
    // Labels and coordinates follow the effective location only after mount so
    // SSR and the first client render always match Damascus defaults.
    const geoActive = mounted && isDeviceLocation(location) ? location.geo : null;
    const placeLabel = mounted ? resolvePlaceLabel(location) : activeGov.nameAr;
    const coords = mounted ? resolveWeatherPoint(location) : { lat: damascus.lat, lon: damascus.lng };

    const ramadanStart = ramadan?.expectedStartDate ?? '2027-02-08';
    const ramadanHijriYear = ramadan?.hijriYear ?? 1448;
    const ramadanGregorianYear = Number(/^(\d{4})/.exec(ramadanStart)?.[1]) || currentYear;
    const ramadanDaysLeft = ramadan
        ? ramadan.daysLeft
        : Math.max(0, daysBetweenIso(serverToday?.iso ?? syriaDayKey, ramadanStart));
    const ramadanStatus = ramadan?.status ?? 'upcoming';

    return (
        <MainLayout>
            <div
                className="min-h-dvh text-foreground transition-colors"
                dir="rtl"
                style={{ fontFamily: 'var(--site-font, inherit)' }}
            >
                <PageHeader
                    title={`الروزنامة السورية ${currentYear} — التقويم والعطل الرسمية`}
                    description="الروزنامة (التقويم) السورية لعرض التاريخ اليوم ميلادياً وهجرياً، والطور القمري ومسار النهار، والأعياد والعطل الرسمية، وكم باقي على رمضان ومواقيت الصلاة بتوقيت دمشق (وتُعرف أيضاً باسم «روزناما» سوريا)."
                    divider
                    actions={(
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 gap-1.5"
                            onClick={() => setRoznamaSettingsOpen(true)}
                        >
                            <Settings className="h-4 w-4" aria-hidden="true" />
                            <span>إعدادات الموقع والصلاة</span>
                        </Button>
                    )}
                />

                <PageBody className="pt-6 pb-10">
                    {/* Band 1: Open Frameless Al-Madar Observatory (Today, NASA Moon, Solar Horizon & Prayers) */}
                    <CelestialObservatory
                        mounted={mounted}
                        referenceDate={mounted ? todayDate : ssrMidday}
                        latitude={coords.lat}
                        longitude={coords.lon}
                        placeLabel={placeLabel}
                        isAutoGeo={Boolean(geoActive)}
                        weather={weather}
                        prayerTimes={prayerTimes}
                        prayerTimeZone={prayerTimeZone}
                        apiHijri={apiHijri}
                        serverToday={serverToday}
                        fallbackDate={startOfToday}
                        loadingPrayer={loading}
                        prayerError={error}
                        method={method}
                        chosenMethod={chosenMethod}
                    />

                    {/* Band 2: Editorial Milestones Strip — Next National Holiday & Ramadan Countdown (zero nested boxes) */}
                    <section
                        aria-label="المناسبة القادمة وعداد رمضان"
                        className="grid grid-cols-1 gap-8 border-b border-border py-7 md:grid-cols-12 lg:gap-10"
                    >
                        {nextHoliday && (
                            <div className="flex flex-col justify-between md:col-span-7">
                                <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                                            <Node size="xs" />
                                            <span>المناسبة الوطنية القادمة</span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="font-display text-2xl font-extrabold text-foreground">
                                                {nextHoliday.nameAr}
                                            </h2>
                                            {nextHoliday.isNew && (
                                                <Badge className="h-5 bg-success px-1.5 text-[10px] text-success-foreground hover:bg-success/90">
                                                    جديد
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
                                            {nextHoliday.description}
                                        </p>
                                        <div className="flex items-center gap-1.5 pt-0.5 text-xs font-semibold text-primary">
                                            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            <span>{formatGregorianSyrian(nextHoliday.date, 'latn')}</span>
                                        </div>
                                    </div>

                                    <div className="shrink-0 border-s-2 border-primary/35 ps-4 text-start sm:border-s sm:border-border/70 sm:ps-6 sm:text-center">
                                        <span className="block text-[11px] font-medium text-muted-foreground">متبقٍ عليها</span>
                                        <span className="mt-0.5 block font-mono text-4xl font-extrabold leading-none text-primary tabular-nums">
                                            {nextHoliday.daysLeft}
                                        </span>
                                        <span className="mt-1 block text-xs font-semibold text-foreground">
                                            {nextHoliday.daysLeft === 0
                                                ? 'اليوم!'
                                                : nextHoliday.daysLeft === 1
                                                    ? 'يوم واحد'
                                                    : nextHoliday.daysLeft === 2
                                                        ? 'يومان'
                                                        : 'يوم'}
                                        </span>
                                    </div>
                                </div>

                                {nextEvent && (
                                    <div className="mt-5 flex flex-col items-start justify-between gap-2.5 border-t border-border/50 pt-3.5 text-xs sm:flex-row sm:items-center">
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex items-center gap-1.5 font-bold text-primary">
                                                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                <span className="truncate">الفعالية القادمة: {nextEvent.name}</span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                                <span className="font-semibold text-foreground/80">
                                                    {governorateNameForF3aliaProvince(nextEvent.province) || nextEvent.provinceName}
                                                </span>
                                                <span aria-hidden="true">·</span>
                                                <span>{formatEventDate(nextEvent.eventDate)}</span>
                                                {nextEvent.eventTime && (
                                                    <>
                                                        <span aria-hidden="true">·</span>
                                                        <span dir="ltr" className="font-mono tabular-nums">
                                                            {nextEvent.eventTime}
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <a
                                            href={nextEvent.eventLink}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex shrink-0 items-center gap-1 font-bold text-primary hover:underline"
                                        >
                                            <span>التفاصيل</span>
                                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                        </a>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Single-surface Ramadan callout separated by a hairline */}
                        <div className="flex flex-col justify-between gap-4 border-t border-border/60 pt-6 md:col-span-5 md:border-s md:border-t-0 md:ps-8 md:pt-0">
                            <div>
                                <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                                    <Node size="xs" />
                                    <span>إمساكية رمضان</span>
                                </div>
                                <h2 className="mt-1.5 font-display text-xl font-extrabold text-foreground">
                                    كم باقي على رمضان {ramadanHijriYear}؟
                                </h2>
                                <p className="mt-1 text-lg font-bold text-primary">
                                    {ramadanStatus === 'during'
                                        ? 'شهر رمضان جارٍ حالياً'
                                        : ramadanStatus === 'after'
                                            ? `إمساكية رمضان ${ramadanHijriYear} هـ / ${ramadanGregorianYear} م`
                                            : `متبقٍ ${ramadanDaysLeft} يوماً`}
                                </p>
                                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                                    الغرة الفلكية المتوقعة: {formatGregorianSyrianShort(ramadanStart, 'latn')} — مواعيد الإمساك والفجر والإفطار لجميع المحافظات.
                                </p>
                            </div>
                            <div>
                                <Link
                                    href="/muslim/ramadan"
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                                >
                                    <span>عرض إمساكية رمضان</span>
                                </Link>
                            </div>
                        </div>
                    </section>

                    {/* Band 3: Open Two-Column Editorial Lists — Official Holidays & Upcoming F3alia Events */}
                    <section
                        aria-label="العطل الرسمية والفعاليات القادمة"
                        className="grid grid-cols-1 gap-8 border-b border-border py-7 lg:grid-cols-2 lg:gap-10"
                    >
                        {/* Official Holidays Column */}
                        <div className="flex flex-col justify-between">
                            <div>
                                <div className="mb-4 flex flex-col items-start justify-between gap-3 border-b border-border/60 pb-3 sm:flex-row sm:items-center">
                                    <SectionHeading as="h2">
                                        العطل الرسمية في سوريا ({currentYear}م)
                                    </SectionHeading>
                                    <div className="flex items-center gap-2">
                                        <Switch
                                            id="hide-passed"
                                            dir="rtl"
                                            checked={hidePassed}
                                            onCheckedChange={setHidePassed}
                                        />
                                        <Label htmlFor="hide-passed" className="cursor-pointer text-xs font-semibold text-muted-foreground">
                                            إخفاء العطل المنقضية
                                        </Label>
                                    </div>
                                </div>

                                {filteredHolidays.length === 0 ? (
                                    <div className="py-12 text-center text-sm text-muted-foreground">
                                        <Calendar className="mx-auto mb-2 h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
                                        <p>لا توجد عطلات رسمية متبقية لهذا العام.</p>
                                    </div>
                                ) : (
                                    <div className="divide-y divide-border/50">
                                        {filteredHolidays.map((holiday, idx) => {
                                            const isPast = holiday.date < startOfToday;
                                            const daysDiff = Math.ceil((holiday.date.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));

                                            return (
                                                <div
                                                    key={idx}
                                                    className={`flex items-center justify-between gap-4 rounded-lg px-2 py-3 transition-colors ${isPast ? '' : 'hover:bg-muted/35'}`}
                                                >
                                                    <div className="min-w-0 space-y-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className={`truncate text-sm font-bold ${isPast ? 'text-muted-foreground' : 'text-foreground'}`}>
                                                                {holiday.nameAr}
                                                            </span>
                                                            {holiday.isNew && (
                                                                <Badge className="h-4 bg-success px-1 text-[9px] font-bold text-success-foreground hover:bg-success/90">
                                                                    جديد
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                                            <span className={`font-semibold ${isPast ? 'text-muted-foreground' : 'text-foreground/75'}`}>
                                                                {formatGregorianSyrianShort(holiday.date, 'latn')}
                                                                {holiday.date.getFullYear() !== currentYear && ` (${holiday.date.getFullYear()})`}
                                                            </span>
                                                            {holiday.description && (
                                                                <>
                                                                    <span aria-hidden="true">·</span>
                                                                    <span>{holiday.description}</span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="flex shrink-0 items-center gap-3">
                                                        {isPast ? (
                                                            <span className="text-xs text-muted-foreground">منقضية</span>
                                                        ) : daysDiff === 0 ? (
                                                            <Badge className="h-5 bg-primary text-[10px] font-bold text-primary-foreground motion-safe:animate-pulse">
                                                                اليوم
                                                            </Badge>
                                                        ) : (
                                                            <Badge className="h-5 border border-primary/20 bg-primary/10 px-1.5 text-[10px] font-bold text-primary hover:bg-primary/15">
                                                                متبقٍ {daysDiff} يوم
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3 text-xs">
                                <span className="text-[11px] text-muted-foreground">
                                    المصدر: المرسوم رقم 188 لعام 2025
                                </span>
                                <a
                                    href="https://sana.sy/presidency/2299819/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                >
                                    <span>عرض المرسوم في المصدر</span>
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </a>
                            </div>
                        </div>

                        {/* Upcoming Events Column */}
                        <div className="flex flex-col justify-between border-t border-border/70 pt-6 lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0">
                            <div>
                                <div className="mb-4 flex flex-col items-start justify-between gap-3 border-b border-border/60 pb-3 sm:flex-row sm:items-center">
                                    <SectionHeading as="h2">
                                        الفعاليات القادمة في {showOtherGovEvents ? 'باقي المحافظات' : activeGov.nameAr}
                                    </SectionHeading>
                                    <div className="flex items-center gap-2">
                                        <Switch
                                            id="show-other-govs"
                                            dir="rtl"
                                            checked={showOtherGovEvents}
                                            onCheckedChange={setShowOtherGovEvents}
                                        />
                                        <Label htmlFor="show-other-govs" className="cursor-pointer text-xs font-semibold text-muted-foreground">
                                            باقي المحافظات
                                        </Label>
                                    </div>
                                </div>

                                {loadingEvents ? (
                                    <div className="min-h-[340px]" aria-hidden="true" />
                                ) : eventsError ? (
                                    <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-destructive">
                                        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
                                        <p role="alert">{eventsError}</p>
                                    </div>
                                ) : events.length === 0 ? (
                                    <div className="py-12 text-center text-sm text-muted-foreground">
                                        <Calendar className="mx-auto mb-2 h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
                                        <p>لا توجد فعاليات قادمة مسجلة حالياً في هذه المحافظة.</p>
                                        <button
                                            type="button"
                                            onClick={() => setShowOtherGovEvents(true)}
                                            className="mt-2 text-xs font-bold text-primary hover:underline"
                                        >
                                            تصفح الفعاليات في باقي المحافظات
                                        </button>
                                    </div>
                                ) : (
                                    <div className="divide-y divide-border/50">
                                        {events.map((event) => (
                                            <div
                                                key={event.id}
                                                className="flex items-center justify-between gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-muted/35"
                                            >
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="truncate text-sm font-bold text-foreground">{event.name}</span>
                                                        {event.category && (
                                                            <Badge
                                                                variant="outline"
                                                                className="h-4 shrink-0 border-primary/20 bg-primary/5 px-1 py-0 text-[9px] text-primary"
                                                            >
                                                                {event.category.nameAr}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                                        <span className="font-semibold text-foreground/75">
                                                            {governorateNameForF3aliaProvince(event.province) || event.provinceName}
                                                        </span>
                                                        <span aria-hidden="true">·</span>
                                                        <span>{formatEventDate(event.eventDate)}</span>
                                                        {event.eventTime && (
                                                            <>
                                                                <span aria-hidden="true">·</span>
                                                                <span dir="ltr" className="font-mono tabular-nums">
                                                                    {event.eventTime}
                                                                </span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex shrink-0 items-center gap-2.5">
                                                    <Badge
                                                        className={`${
                                                            event.isFree
                                                                ? 'border-success/30 bg-success/10 text-success hover:bg-success/15'
                                                                : 'border-primary/20 bg-primary/10 text-primary hover:bg-primary/15'
                                                        } h-5 border px-1.5 text-[10px] font-bold`}
                                                    >
                                                        {event.isFree ? 'مجاني' : `${event.ticketPrice.toLocaleString('en-US')} ل.س`}
                                                    </Badge>

                                                    <a
                                                        href={event.eventLink}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        aria-label={`فتح رابط فعالية ${event.name} في نافذة جديدة`}
                                                        className="rounded-lg p-2 text-primary transition-colors hover:bg-primary/10"
                                                    >
                                                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                                    </a>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3 text-xs">
                                <span className="text-[11px] text-muted-foreground">
                                    المصدر: منصة فعالية (F3alia) للأحداث والفعاليات
                                </span>
                                <a
                                    href="https://app.f3alia.com"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                >
                                    <span>عرض المزيد في المصدر</span>
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </a>
                            </div>
                        </div>
                    </section>

                    {/* Band 4: Quiet Editorial Footnote (Decree 188 & NASA LRO Attribution, no box) */}
                    <div className="mt-6 flex items-start gap-3 border-s-2 border-border ps-4 text-xs leading-relaxed text-muted-foreground">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="space-y-1.5">
                            <p>
                                <span className="font-bold text-foreground">
                                    ملاحظات حول تعديلات العطل الرسمية (المرسوم 188 لعام 2025):{' '}
                                </span>
                                أعاد المرسوم تنظيم التقويم الوطني بإدراج أعياد جديدة (عيد الثورة السورية 18 آذار، وعيد التحرير الوطني 8 كانون الأول تخليداً لسقوط الاستبداد في 8 ديسمبر 2024). وفي المقابل، أُلغيت رسمياً عطل النظام البائد السابقة (انقلاب 8 آذار، ذكرى حرب تشرين 6 تشرين الأول، عيد الشهداء 6 أيار، وعطلة عيد المعلم كعطلة عامة للدولة) لتأسيس روزنامة وطنية جامعة بعيدة عن رموز عهد الاستبداد.
                            </p>
                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                                <a
                                    href="https://sana.sy/presidency/2299819/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                >
                                    <span>نص المرسوم رقم 188 على وكالة سانا</span>
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </a>
                                <span aria-hidden="true">·</span>
                                <span>بيانات سطح القمر والارتفاعات: NASA SVS CGI Moon Kit (LROC/LOLA)</span>
                            </p>
                        </div>
                    </div>
                </PageBody>
            </div>

            <ResponsiveSettingsDialog
                open={roznamaSettingsOpen}
                onOpenChange={setRoznamaSettingsOpen}
                title="إعدادات الروزنامة"
                description="الموقع المستخدم لمواقيت الصلاة والطقس — GPS أو الإنترنت أو مدينة يدوية."
            >
                <PrayerSettingsFields
                    cityLabel="المدينة (للمواقيت والطقس والفعاليات)"
                    method={method}
                    onMethodChange={handleMethodChange}
                    onLocationChange={handleLocationChange}
                />
            </ResponsiveSettingsDialog>
        </MainLayout>
    );
}
