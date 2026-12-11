import { useEffect, useState } from 'react';
import { CloudSun } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { formatNumber } from '@/Lib/number';
import { WeatherIcon } from '@/Domain/weather/WeatherIcon';
import { weatherCodeAr, windFromAr, wmoIconCode } from '@/Domain/weather/weather';
import { aqiCategory } from '@/Domain/atlas/indicators';
import { useAtlasEnvironment } from '@/Domain/atlas/api';

/** Minutes since an ISO time, or null without one. */
function minutesSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : Math.max(0, Math.round((now - at) / 60_000));
}

function minutesPhrase(n: number): string {
  if (n <= 1) return 'دقيقة';
  if (n === 2) return 'دقيقتين';
  if (n <= 10) return `${n} دقائق`;
  return `${n} دقيقة`;
}

/**
 * The weather and air quality now at a unit (doc 06 § The detail card, 4).
 * A governorate's strip loads with its card (one call serves all 14); a
 * district's waits for a click, since it is a call of its own. Loading,
 * failure and a stale answer all stay inside the strip: nobody asked for it,
 * so it never raises a toast.
 */
export function LiveStrip({ unitId }: { unitId: string }) {
  const governorate = unitId.startsWith('gov:');
  const [asked, setAsked] = useState(governorate);
  useEffect(() => setAsked(governorate), [unitId, governorate]);

  const query = useAtlasEnvironment(unitId, asked);
  const live = query.data?.units[unitId];
  const [now, setNow] = useState<number | null>(null);
  // Advance the clock while a stale age is on screen: a page left open must
  // not keep saying "five minutes ago" an hour later.
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [query.dataUpdatedAt]);

  if (!asked) {
    return (
      <Button variant="outline" size="sm" className="w-full" onClick={() => setAsked(true)}>
        <CloudSun className="h-4 w-4" aria-hidden="true" />
        الطقس وجودة الهواء الآن في مركز المنطقة
      </Button>
    );
  }

  if (query.isPending) {
    return (
      <div>
        <p role="status" className="sr-only">جارٍ جلب الطقس الآن…</p>
        <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      </div>
    );
  }

  if (query.isError || !live || (live.weather === null && live.air === null)) {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        تعذّر جلب الطقس الآن.
      </p>
    );
  }

  const { weather, air } = live;
  const icon = wmoIconCode(weather?.weather_code, weather?.is_day ?? true);
  const sky = weather?.weather_code === null || weather?.weather_code === undefined ? null : weatherCodeAr(weather.weather_code);
  const wind = windFromAr(weather?.wind_direction_deg);
  const category = aqiCategory(air?.us_aqi);
  // Each source keeps its own age: weather may be fresh while air quality is
  // yesterday's saved answer, and one combined timestamp would hide that. The
  // source's flag says it is kept; the unit's reading carries its own time.
  const source = (key: 'weather' | 'air') => query.data?.sources.find((candidate) => candidate.key === key);
  const weatherStale = Boolean(source('weather')?.stale);
  const airStale = Boolean(source('air')?.stale);
  const weatherAge = weatherStale && now !== null ? minutesSince(weather?.observed_at, now) : null;
  const airAge = airStale && now !== null ? minutesSince(air?.observed_at, now) : null;

  return (
    <div className="space-y-2 text-xs">
      {weather && (
        <div className="flex items-center gap-2.5">
          {icon && <WeatherIcon code={icon} className="h-7 w-7 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">
              <span dir="ltr" className="tabular-nums">{formatNumber(weather.temperature_c, 0)}°</span>
              {sky && <span className="ms-1.5 font-normal text-muted-foreground">{sky}</span>}
            </p>
            <p className="text-muted-foreground">
              {weather.wind_kmh !== null && (
                <>
                  رياح {wind ?? ''} <span dir="ltr" className="tabular-nums">{formatNumber(weather.wind_kmh, 0)}</span> كم/سا
                </>
              )}
              {weather.humidity_pct !== null && (
                <>
                  {' · '}رطوبة <span dir="ltr" className="tabular-nums">{weather.humidity_pct}%</span>
                </>
              )}
              {weather.tomorrow && weather.tomorrow.min_c !== null && weather.tomorrow.max_c !== null && (
                <>
                  {' · '}غداً{' '}
                  <span dir="ltr" className="tabular-nums">
                    {formatNumber(weather.tomorrow.min_c, 0)}°–{formatNumber(weather.tomorrow.max_c, 0)}°
                  </span>
                </>
              )}
            </p>
            {weatherStale && (
              <p className="text-muted-foreground">
                {weatherAge !== null ? `آخر قراءة للطقس قبل ${minutesPhrase(weatherAge)}.` : 'قراءة طقس محفوظة من آخر تحديث متاح.'}
              </p>
            )}
          </div>
        </div>
      )}

      {air && air.us_aqi !== null && (
        <p className="text-muted-foreground">
          جودة الهواء: <span className="font-semibold text-foreground">{category}</span> (مؤشر جودة الهواء الأمريكي{' '}
          <span dir="ltr" className="tabular-nums">{air.us_aqi}</span>)
          {air.pm2_5 !== null && (
            <>
              {' · '}الجسيمات الدقيقة <span dir="ltr">PM2.5</span>:{' '}
              <span dir="ltr" className="tabular-nums">{formatNumber(air.pm2_5, 0)}</span> ميكروغرام/م³
            </>
          )}
          {air.dust !== null && (
            <>
              {' · '}الغبار: <span dir="ltr" className="tabular-nums">{formatNumber(air.dust, 0)}</span> ميكروغرام/م³
            </>
          )}
          <span className="block">تقدير نموذجي (CAMS) وليس قياساً من محطة أرضية.</span>
          {airStale && (
            <span className="block">
              {airAge !== null ? `آخر قراءة لجودة الهواء قبل ${minutesPhrase(airAge)}.` : 'قراءة جودة هواء محفوظة من آخر تحديث متاح.'}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
