import { useEffect, useState } from 'react';
import { Moon } from 'lucide-react';
import { WidgetShell } from '../../_components/WidgetShell';
import { useWidgetQuery } from '../../_lib/query';
import { sources } from '../../_lib/sources';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import type { WidgetProps } from '../../_lib/types';
import { configCity, prayerWidget, type PrayerConfig } from './index';
import { useLocationPreference, resolvePrayerParams } from '@/Domain/location/preference';
import { PRAYER_KEYS, PRAYER_LABELS } from '@/Domain/prayer/methods';
import { nextPrayer } from '@/Domain/prayer/nextPrayer';
import { prayerTimeZone } from '@/Domain/prayer/times';
import { readStoredMethod } from '@/Domain/settings/prefs';

function countdown(to: Date, now: Date): string {
  const total = Math.max(0, Math.floor((to.getTime() - now.getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h > 0 ? `${h} س ${m} د` : `${m} د`;
}

export default function PrayerView({ config, rows }: WidgetProps<PrayerConfig>) {
  // A city the tile pins wins; a new or seeded tile follows the site's one
  // location preference (set in /muslim, Home or Roznama), including a resolved
  // GPS/IP point and manual coordinates.
  const location = useLocationPreference();
  const governorate = configCity(config) ?? location.city;
  const storedMethod = readStoredMethod();
  const method = Number(config.method ?? storedMethod) || storedMethod;
  const params = resolvePrayerParams({ ...location, city: governorate }, method);
  const query = useWidgetQuery(prayerWidget, JSON.stringify(params), () =>
    sources.prayerTimes(params),
  );
  const [now, setNow] = useState(() => new Date());

  // the countdown ticks locally; refetching once a day is enough for the timings
  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(tick);
  }, []);

  const timings: Record<string, string> | undefined = query.data?.timings;
  // A tile this small says "today's prayers are over" instead of showing
  // tomorrow's Fajr: rollover off, the one named difference from the pages.
  // Sunrise is an event, not a prayer, so it is never "next" here.
  // Timings are wall-clock times at the location, so place them in its zone.
  const timeZone = prayerTimeZone({ ...location, city: governorate }, query.data?.timezone);
  const next = timings ? nextPrayer(timings, now, { includeSunrise: false, rollover: false, timeZone }) : null;
  const hijri = query.data?.hijri;

  return (
    <WidgetShell
      title={`مواقيت الصلاة · ${GOVERNORATES_BY_ID[governorate]?.nameAr ?? ''}`}
      icon={Moon}
      loading={query.isPending}
      refreshing={query.isFetching && !query.isPending}
      error={query.isError ? 'تعذر تحميل المواقيت' : null}
      onRetry={() => query.refetch()}
    >
      <div className="flex h-full flex-col items-center justify-center gap-1 px-3">
        <p className="flex items-baseline gap-2 text-xl font-semibold leading-tight text-foreground">
          {next ? (
            <>
              {next.label} <span dir="ltr" className="tabular-nums">{next.time}</span>
            </>
          ) : 'انتهت صلوات اليوم'}
        </p>
        {rows > 1 && (
          <>
            <p className="flex flex-wrap justify-center gap-x-3 text-xs text-muted-foreground">
              {next && <span>بعد {countdown(next.at, now)}</span>}
              {hijri && <span>{hijri.day} {hijri.month} {hijri.year} هـ</span>}
            </p>
            <ul className="mt-1 grid w-full grid-cols-5 gap-1 border-t border-border pt-1.5">
              {PRAYER_KEYS.filter((key) => key !== 'Sunrise' && timings?.[key]).map((key) => (
                <li
                  key={key}
                  className={`flex flex-col items-center gap-0.5 text-xs leading-tight ${next?.key === key ? 'font-semibold text-primary' : 'text-muted-foreground'}`}
                >
                  <span>{PRAYER_LABELS[key]}</span>
                  <span dir="ltr" className="tabular-nums">{timings?.[key].slice(0, 5)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </WidgetShell>
  );
}
