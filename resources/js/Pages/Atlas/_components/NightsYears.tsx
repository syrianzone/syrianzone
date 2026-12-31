import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { formatNumber } from '@/Lib/number';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { GOVERNORATE_SHAPES, type Box } from '../_lib/geometry';
import { codesForMonth, monthName, sameMonthAcrossYears, type NightsManifest, type NightsTimelineEntry } from '../_lib/nights';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { nightsFocusCrop } from '../_lib/nightsMap';
import { maskNightCodes, type NightsReading } from '../_lib/nightsPlaces';
import type { NightsMonthGroup } from '../_lib/nightsRecurrence';
import { createRaster, paintThumbnail } from '../_lib/nightsRaster';
import { NightsRadianceLegend } from './NightsRadianceLegend';
import { nightsControl } from './NightsTimeline';

const thumbnails = new WeakMap<Uint8Array, Map<string, string>>();
const CACHE_LIMIT = 90;

function NightsYearSheet({ manifest, years, current, base, gov, grids, offsets, crop, readings, recurring, onSelect }: {
  manifest: NightsManifest;
  years: ReturnType<typeof sameMonthAcrossYears>;
  current: string;
  base?: string;
  gov?: string;
  grids: Uint8Array | null;
  offsets?: readonly number[];
  crop: Box;
  readings?: NightsReading[];
  recurring: boolean;
  onSelect: (entry: NightsTimelineEntry, announce: boolean) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<{ grids: Uint8Array; key: string; urls: Record<string, string> }>();
  const [failed, setFailed] = useState('');
  const focus = useMemo(() => nightsFocusCrop(crop, gov), [crop, gov]);
  const key = [manifest.grid.packed_sha256, gov, focus.x, focus.y, focus.w, focus.h].join(':');
  const monthKey = key + ':' + years.find(({ entry }) => entry)?.entry?.month.month;
  const visible = images?.key === monthKey && images.grids === grids ? images.urls : undefined;

  useEffect(() => {
    if (!grids || !sheet.current || !offsets) return;
    const mask = offsets;
    let cache = thumbnails.get(grids);
    if (!cache) {
      cache = new Map();
      thumbnails.set(grids, cache);
    }
    const cached = cache;
    const style = getComputedStyle(sheet.current);
    const canvas = document.createElement('canvas');
    const shape = gov ? GOVERNORATE_SHAPES.get(gov)?.d : undefined;
    let raster: ReturnType<typeof createRaster> | undefined;
    let outline: Path2D | undefined;
    let task: number;
    let index = 0;
    const urls: Record<string, string> = {};

    function next() {
      const row = years[index++];
      const entry = row?.entry;
      if (entry && grids) {
        const { ym } = entry.month;
        const id = key + ':' + ym;
        try {
          let url = cached.get(id);
          if (!url) {
            if (shape) outline ??= new Path2D(shape);
            raster ??= createRaster(canvas, manifest, mask, { crop: focus, style });
            const codes = codesForMonth(grids, manifest, entry.gridIndex);
            paintThumbnail(raster, gov ? maskNightCodes(codes, mask) : codes, style, outline);
            url = canvas.toDataURL();
            if (cached.size >= CACHE_LIMIT) {
              const oldest = cached.keys().next().value;
              if (oldest !== undefined) cached.delete(oldest);
            }
            cached.set(id, url);
          }
          urls[ym] = url;
          setImages({ grids, key: monthKey, urls: { ...urls } });
        } catch {
          setFailed(monthKey);
        }
      }
      if (index < years.length) task = window.requestAnimationFrame(next);
      else canvas.width = canvas.height = 0;
    }
    task = window.requestAnimationFrame(next);
    return () => {
      window.cancelAnimationFrame(task);
      canvas.width = canvas.height = 0;
    };
  }, [focus, gov, grids, key, manifest, monthKey, offsets, years]);

  return (
    <div ref={sheet} className="sz-nights-stage space-y-3 rounded-xl bg-nights-bg p-3 text-nights-ink">
      <div className="flex flex-wrap items-center gap-x-4">
        <NightsRadianceLegend manifest={manifest} />
        <a href="#nights-stage" className="inline-flex min-h-11 items-center text-sm text-nights-accent underline underline-offset-4">{nightsCopy.yearsBack}</a>
      </div>
      {gov && <p className="text-sm text-nights-muted">{nightsCopy.yearsApprox}</p>}
      {failed === monthKey && <p role="status" className="text-sm text-nights-muted">{nightsCopy.yearsFailed}</p>}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {years.map(({ year, entry }) => {
          const ym = entry?.month.ym;
          const isBase = base === ym && Boolean(base);
          const isCurrent = current === ym;
          const mean = entry && readings?.[entry.gridIndex]?.mean;
          const image = ym && visible?.[ym];
          const labelParts = [
            recurring ? nightsCopy.yearsOpen : '',
            monthName(entry?.month ?? { year, month: 1 }),
            isBase ? nightsCopy.yearsBase : isCurrent ? nightsCopy.yearsCurrent : '',
            mean == null ? '' : `${nightsCopy.yearsMean} ${formatNumber(mean, 4)} ${manifest.source.units_ar}`,
          ].filter(Boolean);
          return (
            <li key={year} className="min-w-0">
              {entry ? (
                <button type="button" className={nightsControl + ' block h-full w-full content-start space-y-1 p-2 text-start aria-[current=date]:border-nights-accent'}
                  aria-current={isCurrent ? 'date' : undefined}
                  aria-label={labelParts.join('، ')}
                  onClick={() => onSelect(entry, true)}>
                  <span className="block overflow-hidden rounded-sm bg-nights-bg" style={{ aspectRatio: focus.w / focus.h }}>
                    {image && <img src={image} alt="" className="block size-full" />}
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-x-2">
                    <bdi dir="ltr" className="font-semibold tabular-nums">{year}</bdi>
                    {mean != null && <bdi dir="ltr" className="text-xs tabular-nums text-nights-muted">{formatNumber(mean, 4)} {manifest.source.units}</bdi>}
                  </span>
                  {recurring && <span className="block text-xs text-nights-accent">{nightsCopy.yearsOpen}</span>}
                  {(isBase || isCurrent) && (
                    <span className="flex items-center gap-1.5 text-xs">
                      <span aria-hidden="true" className={isBase ? 'size-2 rotate-45 border border-nights-ink' : 'size-2 rounded-full bg-nights-accent'} />
                      {isBase ? nightsCopy.yearsBase : nightsCopy.yearsCurrent}
                    </span>
                  )}
                </button>
              ) : (
                <p className="rounded-lg border border-nights-border bg-nights-raised p-2 text-sm text-nights-muted">
                  <bdi dir="ltr">{year}</bdi> · {nightsCopy.yearsUnavailable}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function NightsYears({ className, entries, month, recurrenceGroup, onRecurrence, ...sheet }: Omit<Parameters<typeof NightsYearSheet>[0], 'years' | 'recurring'> & {
  className: string;
  entries: NightsTimelineEntry[];
  month: number;
  recurrenceGroup?: NightsMonthGroup;
  onRecurrence?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const years = useMemo(() => open ? recurrenceGroup ?? sameMonthAcrossYears(entries, month) : [], [entries, month, open, recurrenceGroup]);
  return (
    <div className="border-b border-border">
      {onRecurrence && <Button id="nights-start-recurrence" type="button" variant="outline" className="mt-3" onClick={onRecurrence}>{nightsCopy.recurrenceTitle}</Button>}
      <details className="group" onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className={className}>
          {fillNightsCopy(nightsCopy.yearsToggle, { month: SYRIAN_MONTHS_AR[month - 1] })}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        {open && <NightsYearSheet {...sheet} recurring={Boolean(recurrenceGroup)} years={years} />}
      </details>
    </div>
  );
}
