import { memo } from 'react';
import { Link } from '@inertiajs/react';
import { AlertTriangle, Download, ExternalLink, Flame, Info, Sprout } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { buildVegetationCsv } from '@/Domain/atlas/vegetation/csv';
import { NDVI_MANIFEST } from '@/Domain/atlas/vegetation/ndvi';
import {
  UNITS,
  VEGETATION,
  VEGETATION_CONDITION_META,
  croplandAreaKm2,
  forestAreaKm2,
  vegetationSharePct,
} from '@/Domain/atlas/vegetation/data';
import { formatNumber } from '@/Lib/number';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';

const NATIONAL_FOREST_KM2 = forestAreaKm2(VEGETATION.landCover.national.classes);
const NATIONAL_ORCHARDS_KM2 = VEGETATION.landCover.national.classes['6'] ?? 0;
const NATIONAL_CROPLAND_KM2 = croplandAreaKm2(VEGETATION.landCover.national.classes);
const NATIONAL_VEG_SHARE_PCT = vegetationSharePct(VEGETATION.landCover.national);

/** Syria's vegetation cover in four headline figures (Atlas style). */
export const VegetationNationalFigures = memo(function VegetationNationalFigures() {
  const stats = [
    {
      label: `إجمالي الغابات (${VEGETATION.landCover.year})`,
      value: formatNumber(NATIONAL_FOREST_KM2, 0),
      unit: 'كم²',
      note: 'غابات كثيفة ومفتوحة ومزروعة (FAO 2024)',
    },
    {
      label: 'البساتين والأشجار المثمرة',
      value: formatNumber(NATIONAL_ORCHARDS_KM2, 0),
      unit: 'كم²',
      note: 'بساتين الزيتون والفستق والحمضيات وغيرها',
    },
    {
      label: 'الأراضي الزراعية (بعلي ومروي)',
      value: formatNumber(NATIONAL_CROPLAND_KM2, 0),
      unit: 'كم²',
      note: `تشكّل مع الغابات والمراعي ${formatNumber(NATIONAL_VEG_SHARE_PCT, 1)}% من المساحة`,
    },
    {
      label: `خسارة الغطاء الشجري (${VEGETATION.historical.periodLabel})`,
      value: formatNumber(VEGETATION.historical.treeCoverLoss.totalKm2, 0),
      unit: 'كم²',
      note: `منها ${formatNumber(VEGETATION.historical.treeCoverLoss.fireKm2, 0)} كم² بسبب الحرائق (GFW)`,
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-x-6 border-y border-border lg:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="flex flex-col py-4">
          <dt className="text-sm font-medium text-foreground">{stat.label}</dt>
          <dd className="order-first text-foreground">
            <span dir="ltr" className="font-display text-3xl font-bold tabular-nums">
              {stat.value}
            </span>
            <span className="ms-1.5 text-sm text-muted-foreground">{stat.unit}</span>
          </dd>
          <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{stat.note}</dd>
        </div>
      ))}
    </dl>
  );
});

/** Historical change (2001–2025): tree cover loss and irrigated cropland shifts. */
export const VegetationHistorical = memo(function VegetationHistorical() {
  const { treeCoverLoss, croplandShifts, periodLabel } = VEGETATION.historical;
  const fireSharePct = treeCoverLoss.totalKm2 > 0
    ? Math.round((treeCoverLoss.fireKm2 / treeCoverLoss.totalKm2) * 100)
    : 0;
  const otherSharePct = Math.max(0, 100 - fireSharePct);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <article className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div>
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
            <Flame className="h-5 w-5 text-destructive" aria-hidden="true" />
            خسارة الغطاء الشجري ({periodLabel})
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            وفق بيانات مرصد الغابات العالمي (Global Forest Watch) وتقييم الموارد الحرجية (FAO FRA)
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">
              الحرائق (<span dir="ltr" className="tabular-nums">{fireSharePct}%</span>)
            </span>
            <span className="text-muted-foreground">
              الأسباب الأخرى (<span dir="ltr" className="tabular-nums">{otherSharePct}%</span>)
            </span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full bg-destructive" style={{ width: `${fireSharePct}%` }} />
            <div className="h-full bg-warning" style={{ width: `${otherSharePct}%` }} />
          </div>
        </div>

        <table className="w-full text-start text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-start font-medium">سبب الخسارة</th>
              <th scope="col" className="py-2 text-end font-medium">المساحة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            <tr>
              <td className="py-2 text-foreground">الحرائق</td>
              <td className="py-2 text-end font-semibold text-foreground">
                <span dir="ltr" className="tabular-nums">{formatNumber(treeCoverLoss.fireKm2, 0)}</span> كم²
              </td>
            </tr>
            <tr>
              <td className="py-2 text-foreground">الأسباب الأخرى</td>
              <td className="py-2 text-end font-semibold text-foreground">
                <span dir="ltr" className="tabular-nums">{formatNumber(treeCoverLoss.otherKm2, 0)}</span> كم²
              </td>
            </tr>
            <tr className="bg-muted/35 font-bold">
              <td className="py-2 text-foreground">الإجمالي التراكمي</td>
              <td className="py-2 text-end text-foreground">
                <span dir="ltr" className="tabular-nums">{formatNumber(treeCoverLoss.totalKm2, 0)}</span> كم²
              </td>
            </tr>
          </tbody>
        </table>

        <div className="space-y-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
          <p className="flex items-start gap-1.5 text-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{treeCoverLoss.caveatAr}</span>
          </p>
          <p>{treeCoverLoss.concentrationNoteAr}</p>
        </div>
      </article>

      <article className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div>
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
            <Sprout className="h-5 w-5 text-primary" aria-hidden="true" />
            تغيّر الأراضي الزراعية والري عبر الزمن
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            مؤشرات البنك الدولي (Syria Economic Monitor)، وGoogle Dynamic World، وNASA MODIS
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-border/60 bg-muted/30 p-3.5">
            <dt className="text-muted-foreground">تراجع الزراعة المروية النشطة</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-foreground">
              <span dir="ltr" className="tabular-nums">-{croplandShifts.irrigatedDropPct}%</span>
            </dd>
            <dd className="mt-0.5 text-muted-foreground">مقارنة بعام 2010</dd>
          </div>
          <div className="rounded-lg border border-border/60 bg-muted/30 p-3.5">
            <dt className="text-muted-foreground">حصة المروي من الأراضي الزراعية</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-foreground">
              <span dir="ltr" className="tabular-nums">{croplandShifts.irrigatedShareBeforePct}%</span>
              {' ← '}
              <span dir="ltr" className="tabular-nums">{croplandShifts.irrigatedShareAfterPct}%</span>
            </dd>
            <dd className="mt-0.5 text-muted-foreground">انخفاض مستمر منذ 2010</dd>
          </div>
        </dl>

        <div className="space-y-2 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>حصة المروي قبل 2010</span>
              <span dir="ltr" className="tabular-nums font-medium text-foreground">{croplandShifts.irrigatedShareBeforePct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-atlas-seq-4" style={{ width: `${croplandShifts.irrigatedShareBeforePct}%` }} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>حصة المروي حالياً</span>
              <span dir="ltr" className="tabular-nums font-medium text-foreground">{croplandShifts.irrigatedShareAfterPct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-warning" style={{ width: `${croplandShifts.irrigatedShareAfterPct}%` }} />
            </div>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">{croplandShifts.summaryAr}</p>
        <p className="rounded-lg border border-border/70 bg-muted/30 p-3 text-xs text-muted-foreground">
          تقدير تغيّر الإنتاجية مقارنة بالمعدلات التاريخية:{' '}
          <strong className="text-foreground">{croplandShifts.yieldDropRangeAr}</strong>
        </p>
      </article>
    </div>
  );
});

/** Full SSR data table of all 14 governorates with UTF-8 CSV download. */
export const VegetationTable = memo(function VegetationTable({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (unitId: string) => void;
}) {
  const rows = [...UNITS]
    .map((unit) => {
      const lc = VEGETATION.landCover.governorates[unit.governorate_id];
      const cond = VEGETATION.currentCondition.governorates[unit.governorate_id];
      const forest = lc ? forestAreaKm2(lc.classes) : 0;
      const orchards = lc?.classes['6'] ?? 0;
      const cropland = lc ? croplandAreaKm2(lc.classes) : 0;
      const vegPct = vegetationSharePct(lc);
      return { unit, lc, cond, forest, orchards, cropland, vegPct };
    })
    .sort((a, b) => b.forest - a.forest);

  const downloadCsv = () => {
    const csv = buildVegetationCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `syria-vegetation-${VEGETATION.landCover.year}-${VEGETATION.currentCondition.asOf}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          مساحات الغطاء الأرضي (FAO {VEGETATION.landCover.year}) وحالة المحاصيل (GIEWS {VEGETATION.currentCondition.dekadLabelAr}). «—» تعني لا بيانات.
        </p>
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={downloadCsv}>
          <Download className="h-4 w-4" aria-hidden="true" />
          تحميل CSV
        </Button>
      </div>

      <div
        role="region"
        aria-label="جدول بيانات الغطاء النباتي حسب المحافظة"
        tabIndex={0}
        className="overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <table className="w-full min-w-[46rem] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">المحافظة</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">الغابات (كم²)</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">البساتين (كم²)</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">المحاصيل (كم²)</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">الغطاء النباتي</th>
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">الحالة الراهنة</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">VHI</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">ASI</th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">NDVI</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map(({ unit, cond, forest, orchards, cropland, vegPct }) => {
              const meta = cond ? VEGETATION_CONDITION_META[cond.level] : null;
              const isSelected = selectedId === unit.id;
              return (
                <tr key={unit.id} className={cn(isSelected && 'bg-accent/60')}>
                  <th scope="row" className="px-3 py-2 text-start font-semibold text-foreground">
                    <button
                      type="button"
                      onClick={() => onSelect(unit.id)}
                      className="text-start underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {unit.name_ar}
                    </button>
                  </th>
                  <td className="px-3 py-2 text-end">
                    <span dir="ltr" className="tabular-nums">{formatNumber(forest, 0)}</span>
                  </td>
                  <td className="px-3 py-2 text-end">
                    <span dir="ltr" className="tabular-nums">{formatNumber(orchards, 0)}</span>
                  </td>
                  <td className="px-3 py-2 text-end">
                    <span dir="ltr" className="tabular-nums">{formatNumber(cropland, 0)}</span>
                  </td>
                  <td className="px-3 py-2 text-end">
                    <span dir="ltr" className="tabular-nums">{formatNumber(vegPct, 1)}%</span>
                  </td>
                  <td className="px-3 py-2 text-start text-xs">
                    {meta ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        <span aria-hidden="true" className={cn('inline-block size-2.5 rounded-full', meta.bgClass)} />
                        {meta.shortAr}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end">
                    {cond?.vhi !== null && cond?.vhi !== undefined ? (
                      <span dir="ltr" className="tabular-nums">{formatNumber(cond.vhi, 2)}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end">
                    {cond?.asi !== null && cond?.asi !== undefined ? (
                      <span dir="ltr" className="tabular-nums">{formatNumber(cond.asi, 1)}%</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end">
                    {cond?.ndvi !== null && cond?.ndvi !== undefined ? (
                      <span dir="ltr" className="tabular-nums">{formatNumber(cond.ndvi, 3)}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
});

/** Sources, methodology notes, and Ghars bridge links. */
export const VegetationSources = memo(function VegetationSources() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-xs leading-relaxed text-foreground">
        <p className="mb-1.5 flex items-center gap-1.5 font-bold">
          <Info className="h-4 w-4 text-warning" aria-hidden="true" />
          منهجية التصنيف والتنبيهات المهمة
        </p>
        <p className="text-muted-foreground">{VEGETATION.currentCondition.disclaimerAr}</p>
        <p className="mt-2 text-muted-foreground">
          قاعدة تصنيف الحالة (مؤشر VHI مُدرَّج في FAO ASIS بين الحدّين الأدنى والأقصى التاريخيّين من 0 إلى 1 وتُقدَّم حالات التراجع عند التداخل؛ بينما MVHI هو المتوسط الموسمي للعرض السياقي فقط): تراجع شديد (ASI ≥ 50% أو VHI &lt; 0.35)، تراجع ملحوظ (ASI ≥ 10% أو VHI &lt; 0.45)، تحسن كبير (VHI ≥ 0.65)، أفضل من المعتاد (VHI ≥ 0.55)، وضمن المعتاد فيما عدا ذلك.
        </p>
      </div>

      <div className="grid gap-4 rounded-xl border border-border bg-card p-5 text-xs md:grid-cols-3">
        <div>
          <h3 className="mb-2 text-sm font-bold text-foreground">
            الغطاء الأرضي ({VEGETATION.landCover.year} — {VEGETATION.landCover.license})
          </h3>
          <ul className="space-y-1.5">
            {VEGETATION.landCover.sources.map((src) => (
              <li key={src.url}>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline underline-offset-2 hover:no-underline"
                >
                  <span>{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> (يفتح في نافذة جديدة)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-foreground">الحالة الراهنة (FAO GIEWS / ASIS)</h3>
          <ul className="space-y-1.5">
            {VEGETATION.currentCondition.sources.map((src) => (
              <li key={src.url}>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline underline-offset-2 hover:no-underline"
                >
                  <span>{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> (يفتح في نافذة جديدة)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-foreground">السلاسل الزمنية والتاريخية</h3>
          <ul className="space-y-1.5">
            {VEGETATION.historical.sources.map((src) => (
              <li key={src.url}>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline underline-offset-2 hover:no-underline"
                >
                  <span>{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> (يفتح في نافذة جديدة)</span>
                </a>
              </li>
            ))}
            <li>
              <a
                href={NDVI_MANIFEST.source.catalogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary underline underline-offset-2 hover:no-underline"
              >
                <span>
                  NASA {NDVI_MANIFEST.source.product} ({NDVI_MANIFEST.source.resolutionMeters}m NDVI — DOI {NDVI_MANIFEST.source.doi})
                </span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="sr-only"> (يفتح في نافذة جديدة)</span>
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 px-4 py-3 text-xs text-muted-foreground">
        <span>آخر مراجعة للبيانات: {formatGregorianSyrianShort(VEGETATION.meta.lastReviewed)}</span>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/ghars" prefetch className="font-medium text-primary hover:underline">
            دليل غرس لنباتات سوريا
          </Link>
          <Link href="/ghars/advisor" prefetch className="font-medium text-primary hover:underline">
            محرك الزراعة المنزلية
          </Link>
          <Link href="/ghars/campaigns" prefetch className="font-medium text-primary hover:underline">
            الحملات الوطنية للتشجير
          </Link>
        </div>
      </div>
    </div>
  );
});
