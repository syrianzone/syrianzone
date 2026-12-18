import { Fragment, type ChangeEvent } from 'react';
import { formatNumber } from '@/Lib/number';
import { LIT_THRESHOLD, monthName, type NightsTimelineEntry } from '../_lib/nights';
import { formatNightsDelta, type compareNights, type NightClass, type NightIsolation } from '../_lib/nightsComparison';
import type { RecurrenceClass } from '../_lib/nightsRecurrence';
import { shareDelta, type NightsReading } from '../_lib/nightsPlaces';
import { nightsControl } from './NightsTimeline';

export function NightsDateSelect({ id, label, entries, value, disabledMonth, onSelect }: {
  id: string;
  label: string;
  entries: NightsTimelineEntry[];
  value: string;
  disabledMonth?: string;
  onSelect: (date: NightsTimelineEntry) => void;
}) {
  const years = [...new Set(entries.map(({ month }) => month.year))];

  function select(event: ChangeEvent<HTMLSelectElement>) {
    const entry = entries.find(({ month }) => month.ym === event.target.value);
    if (entry && entry.month.ym !== disabledMonth) onSelect(entry);
  }

  return (
    <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-sm text-nights-muted">
      {label}
      <select id={id} value={value} onChange={select} className={nightsControl + ' max-w-full tabular-nums'}>
        {years.map((year) => (
          <optgroup key={year} label={String(year)}>
            {entries.filter(({ month }) => month.year === year).map(({ month }) => (
              <option key={month.ym} value={month.ym} disabled={month.ym === disabledMonth}>{monthName(month)}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function NightsSplitControls({ split, onSplit, onDragging }: {
  split: number;
  onSplit: (split: number) => void;
  onDragging: (dragging: boolean) => void;
}) {
  const presets = [[100, 'المرجعي فقط'], [50, 'بالتساوي'], [0, 'المختار فقط']] as const;

  return (
    <div className="mt-2">
      <label htmlFor="nights-split" className="text-sm text-nights-muted">موضع الفاصل بين الشهرين</label>
      <input id="nights-split" type="range" dir="rtl" min={0} max={100} step={1} value={split}
        aria-valuetext={`الشهر المرجعي ${split}%، الشهر المختار ${100 - split}%`}
        className="sz-nights-range block touch-pan-y"
        onChange={(event) => onSplit(Number(event.target.value))}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          onDragging(true);
        }}
        onPointerUp={() => onDragging(false)} onPointerCancel={() => onDragging(false)} onLostPointerCapture={() => onDragging(false)} />
      <div className="flex flex-wrap gap-2">
        {presets.map(([value, label]) => (
          <button type="button" className={nightsControl} key={value} onClick={() => onSplit(value)}>{label}</button>
        ))}
      </div>
    </div>
  );
}

export const NIGHT_CLASS_LABELS: Record<NightClass, string> = {
  aOnly: 'انخفض دون العتبة',
  bOnly: 'تجاوز عتبة الإضاءة',
  both: 'بلغ العتبة في الشهرين',
  neither: 'دون العتبة في الشهرين',
  uncertain: 'قريب من العتبة',
  missing: 'بيانات ناقصة',
};
export const NIGHT_LEGEND_ORDER: NightClass[] = ['aOnly', 'bOnly', 'both', 'neither', 'uncertain', 'missing'];

export function NightsClassSwatch({ category }: { category: NightClass | RecurrenceClass }) {
  return (
    <span aria-hidden="true" data-category={category}
          className={`sz-nights-swatch size-3 shrink-0 rounded-sm ${category === 'missing' ? 'sz-nights-hatch' : ''}`}
          style={category === 'missing' || category === 'uncertain' ? undefined : { backgroundColor: `hsl(var(--nights-${category.toLowerCase()}))` }} />
  );
}

export function NightsChangeLegend({ result, units, isolation, onIsolate, place }: {
  result?: ReturnType<typeof compareNights>;
  units: string;
  isolation?: NightIsolation;
  place?: string;
  onIsolate: (isolation?: NightIsolation) => void;
}) {
  function entry(category: NightClass) {
    return (
      <>
        <NightsClassSwatch category={category} />
        <span>{NIGHT_CLASS_LABELS[category]}</span>
        <bdi dir="ltr" className="font-semibold tabular-nums">{formatNumber(result?.counts[category], 0)}</bdi>
      </>
    );
  }

  return (
    <div className="mt-2 space-y-2 text-sm">
      <p>عتبة الإضاءة <bdi dir="ltr" className="tabular-nums">≥ {LIT_THRESHOLD} {units}</bdi></p>
      {!result && <p>لا تتوفر أعداد الخلايا من دون شبكة صالحة للمقارنة.</p>}
      {result && (
        <>
          {place && result.common > 0 && (
            <>
              <p>{result.counts.bOnly || result.counts.aOnly
                ? `في محافظة ${place}، ارتفعت الإضاءة فوق العتبة في ${formatNumber(result.counts.bOnly, 0)} خلية وانخفضت دونها في ${formatNumber(result.counts.aOnly, 0)} خلية.`
                : `في محافظة ${place}، لم تعبر أيّ خلية عتبة الإضاءة بين الشهرين.`}</p>
              {!result.exact && <p>خلايا تعذّر تصنيفها لقربها من العتبة: {formatNumber(result.counts.uncertain, 0)}</p>}
            </>
          )}
          <p>خلايا لها بيانات في الشهرين: {formatNumber(result.common, 0)} من {formatNumber(result.total, 0)}</p>
          {result.common === 0 ? <p>تعذّرت المقارنة لعدم وجود خلايا لها بيانات في الشهرين.</p> : (
            <>
              <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {NIGHT_LEGEND_ORDER.filter((category) => !result.exact || category !== 'uncertain').map((category) => (
                  <li key={category} className="flex min-h-8 items-center gap-2">
                    {category === 'aOnly' || category === 'bOnly' ? (
                      <button type="button" className={nightsControl + ' flex items-center gap-2 aria-pressed:border-nights-accent'}
                        aria-pressed={isolation === category} onClick={() => onIsolate(isolation === category ? undefined : category)}>
                        {entry(category)}
                      </button>
                    ) : entry(category)}
                  </li>
                ))}
              </ul>
              <p className="text-xs leading-relaxed text-nights-muted">{result.exact ? 'حُدّد بلوغ العتبة من متوسط كل خلية قبل ترميزها.' : 'مقارنة تقريبية من الشبكة المخزّنة. قد يتعذّر تصنيف الخلايا القريبة من العتبة.'}</p>
              <p className="text-xs leading-relaxed text-nights-muted">تصف الأعداد تغيّر التصنيف بين الشهرين وفق العتبة.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function formatLitShare(lit: NightsReading['lit'], digits = 2) {
  if (!lit) return '';
  const low = formatNumber(lit[0] * 100, digits);
  const high = formatNumber(lit[1] * 100, digits);
  return low === high ? `${low}%` : `${low}% – ${high}%`;
}

export function formatCoverage(reading: NightsReading | undefined, regional: boolean, digits = 0) {
  if (!reading) return '';
  return regional
    ? `${formatNumber(reading.valid, 0)} / ${formatNumber(reading.total, 0)}`
    : `${formatNumber(reading.coverage * 100, digits)}%`;
}

export function NightsPairReadings({ a, b, units, differentFootprints, regional }: {
  a?: NightsReading;
  b?: NightsReading;
  units: string;
  differentFootprints: boolean;
  regional: boolean;
}) {
  const numeric = (a: number | null | undefined, b: number | null | undefined, digits: number, unit: string) => ({
    a: a == null ? '' : `${formatNumber(a, digits)} ${unit}`,
    b: b == null ? '' : `${formatNumber(b, digits)} ${unit}`,
    delta: a == null || b == null ? '' : formatNightsDelta(b - a, digits),
  });
  const shares = a?.lit && b?.lit ? shareDelta(a.lit, b.lit) : undefined;
  const litDelta = shares?.map((value) => formatNightsDelta(value, 2));
  const coverageA = a && a.coverage * 100;
  const coverageB = b && b.coverage * 100;
  const readings = [
    { label: 'متوسط الإشعاع', ...numeric(a?.mean, b?.mean, 4, units), deltaUnit: units },
    { label: 'نسبة الخلايا المضيئة', a: formatLitShare(a?.lit ?? null), b: formatLitShare(b?.lit ?? null),
      delta: litDelta ? (litDelta[0] === litDelta[1] ? litDelta[0] : `${litDelta[0]} … ${litDelta[1]}`) : '', deltaUnit: 'نقطة مئوية' },
    { label: 'أعلى قيمة', ...numeric(a?.max, b?.max, 3, units), deltaUnit: units },
    { label: regional ? 'الخلايا ذات البيانات / الإجمالي' : 'التغطية',
      a: formatCoverage(a, regional, 2), b: formatCoverage(b, regional, 2),
      delta: regional ? '' : numeric(coverageA, coverageB, 2, '%').delta, deltaUnit: 'نقطة مئوية' },
  ];

  return (
    <dl className="space-y-2 text-sm">
      {regional && (a || b) && <div>
        <dt className="sr-only">طريقة الحساب</dt>
        <dd className="text-xs text-nights-muted">
          {a && `المرجعي · ${a.method ? 'قبل الترميز' : 'تقريبي'}`}
          {a && b && ' | '}
          {b && `المختار · ${b.method ? 'قبل الترميز' : 'تقريبي'}`}
        </dd>
      </div>}
      {readings.map((row) => (
        <Fragment key={row.label}>
          <dt className="font-semibold">{row.label}</dt>
          <dd className="space-y-0.5 border-s border-nights-border ps-2 text-nights-muted">
            <div>المرجعي <bdi dir="ltr" className="tabular-nums">{row.a}</bdi></div>
            <div>المختار <bdi dir="ltr" className="tabular-nums">{row.b}</bdi></div>
            {row.delta && (
              <div>الفرق <span className="text-xs">(المختار − المرجعي)</span>{' '}
                <bdi dir="ltr" className="tabular-nums">{row.delta}</bdi> {row.deltaUnit}
              </div>
            )}
          </dd>
        </Fragment>
      ))}
      {differentFootprints && (
        <div>
          <dt className="sr-only">اختلاف التغطية</dt>
          <dd className="text-xs text-nights-muted">قد تختلف الخلايا ذات البيانات بين الشهرين. تغطي أرقام كل شهر الخلايا التي تتوفر فيها بياناته.</dd>
        </div>
      )}
    </dl>
  );
}
