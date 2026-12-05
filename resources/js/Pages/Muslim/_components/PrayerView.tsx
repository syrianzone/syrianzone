import React, { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { AlertCircle, Calendar, ChevronLeft, Compass, HelpCircle, Image as ImageIcon, MapPin, MoonStar, Settings } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { formatGregorianSyrianShort } from '../../../Lib/syrian-date';
import { PRAYER_KEYS, PRAYER_LABELS, PRAYER_METHODS, type PrayerKey } from '../../../Domain/prayer/methods';
import { TRACKED_PRAYERS, todayKey, type MuslimPrefs } from '../../../Domain/settings/prefs';
import { hijriDateLabel } from '../../../Domain/prayer/hijri';
import { prayerSchedule } from '../../../Domain/prayer/nextPrayer';
import { PrayerIcon } from '../../../Domain/prayer/PrayerIcon';
import PrayerSettingsFields from '../../../Domain/prayer/PrayerSettingsFields';
import ResponsiveSettingsDialog from '../../../Domain/prayer/ResponsiveSettingsDialog';
import { usePrayerTimes, type PrayerHijri } from '../../../Domain/prayer/times';
import { useNow } from '../../../Domain/prayer/useNow';
import type { MonthlyPrayerCalendar, QiblaInfo, TodaySyriaInfo } from '../../../Domain/prayer/ramadan';
import {
  isDeviceLocation,
  resolvePlaceLabel,
  resolveWeatherPoint,
  useLocationPreference,
  usesCustomCoordinates,
  type LocationPreference,
} from '../../../Domain/location/preference';
import { qiblaBearing } from '../../../Domain/qibla/bearing';
import { governoratesByPickerOrder } from '../../../Domain/geography/governorates';
import { usePageDialog } from '@/Lib/appShell';
import QiblaDial from '../Qibla/_components/QiblaDial';
import SharePrayerCalendarDialog from './SharePrayerCalendarDialog';

interface Props {
  prefs: MuslimPrefs;
  setPrefs: (p: Partial<MuslimPrefs>) => void;
  isLoggedIn: boolean;
  initialCity?: string | null;
  initialCityName?: string | null;
  initialPrayer?: {
    governorate: string;
    method: number;
    timings: Record<string, string>;
    hijri: PrayerHijri | null;
  } | null;
  monthlyCalendar?: MonthlyPrayerCalendar | null;
  qibla?: QiblaInfo | null;
  todayInfo?: TodaySyriaInfo | null;
}

function formatPrayerClock(hhmm?: string): string {
  if (!hhmm) return '--:--';
  const [hStr, mStr] = hhmm.slice(0, 5).split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h) || !mStr) return hhmm.slice(0, 5);
  const suffix = h >= 12 ? 'م' : 'ص';
  const hour12 = h % 12 || 12;
  return `${hour12}:${mStr} ${suffix}`;
}

function compassDirectionAr(degrees: number): string {
  const dirs = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  return dirs[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}

function splitRemaining(ms: number): { hours: string; minutes: string; seconds: string } {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return { hours, minutes, seconds };
}

/**
 * Owns the one-second tick so only the countdown hero re-renders every second,
 * not the surrounding Qibla dial, monthly table, FAQ accordion, and city nav.
 */
function PrayerCountdownHero({
  timings,
  timeZone,
}: {
  timings: Record<string, string> | null;
  timeZone: string | undefined;
}) {
  const now = useNow(1000);
  const schedule = useMemo(
    () => (now ? prayerSchedule(timings, now, { timeZone }) : null),
    [timings, now, timeZone],
  );

  if (!schedule?.next && (now || !timings)) return null;

  const next = schedule?.next ?? null;
  const active = schedule?.active ?? null;
  const parts = next ? splitRemaining(next.remainingMs) : { hours: '--', minutes: '--', seconds: '--' };
  const totalMs = next && active ? next.at.getTime() - active.at.getTime() : 0;
  const progressPct = next && totalMs > 0
    ? Math.min(100, Math.max(0, ((totalMs - next.remainingMs) / totalMs) * 100))
    : 0;

  return (
    <div className="mb-5 rounded-2xl border border-border/80 bg-background/60 p-5 sm:p-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_auto_1.35fr] md:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
            <span>الصلاة القادمة</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            {next && <PrayerIcon prayer={next.key} className="size-7 shrink-0 text-primary" />}
            <span className="text-4xl font-bold tracking-tight text-primary sm:text-5xl">
              {next ? next.label : 'الصلاة القادمة'}
            </span>
          </div>
          <p className="mt-2 text-base font-semibold text-foreground tabular-nums">
            {next ? formatPrayerClock(next.time) : '--:--'}
          </p>
        </div>

        <div className="hidden h-24 w-px bg-border/70 md:block" aria-hidden="true" />

        <div className="text-center">
          <p className="text-xs font-medium text-muted-foreground">
            متبقّي على الأذان
          </p>
          <div dir="ltr" className="mt-3 flex items-start justify-center gap-4 sm:gap-6">
            <div className="min-w-14 text-center">
              <span className="block font-mono text-4xl font-bold leading-none tabular-nums text-foreground sm:text-5xl">{parts.hours}</span>
              <span className="mt-2 block text-xs text-muted-foreground">ساعة</span>
            </div>
            <span className="pt-1 font-mono text-3xl font-bold leading-none text-muted-foreground/50 sm:text-4xl" aria-hidden="true">:</span>
            <div className="min-w-14 text-center">
              <span className="block font-mono text-4xl font-bold leading-none tabular-nums text-foreground sm:text-5xl">{parts.minutes}</span>
              <span className="mt-2 block text-xs text-muted-foreground">دقيقة</span>
            </div>
            <span className="pt-1 font-mono text-3xl font-bold leading-none text-muted-foreground/50 sm:text-4xl" aria-hidden="true">:</span>
            <div className="min-w-14 text-center">
              <span className="block font-mono text-4xl font-bold leading-none tabular-nums text-foreground sm:text-5xl">{parts.seconds}</span>
              <span className="mt-2 block text-xs text-muted-foreground">ثانية</span>
            </div>
          </div>

          <div className="mx-auto mt-5 max-w-md">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{active ? `من ${active.label}` : ''}</span>
              <span>{next ? `إلى ${next.label}` : ''}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width] duration-1000" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PrayerView({
  prefs,
  setPrefs,
  isLoggedIn,
  initialCity = null,
  initialCityName = null,
  initialPrayer = null,
  monthlyCalendar = null,
  qibla = null,
  todayInfo = null,
}: Props) {
  // Coarse 30s clock for highlighting the active row and tracking day rollover;
  // the 1s countdown is isolated inside PrayerCountdownHero.
  const now = useNow(30_000);
  const storedLocation = useLocationPreference();
  const [followPreference, setFollowPreference] = useState(!initialCity);
  const location: LocationPreference = useMemo(
    () => (!followPreference && initialCity
      ? { ...storedLocation, city: initialCity, useCustomCoords: false, geo: null }
      : storedLocation),
    [followPreference, initialCity, storedLocation],
  );
  const matchesInitialCity = !followPreference
    || (!initialCity && !isDeviceLocation(storedLocation) && !usesCustomCoordinates(storedLocation)
      && storedLocation.city === (initialPrayer?.governorate ?? 'damascus'));
  const { timings, hijri, loading, error: prayerError, timeZone, reload } = usePrayerTimes(location, prefs.method, {
    timeoutMs: 12_000,
    initialData: matchesInitialCity && initialPrayer && initialPrayer.method === prefs.method
      ? { timings: initialPrayer.timings, hijri: initialPrayer.hijri }
      : null,
  });
  // A timed-out request keeps the previous list on screen (no error copy) on
  // this page; the "إعادة المحاولة" button appears only for real failures.
  const error = prayerError && !prayerError.timedOut
    ? prayerError.message || 'حدث خطأ أثناء الاتصال'
    : null;

  const schedule = useMemo(
    () => (now ? prayerSchedule(timings, now, { timeZone }) : null),
    [timings, now, timeZone],
  );
  const apiHijri = hijriDateLabel(hijri);

  // Today's completion log (Asia/Damascus day). Guests keep it in
  // localStorage; logged-in users sync it to their account.
  const dayKey = todayKey(now ?? undefined);
  const doneToday = prefs.prayerLog[dayKey] ?? {};
  const doneCount = (TRACKED_PRAYERS as readonly string[]).filter((k) => doneToday[k]).length;

  const togglePrayer = (key: PrayerKey) => {
    const currentDayKey = todayKey();
    const currentDoneToday = prefs.prayerLog[currentDayKey] ?? {};
    setPrefs({
      prayerLog: {
        ...prefs.prayerLog,
        [currentDayKey]: { ...currentDoneToday, [key]: !currentDoneToday[key] },
      },
    });
  };

  const cityLabel = !followPreference && initialCityName ? initialCityName : resolvePlaceLabel(location);
  const activeCityId = !followPreference && initialCity
    ? initialCity
    : (!usesCustomCoordinates(location) && !isDeviceLocation(location) ? location.city : null);
  const ramadanHref = activeCityId ? `/muslim/ramadan/${activeCityId}` : '/muslim/ramadan';
  const ramadanCtaTitle = activeCityId
    ? `إمساكية رمضان 1448 هـ / 2027 م في ${cityLabel}`
    : 'إمساكية رمضان 1448 هـ / 2027 م في سوريا';

  const resolvedQibla = useMemo<QiblaInfo | null>(() => {
    if (matchesInitialCity && qibla) return qibla;
    const point = resolveWeatherPoint(location);
    const bearing = qiblaBearing({ lat: point.lat, lng: point.lon, accuracy: 0 });
    if (!bearing) return qibla;
    const degrees = Math.round(bearing.degrees * 10) / 10;
    const directionAr = compassDirectionAr(degrees);
    return {
      degrees,
      direction_ar: directionAr,
      description_ar: `تتجه القبلة من ${cityLabel} بزاوية ${degrees}° (${directionAr}) من الشمال الحقيقي.`,
    };
  }, [matchesInitialCity, qibla, location, cityLabel]);

  const otherCities = useMemo(() => {
    const all = governoratesByPickerOrder();
    return initialCity ? all.filter((gov) => gov.id !== initialCity) : all;
  }, [initialCity]);

  const [prayerSettingsOpen, setPrayerSettingsOpen] = usePageDialog('muslim-prayer-settings');
  const [methodInfoOpen, setMethodInfoOpen] = useState(false);
  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [calendarShareOpen, setCalendarShareOpen] = useState(false);
  const activeMethod = useMemo(
    () => PRAYER_METHODS.find((m) => m.id === prefs.method),
    [prefs.method],
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card className="border-border bg-card/60">
        <CardContent className="p-6">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold">{cityLabel}</h2>
              {(todayInfo?.gregorian_ar || apiHijri) && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {todayInfo?.gregorian_ar ? <span>{todayInfo.gregorian_ar}</span> : null}
                  {todayInfo?.gregorian_ar && apiHijri ? <span> · </span> : null}
                  {apiHijri ? <span>{apiHijri} هـ</span> : null}
                </p>
              )}
              {initialCity && initialCityName && (
                <Link
                  href={`/governorates/${initialCity}`}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>عن محافظة {initialCityName}</span>
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                dir="ltr"
                aria-label={`تم إنجاز ${doneCount} من 5 صلوات اليوم`}
                className="inline-flex h-9 items-center rounded-md border border-border/70 bg-muted/40 px-3 font-mono text-xs font-semibold tabular-nums text-foreground"
              >
                {doneCount}/5
              </span>
              <Button aria-label="إعدادات المواقيت" variant="ghost" size="sm" className="h-9 gap-1.5 px-2.5 text-xs" title="إعدادات المواقيت"
                onClick={() => setPrayerSettingsOpen(true)}>
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span>الإعدادات</span>
              </Button>
            </div>
          </div>

          <ResponsiveSettingsDialog
            open={prayerSettingsOpen}
            onOpenChange={setPrayerSettingsOpen}
            title="إعدادات المواقيت"
            description="المدينة والإحداثيات وطريقة الحساب — تُستخدم أيضاً في الروزنامة ولوح والرئيسية."
          >
            <PrayerSettingsFields
              cityLabel="المدينة"
              method={prefs.method}
              onMethodChange={(method) => setPrefs({ method })}
              methodNote=" — الطريقة رأي فقهي: قارن مع مسجدك، وبدّلها إن خالفته."
              onLocationChange={(patch) => {
                setFollowPreference(true);
                setPrefs(patch);
              }}
            />
          </ResponsiveSettingsDialog>

          {/* Server-rendered timings get a placeholder box until the clock
              mounts, so the countdown fills in without moving the list. */}
          <PrayerCountdownHero timings={timings} timeZone={timeZone} />

          {loading ? (
            <div className="min-h-[140px]" aria-hidden="true" />
          ) : error ? (
            <div className="flex flex-col items-center gap-2 py-8 text-sm text-destructive">
              <AlertCircle className="h-8 w-8" aria-hidden="true" /><p role="alert">{error}</p>
              <Button variant="outline" size="sm" onClick={reload}>إعادة المحاولة</Button>
            </div>
          ) : timings ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {PRAYER_KEYS.map((key) => {
                const isNext = schedule?.next?.key === key;
                const trackable = (TRACKED_PRAYERS as readonly string[]).includes(key);
                const checked = trackable && !!doneToday[key];
                const cardClass = `flex flex-col items-center justify-between rounded-xl border px-2.5 py-2.5 text-center transition-colors ${
                  isNext
                    ? 'border-primary bg-primary/10 ring-1 ring-primary/20'
                    : checked
                      ? 'border-border bg-muted/60'
                      : 'border-border/60 bg-background/50 hover:border-border hover:bg-muted/30'
                }`;
                const content = (
                  <>
                    <div className="flex items-center justify-center gap-1 text-xs font-medium text-muted-foreground">
                      <PrayerIcon prayer={key} className={`h-3.5 w-3.5 shrink-0 ${isNext ? 'text-primary' : 'text-muted-foreground'}`} />
                      <span className={isNext ? 'font-bold text-primary' : checked ? 'text-foreground/75' : undefined}>
                        {PRAYER_LABELS[key]}
                      </span>
                    </div>
                    <span className={`mt-1 text-sm font-bold tabular-nums sm:text-base ${checked && !isNext ? 'text-foreground/75' : 'text-foreground'}`}>
                      {formatPrayerClock(timings[key])}
                    </span>
                    <div className="mt-1 flex min-h-4 items-center justify-center gap-1">
                      {isNext && (
                        <span className="text-[10px] font-semibold text-primary">الصلاة القادمة</span>
                      )}
                      {checked && (
                        <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-[10px] font-semibold text-foreground/80">
                          تمّت
                        </span>
                      )}
                    </div>
                  </>
                );

                if (!trackable) {
                  return (
                    <div key={key} className={cardClass}>
                      {content}
                    </div>
                  );
                }

                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`أدّيت صلاة ${PRAYER_LABELS[key]}، الساعة ${formatPrayerClock(timings[key])}`}
                    aria-pressed={checked}
                    title={checked ? `تمت صلاة ${PRAYER_LABELS[key]} — اضغط للتراجع` : `اضغط لتسجيل أداء صلاة ${PRAYER_LABELS[key]}`}
                    onClick={() => togglePrayer(key)}
                    className={`${cardClass} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          ) : null}

          {!isLoggedIn && (
            <p className="mt-3 text-center text-xs text-muted-foreground">
              <a href="/auth/google" className="font-semibold text-primary hover:underline">سجّل الدخول</a> لحفظ سجل صلواتك في حسابك.
            </p>
          )}
          <p className="mt-2 text-center text-xs leading-relaxed text-muted-foreground">
            كيف تحسب المواقيت؟{' '}
            <button
              type="button"
              onClick={() => setMethodInfoOpen(true)}
              className="cursor-pointer font-semibold text-primary underline underline-offset-4 hover:text-primary/80"
            >
              اضغط هنا
            </button>
          </p>

          <ResponsiveSettingsDialog
            open={methodInfoOpen}
            onOpenChange={setMethodInfoOpen}
            title="كيف تُحسب المواقيت؟"
            description="تفاصيل الطريقة المعتمدة لحساب مواقيت الصلاة"
          >
            <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-foreground">
                <p className="font-semibold">
                  {activeMethod ? activeMethod.nameAr : 'رابطة العالم الإسلامي'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {activeMethod ? activeMethod.detail : 'فجر 18° وعشاء 17°'}
                </p>
              </div>
              <p>
                تُحسب المواقيت فلكياً لإحداثيات {cityLabel} وفق الطريقة المختارة أعلاه، وتُعرض بتوقيت {timeZone || 'دمشق (Asia/Damascus)'}.
              </p>
              <p>
                تُعد طريقة الحساب اختياراً فقهياً، ويمكنك مقارنتها مع أذان المسجد القريب وتغييرها في أي وقت من{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMethodInfoOpen(false);
                    setPrayerSettingsOpen(true);
                  }}
                  className="cursor-pointer font-semibold text-primary underline underline-offset-4"
                >
                  الإعدادات
                </button>.
              </p>
            </div>
          </ResponsiveSettingsDialog>
        </CardContent>
      </Card>

      {/* Dates, Qibla bearing & Ramadan imsakiya link */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {resolvedQibla && (
          <Card className="border-border bg-card/60">
            <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                    <Compass className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>اتجاه القبلة في {cityLabel}</span>
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {resolvedQibla.description_ar}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-sm font-bold tabular-nums text-primary">
                      {resolvedQibla.degrees}°
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">{resolvedQibla.direction_ar}</span>
                  </div>
                </div>
                <QiblaDial turn={resolvedQibla.degrees} aligned={false} mode="static" className="mx-0 w-24 shrink-0 sm:w-28" />
              </div>

              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  القياس من الشمال الحقيقي باتجاه عقارب الساعة نحو الكعبة المشرفة (<span dir="ltr">21.4225° N, 39.8262° E</span>).
                </p>
                <div>
                  <Link
                    href="/muslim/qibla"
                    className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary no-underline transition-colors hover:bg-primary/15"
                  >
                    <Compass className="h-4 w-4" aria-hidden="true" />
                    <span>استخدم بوصلة القبلة التفاعلية</span>
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="border-border bg-card/60">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                    <MoonStar className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{ramadanCtaTitle}</span>
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    جدول الشهر المبارك كاملاً مع مواعيد الإمساك والفجر والإفطار (المغرب) ونسخة جاهزة للطباعة.
                  </p>
                </div>
                <span className="shrink-0 rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">
                  1448 هـ
                </span>
              </div>

              {timings && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/70 bg-background/50 p-3 text-center">
                  <div>
                    <span className="block text-[11px] text-muted-foreground">الفجر اليوم</span>
                    <span className="mt-0.5 block text-sm font-bold tabular-nums text-foreground">
                      {formatPrayerClock(timings.Fajr)}
                    </span>
                  </div>
                  <div className="border-s border-border/60">
                    <span className="block text-[11px] text-muted-foreground">الإفطار (المغرب) اليوم</span>
                    <span className="mt-0.5 block text-sm font-bold tabular-nums text-foreground">
                      {formatPrayerClock(timings.Maghrib)}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div>
              <Link
                href={ramadanHref}
                className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary no-underline transition-colors hover:bg-primary/15"
              >
                <span>عرض إمساكية رمضان 1448</span>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Gregorian timetable (rendered from SSR props; gracefully omitted if fetch failed) */}
      {monthlyCalendar && monthlyCalendar.days.length > 0 && (() => {
        const days = monthlyCalendar.days;
        const todayIndex = todayInfo?.iso ? days.findIndex((d) => d.date === todayInfo.iso) : -1;
        const windowStart = todayIndex >= 0 ? Math.max(0, todayIndex - 4) : 0;
        const windowEnd = todayIndex >= 0 ? Math.min(days.length, todayIndex + 5) : days.length;
        const hasMore = windowStart > 0 || windowEnd < days.length;
        const visibleDays = !calendarExpanded && hasMore ? days.slice(windowStart, windowEnd) : days;

        return (
          <section aria-labelledby="monthly-timetable-heading">
            <Card className="border-border bg-card/60">
              <CardContent className="p-5 sm:p-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 id="monthly-timetable-heading" className="flex items-center gap-2 text-lg font-bold text-foreground">
                    <Calendar className="h-5 w-5 text-primary" aria-hidden="true" />
                    <span>جدول مواقيت الصلاة لشهر {monthlyCalendar.month_ar} {monthlyCalendar.year} في {initialCityName ?? 'دمشق'}</span>
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">توقيت دمشق (24 ساعة)</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => setCalendarShareOpen(true)}
                    >
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>تصدير صورة</span>
                    </Button>
                  </div>
                </div>

                <Table>
                  <caption className="sr-only">
                    جدول مواقيت الصلاة اليومية لشهر {monthlyCalendar.month_ar} {monthlyCalendar.year} في {initialCityName ?? 'دمشق'}
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col" className="whitespace-nowrap">التاريخ</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">اليوم</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">الفجر</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">الشروق</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">الظهر</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">العصر</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">المغرب</TableHead>
                      <TableHead scope="col" className="whitespace-nowrap">العشاء</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleDays.map((day) => {
                      const isToday = todayInfo?.iso === day.date;
                      return (
                        <TableRow
                          key={day.date}
                          aria-current={isToday ? 'date' : undefined}
                          className={isToday ? 'bg-primary/10 font-semibold hover:bg-primary/15' : undefined}
                        >
                          <TableCell className="whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span>{formatGregorianSyrianShort(day.date)}</span>
                              {isToday && (
                                <Badge variant="secondary" className="text-[10px]">اليوم</Badge>
                              )}
                            </div>
                            {day.hijri_day && day.hijri_month && (
                              <div className={isToday ? 'text-[11px] text-foreground/80' : 'text-[11px] text-muted-foreground'}>
                                {day.hijri_day} {day.hijri_month} {day.hijri_year} هـ
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{day.weekday_ar}</TableCell>
                          <TableCell dir="ltr" className="font-mono tabular-nums whitespace-nowrap">{day.timings.Fajr}</TableCell>
                          <TableCell dir="ltr" className="font-mono tabular-nums whitespace-nowrap">{day.timings.Sunrise}</TableCell>
                          <TableCell dir="ltr" className="font-mono tabular-nums whitespace-nowrap">{day.timings.Dhuhr}</TableCell>
                          <TableCell dir="ltr" className="font-mono tabular-nums whitespace-nowrap">{day.timings.Asr}</TableCell>
                          <TableCell dir="ltr" className="font-mono tabular-nums whitespace-nowrap">{day.timings.Maghrib}</TableCell>
                          <TableCell dir="ltr" className="font-mono tabular-nums whitespace-nowrap">{day.timings.Isha}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                {hasMore && (
                  <div className="mt-4 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-expanded={calendarExpanded}
                      onClick={() => setCalendarExpanded((prev) => !prev)}
                    >
                      {calendarExpanded ? 'عرض أيام أقل' : `عرض المزيد (${days.length - visibleDays.length} يوماً)…`}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
            <SharePrayerCalendarDialog
              calendar={monthlyCalendar}
              citySlug={initialCity}
              cityName={initialCityName ?? 'دمشق'}
              todayIso={todayInfo?.iso ?? null}
              open={calendarShareOpen}
              onOpenChange={setCalendarShareOpen}
            />
          </section>
        );
      })()}

      {/* Arabic FAQ section */}
      <section aria-labelledby="prayer-faq-heading">
        <Card className="border-border bg-card/60">
          <CardContent className="p-5 sm:p-6">
            <h2 id="prayer-faq-heading" className="mb-4 flex items-center gap-2 text-lg font-bold text-foreground">
              <HelpCircle className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>أسئلة شائعة حول مواقيت الصلاة</span>
            </h2>
            <Accordion type="multiple" defaultValue={['method']}>
              <AccordionItem value="method">
                <AccordionTrigger>ما طريقة الحساب المعتمدة لمواقيت الصلاة في سوريا ولماذا؟</AccordionTrigger>
                <AccordionContent>
                  <p>
                    نعتمد افتراضياً طريقة <strong>رابطة العالم الإسلامي</strong> (زاوية الفجر 18° وزاوية العشاء 17°)، لأنها المعيار الفلكي المتوافق مع التوقيت الرسمي المعتمد في المساجد السورية. ويمكنك تغيير طريقة الحساب من زر الإعدادات أعلاه إذا كنت تتبع مذهباً أو تقويماً آخر.
                  </p>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="difference">
                <AccordionTrigger>لماذا قد يختلف الوقت المعروض عن أذان المسجد القريب بدقيقة أو دقيقتين؟</AccordionTrigger>
                <AccordionContent>
                  <p>
                    تُحسب المواقيت لإحداثيات مركز المحافظة، بينما تعتمد بعض المساجد والمواقيت الورقية هوامش احتياط (دقيقة إلى دقيقتين) أو تختلف قليلاً بحسب الموقع الجغرافي داخل المحافظة والارتفاع عن سطح البحر وتقريب الثواني.
                  </p>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="imsak">
                <AccordionTrigger>ما علاقة وقت الإمساك بوقت صلاة الفجر؟</AccordionTrigger>
                <AccordionContent>
                  <p>
                    وقت الإمساك تنبيه احتياطي يسبق أذان الفجر بنحو عشر دقائق لتذكير الصائم بقرب انتهاء وقت السحور، أما بداية الصيام شرعياً فتكون عند طلوع الفجر الصادق (وقت صلاة الفجر).
                  </p>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="qibla">
                <AccordionTrigger>كيف يُحسب اتجاه القبلة للمحافظة؟</AccordionTrigger>
                <AccordionContent>
                  <p>
                    يُحسب اتجاه القبلة هندسياً عبر مسار الدائرة العظمى من إحداثيات مركز المحافظة إلى الكعبة المشرفة في مكة المكرمة (<span dir="ltr">21.4225° N, 39.8262° E</span>)، وتُقاس الزاوية بالدرجات من الشمال الحقيقي باتجاه عقارب الساعة.
                  </p>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="imsakiya">
                <AccordionTrigger>أين أجد إمساكية شهر رمضان المبارك كاملةً؟</AccordionTrigger>
                <AccordionContent>
                  <p>
                    يمكنك تصفح جدول الشهر الكريم كاملاً مع مواعيد الإمساك والإفطار ونسخة مخصصة للطباعة في صفحة{' '}
                    <Link href={ramadanHref} className="font-semibold text-primary underline underline-offset-4">
                      {ramadanCtaTitle}
                    </Link>.
                  </p>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
      </section>

      {/* Syrian Governorates Prayer Times Directory (internal SEO links) */}
      <nav aria-label={initialCity ? 'مواقيت الصلاة في محافظات أخرى' : 'مواقيت الصلاة في المحافظات السورية'} className="rounded-xl border border-border/70 bg-card/50 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-foreground">
          <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2>{initialCity ? 'مواقيت الصلاة في محافظات أخرى' : 'مواقيت الصلاة في المحافظات السورية'}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {otherCities.map((gov) => (
            <Link
              key={gov.id}
              href={`/muslim/prayer/${gov.id}`}
              className="rounded-lg border border-border/60 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              {gov.nameAr}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
