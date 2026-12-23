import { useEffect, useId, useMemo, useState } from 'react';
import { getLunarMilestones, moonLitPath } from '@/Lib/astronomy';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { currentNight, NIGHT_TIME_ZONE, nightSky, syriaDate, windowHours } from '../_lib/nightsTonight';
import { nightsControl } from './NightsTimeline';

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: NIGHT_TIME_ZONE, hour: '2-digit', minute: '2-digit' });
/** A gap this short is not worth setting up a camera for. */
const USEFUL_HOURS = 0.25;

/** The chosen night: how bright the Moon is, and when it is down in full darkness. */
export function NightsMoon({ lat, lng, place }: { lat: number; lng: number; place: string }) {
  const id = useId();
  // The server does not know the reader's date, so the night appears after mount.
  const [date, setDate] = useState('');
  useEffect(() => setDate(currentNight(new Date())), []);
  const night = useMemo(() => {
    try {
      return date ? { sky: nightSky(date, lat, lng), next: getLunarMilestones(new Date(`${date}T12:00:00+03:00`), NIGHT_TIME_ZONE).nextNewMoon } : undefined;
    } catch {
      return;
    }
  }, [date, lat, lng]);
  const lit = night && moonLitPath(20, 20, 18, night.sky.moon.phaseAngleRad);
  const windows = night?.sky.moonless.filter((window) => windowHours(window) >= USEFUL_HOURS) ?? [];

  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 border-t border-nights-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="font-semibold text-nights-ink">{nightsCopy.skyNightTitle}</h2>
        <label className="flex items-center gap-2 text-sm text-nights-muted">
          {nightsCopy.skyNightDate}
          <input type="date" dir="ltr" value={date} className={nightsControl + ' tabular-nums [color-scheme:dark]'}
            onChange={(event) => event.target.value && setDate(event.target.value)} />
        </label>
      </div>
      {night && (
        <div className="mt-3 flex items-start gap-3">
          <svg viewBox="0 0 40 40" className="mt-1 size-12 shrink-0" aria-hidden="true" focusable="false">
            <circle cx={20} cy={20} r={18} className="fill-nights-raised stroke-nights-muted" strokeWidth={0.75} />
            {lit && <path d={lit} className="fill-nights-ink" />}
          </svg>
          <div className="min-w-0 space-y-1 text-sm text-nights-muted" role="status">
            <p>{fillNightsCopy(nightsCopy.skyMoonLit, { phase: night.sky.moon.phaseNameAr, percent: night.sky.moon.illuminationPct })}</p>
            {windows.length ? (
              <p className="text-base font-semibold text-nights-ink">
                {nightsCopy.skyMoonless}{' '}
                {windows.map(({ start, end }) => (
                  <span key={start.getTime()} className="block tabular-nums">
                    {fillNightsCopy(nightsCopy.skyWindow, { from: clock.format(start), to: clock.format(end) })}
                  </span>
                ))}
              </p>
            ) : <p className="font-semibold text-nights-ink">{nightsCopy.skyMoonlessNone}</p>}
            <p>{fillNightsCopy(nightsCopy.skyNightPlace, { place })}</p>
            <p>{fillNightsCopy(nightsCopy.skyNewMoon, { date: formatGregorianSyrianShort(syriaDate(night.next)) })}</p>
          </div>
        </div>
      )}
    </section>
  );
}
