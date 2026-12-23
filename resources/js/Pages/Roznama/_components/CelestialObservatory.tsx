import { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { AlertCircle, MapPin } from 'lucide-react';
import { Badge, badgeVariants } from '@/Components/ui/badge';
import { cn } from '@/Lib/utils';
import { Node } from '@/Components/brand/Node';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import {
  DEFAULT_PRAYER_METHOD,
  PRAYER_KEYS,
  PRAYER_LABELS,
  type PrayerKey,
  type PrayerMethod,
} from '@/Domain/prayer/methods';
import { formatHijriDate } from '@/Domain/prayer/hijri';
import { prayerSchedule } from '@/Domain/prayer/nextPrayer';
import { wallDateIn } from '@/Domain/prayer/zonedTime';
import { PrayerIcon } from '@/Domain/prayer/PrayerIcon';
import { WeatherIcon } from '@/Domain/weather/WeatherIcon';
import type { WeatherCurrent } from '@/Domain/weather/weather';
import { formatDuration } from '@/Lib/format';
import { formatGregorianSyrian, formatGregorianSyrianShort } from '@/Lib/syrian-date';
import {
  formatDaysCountdownAr,
  getLunarMilestones,
  getMoonState,
  getSolarDaylightState,
  localWallHours,
  resolveDaylightTimeline,
} from '../_lib/astronomy';
import { LunarPhaseDial } from './LunarPhaseDial';
import { DaylightHorizonBar } from './DaylightHorizonBar';

const PRAYER_EVENTS = PRAYER_KEYS.map((key) => ({ key, label: PRAYER_LABELS[key] }));

export interface RoznamaServerToday {
  iso: string;
  gregorianAr: string;
  hijriAr: string;
}

/** Leaf 1-second prayer countdown & open schedule list synced with the solar horizon ticks. */
function LivePrayerList({
  prayerTimes,
  prayerTimeZone,
  loading,
  error,
  hoveredPrayer,
  onHoverPrayer,
}: {
  prayerTimes: Record<string, string> | null;
  prayerTimeZone?: string;
  loading: boolean;
  error: string | null;
  hoveredPrayer: PrayerKey | null;
  onHoverPrayer: (key: PrayerKey | null) => void;
}) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!prayerTimes) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [prayerTimes]);

  const schedule = useMemo(
    () => prayerSchedule(prayerTimes, now, { timeZone: prayerTimeZone }),
    [prayerTimes, now, prayerTimeZone],
  );

  return (
    <div className="min-w-0">
      {/* Accent-hairline next-prayer countdown (no nested box) */}
      {schedule?.next ? (
        <div className="my-4 flex min-h-[52px] items-center justify-between gap-3 border-s-2 border-primary ps-3.5 py-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <PrayerIcon prayer={schedule.next.key} className="h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-muted-foreground">الموعد القادم</span>
              <span className="block truncate text-base font-bold text-primary">
                {schedule.next.isPrayer ? `صلاة ${schedule.next.label}` : schedule.next.label}
              </span>
            </div>
          </div>
          <div className="shrink-0 text-end font-mono tabular-nums">
            <span className="block text-[10px] font-medium text-muted-foreground">المتبقي</span>
            <span
              dir="ltr"
              translate="no"
              className="inline-block text-xl font-bold tracking-wider text-primary"
            >
              {formatDuration(schedule.next.remainingMs)}
            </span>
          </div>
        </div>
      ) : (
        <div className="my-4 min-h-[52px] border-s-2 border-border/60 ps-3.5" aria-hidden="true" />
      )}

      {loading || !prayerTimes ? (
        error ? (
          <div className="flex min-h-[264px] flex-col items-center justify-center gap-2 py-8 text-center text-sm text-destructive">
            <AlertCircle className="h-7 w-7 text-destructive" aria-hidden="true" />
            <p role="alert">{error}</p>
          </div>
        ) : (
          <div className="min-h-[264px] divide-y divide-border/40" aria-hidden="true">
            {PRAYER_EVENTS.map((ev) => (
              <div key={ev.key} className="h-11" />
            ))}
          </div>
        )
      ) : (
        <ul className="min-h-[264px] divide-y divide-border/50">
          {PRAYER_EVENTS.map((ev) => {
            const isActive = schedule?.active?.key === ev.key;
            const isNext = schedule?.next?.key === ev.key;
            const isHovered = hoveredPrayer === ev.key;
            return (
              <li key={ev.key}>
                <button
                  type="button"
                  onClick={() => onHoverPrayer(ev.key)}
                  onMouseEnter={() => onHoverPrayer(ev.key)}
                  onMouseLeave={() => onHoverPrayer(null)}
                  onFocus={() => onHoverPrayer(ev.key)}
                  onBlur={() => onHoverPrayer(null)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : isNext
                        ? 'bg-primary/10 text-foreground'
                        : isHovered
                          ? 'bg-muted/50 text-foreground'
                          : 'text-foreground hover:bg-muted/35'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <PrayerIcon
                      prayer={ev.key}
                      className={`h-4 w-4 ${
                        isActive
                          ? 'text-primary-foreground'
                          : ev.key === 'Sunrise'
                            ? 'text-warning'
                            : 'text-primary'
                      }`}
                    />
                    <span className="text-sm font-semibold">{ev.label}</span>
                    {isActive && (
                      <span
                        className={cn(
                          badgeVariants({ variant: 'default' }),
                          'h-5 bg-primary-foreground px-1.5 text-[10px] font-bold text-primary hover:bg-primary-foreground/90',
                        )}
                      >
                        الآن
                      </span>
                    )}
                    {!isActive && isNext && (
                      <span
                        className={cn(
                          badgeVariants({ variant: 'outline' }),
                          'h-5 border-primary/30 px-1.5 text-[10px] font-bold text-primary',
                        )}
                      >
                        التالي
                      </span>
                    )}
                  </span>
                  <span dir="ltr" translate="no" className="font-mono text-sm font-bold tabular-nums">
                    {prayerTimes[ev.key]}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface CelestialObservatoryProps {
  mounted: boolean;
  /** Deterministic midday instant on SSR; live minute-refreshed Date on client. */
  referenceDate: Date;
  latitude: number;
  longitude: number;
  placeLabel: string;
  isAutoGeo: boolean;
  weather: WeatherCurrent | null;
  prayerTimes: Record<string, string> | null;
  prayerTimeZone?: string;
  apiHijri: string | null;
  serverToday?: RoznamaServerToday;
  fallbackDate: Date;
  loadingPrayer: boolean;
  prayerError: string | null;
  method: number;
  chosenMethod?: PrayerMethod;
}

/**
 * Open, frameless Al-Madar Celestial & Daylight Observatory for `/roznama`:
 * Zero nested boxes — places the live clock, Syrian/Hijri dates, real NASA LRO
 * 3D Moon, frameless Solar Horizon Arch, and Prayer Schedule directly on the
 * page ground separated by calm architectural hairlines.
 */
export function CelestialObservatory({
  mounted,
  referenceDate,
  latitude,
  longitude,
  placeLabel,
  isAutoGeo,
  weather,
  prayerTimes,
  prayerTimeZone,
  apiHijri,
  serverToday,
  fallbackDate,
  loadingPrayer,
  prayerError,
  method,
  chosenMethod,
}: CelestialObservatoryProps) {
  const [hoveredPrayer, setHoveredPrayer] = useState<PrayerKey | null>(null);

  // 30-second refresh for live sun marker along the horizon curve.
  const [dialNow, setDialNow] = useState<Date>(() => referenceDate);
  useEffect(() => {
    if (!mounted) {
      setDialNow(referenceDate);
      return;
    }
    setDialNow(new Date());
    const timer = setInterval(() => setDialNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, [mounted, referenceDate]);

  const astroDate = mounted ? dialNow : referenceDate;

  // Use one consistent time zone across solar ephemeris, live clock, and lunar dates:
  // Damascus during SSR/pre-mount, and the resolved prayerTimeZone (or device zone) after mount.
  const effectiveTimeZone = mounted ? prayerTimeZone : 'Asia/Damascus';

  const moon = useMemo(() => getMoonState(astroDate), [astroDate]);
  const milestones = useMemo(() => getLunarMilestones(astroDate, effectiveTimeZone), [astroDate, effectiveTimeZone]);

  const solar = useMemo(
    () => getSolarDaylightState(astroDate, latitude, longitude, effectiveTimeZone),
    [astroDate, latitude, longitude, effectiveTimeZone],
  );

  const liveClockHours = mounted ? localWallHours(astroDate, effectiveTimeZone) : solar.localClockHours;
  // Ignore retained timings/hijri from a previous location while replacement timings are loading or failed.
  const activePrayerTimes = loadingPrayer || prayerError ? null : prayerTimes;
  const activeApiHijri = loadingPrayer || prayerError ? null : apiHijri;
  const daylightTimeline = useMemo(
    () => resolveDaylightTimeline(activePrayerTimes, solar, liveClockHours),
    [activePrayerTimes, solar, liveClockHours],
  );

  const formatShortDateInZone = (target: Date) => {
    if (effectiveTimeZone) {
      const wall = wallDateIn(target, effectiveTimeZone);
      return formatGregorianSyrianShort(new Date(wall.year, wall.month - 1, wall.day), 'latn');
    }
    return formatGregorianSyrianShort(target, 'latn');
  };

  const gregorianText = mounted
    ? effectiveTimeZone
      ? (() => {
          const wall = wallDateIn(astroDate, effectiveTimeZone);
          return formatGregorianSyrian(new Date(wall.year, wall.month - 1, wall.day), 'latn');
        })()
      : formatGregorianSyrian(astroDate, 'latn')
    : serverToday?.gregorianAr || formatGregorianSyrian(fallbackDate, 'latn');

  const hijriText = mounted
    ? activeApiHijri
      ? `${activeApiHijri} هـ`
      : formatHijriDate(astroDate, effectiveTimeZone, 'latn')
    : serverToday?.hijriAr || '\u00A0';

  const yearPct = Math.round(solar.yearProgress * 100);
  const nextSyzygy =
    milestones.daysToFullMoon <= milestones.daysToNewMoon
      ? {
          label: 'البدر القادم',
          days: milestones.daysToFullMoon,
          date: milestones.nextFullMoon,
        }
      : {
          label: 'المحاق القادم',
          days: milestones.daysToNewMoon,
          date: milestones.nextNewMoon,
        };

  return (
    <section
      aria-label="المرصد اليومي للقمر والنهار ومواقيت الصلاة"
      className="grid grid-cols-1 gap-8 border-b border-border pb-8 lg:grid-cols-12 lg:gap-10"
    >
      {/* Start Stage (7 cols): Today, Live Clock, Real NASA 3D Moon & Frameless Solar Horizon */}
      <div className="flex flex-col justify-between lg:col-span-7">
        <div>
          <h2 className="sr-only">التاريخ اليوم والطور القمري ومسار النهار</h2>

          {/* Quiet inline context row (no pills/boxes) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{placeLabel}</span>
              {isAutoGeo && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                  تلقائي
                </Badge>
              )}
            </span>

            {weather && (
              <>
                <Node size="xs" className="opacity-70" />
                <span className="inline-flex items-center gap-1.5">
                  <WeatherIcon code={weather.icon} className="h-3.5 w-3.5 shrink-0" />
                  <span dir="ltr" translate="no" className="font-mono font-bold text-foreground tabular-nums">
                    {weather.temp}°C
                  </span>
                  <span>{weather.description}</span>
                </span>
              </>
            )}

            <Node size="xs" className="opacity-70" />
            <span>
              فصل {solar.seasonNameAr} · اليوم {solar.dayOfYear} من {solar.daysInYear} ({yearPct}%)
            </span>
          </div>

          {/* Focal Row: Equatorial grid locks the hairline between Dates (top) and Lunar Telemetry (bottom) to the Moon's exact 50% horizon axis */}
          <div className="mt-6 flex flex-col-reverse items-center justify-between gap-6 sm:flex-row sm:items-center sm:gap-7">
            <div className="w-full min-w-0 flex-1 text-center sm:grid sm:min-h-52 sm:grid-rows-[1fr_1px_1fr] sm:text-start lg:min-h-56">
              {/* Upper hemisphere: Gregorian & Hijri dates resting cleanly above the equatorial hairline */}
              <div className="flex flex-col justify-end pb-4 sm:pb-4">
                <div className="font-display text-2xl font-extrabold leading-tight [word-spacing:0.06em] text-foreground sm:text-[1.85rem] lg:text-[2rem]">
                  {gregorianText}
                </div>

                <div className="mt-2 inline-flex min-h-[1.35rem] items-center justify-center gap-2 text-base font-bold text-primary sm:justify-start sm:text-lg">
                  <Node size="xs" />
                  <span>{hijriText}</span>
                </div>
              </div>

              {/* Exact equatorial hairline aligned with the Moon bezel's 3-o'clock / 9-o'clock axis */}
              <div aria-hidden="true" className="h-px w-full bg-border/75" />

              {/* Lower hemisphere: Lunar phase & synodic telemetry resting cleanly below the equatorial hairline */}
              <div className="flex flex-col justify-start pt-4 sm:pt-4">
                <div className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 sm:justify-start">
                  <span className="text-xs font-medium text-muted-foreground">الطور القمري اليوم:</span>
                  <span className="font-display text-lg font-extrabold [word-spacing:0.08em] text-foreground">
                    {moon.phaseNameAr}
                  </span>
                </div>

                <dl className="mt-2.5 flex flex-wrap items-baseline justify-center gap-x-6 gap-y-2 text-xs sm:justify-start">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">الإضاءة</dt>
                    <dd dir="ltr" translate="no" className="mt-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                      {moon.illuminationPct}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">عمر القمر</dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                      {moon.ageDays.toFixed(1)}{' '}
                      <span className="font-sans text-[11px] font-medium text-muted-foreground">يوم</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">{nextSyzygy.label}</dt>
                    <dd className="mt-0.5 text-sm font-bold text-foreground">
                      {formatDaysCountdownAr(nextSyzygy.days)}{' '}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        ({formatShortDateInZone(nextSyzygy.date)})
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Real NASA LRO 3D Moon floating cleanly in its 60-tick Al-Madar bezel */}
            <div className="w-44 shrink-0 sm:w-52 lg:w-56">
              <LunarPhaseDial moon={moon} />
            </div>
          </div>
        </div>

        {/* Frameless Solar Elevation Horizon Arch & Daylight Metrics */}
        <DaylightHorizonBar
          timeline={daylightTimeline}
          showLiveMarker={mounted}
          highlightedPrayerKey={hoveredPrayer}
          className="mt-7 border-t border-border/60 pt-5"
        />
      </div>

      {/* End Rail (5 cols): Clean Hairline-Separated Prayer Schedule */}
      <div className="flex flex-col justify-between border-t border-border/70 pt-6 lg:col-span-5 lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0">
        <div>
          <div className="flex items-center justify-between gap-2 pb-1">
            <SectionHeading as="h2" className="min-w-0 flex-1 [word-spacing:0.06em]">
              <span className="truncate">مواقيت الصلاة في {placeLabel}</span>
            </SectionHeading>
            {activeApiHijri && (
              <span className="hidden shrink-0 text-xs font-medium text-muted-foreground sm:inline">
                {activeApiHijri} هـ
              </span>
            )}
          </div>

          <LivePrayerList
            prayerTimes={activePrayerTimes}
            prayerTimeZone={prayerTimeZone}
            loading={loadingPrayer}
            error={prayerError}
            hoveredPrayer={hoveredPrayer}
            onHoverPrayer={setHoveredPrayer}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3 text-[11px] text-muted-foreground">
          <p className="leading-relaxed">
            {method === DEFAULT_PRAYER_METHOD || !chosenMethod
              ? 'طريقة رابطة العالم الإسلامي (فجر 18° وعشاء 17°)، معتمد من وزارة الأوقاف.'
              : `طريقة ${chosenMethod.nameAr} (${chosenMethod.detail}) — اخترتها في الإعدادات.`}
          </p>
          <Link href="/muslim/ramadan" className="shrink-0 font-semibold text-primary hover:underline">
            إمساكية رمضان
          </Link>
        </div>
      </div>
    </section>
  );
}
