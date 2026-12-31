import { memo } from 'react';
import { Link } from '@inertiajs/react';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { cn } from '@/Lib/utils';
import { figureText, unitOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import type { AtlasSummary, AtlasUnit } from '@/Domain/atlas/units';

/** The table's columns: every stored measure the map can show. */
const COLUMNS = [
  'population_total',
  'density',
  'population_modelled',
  'density_modelled',
  'idps',
  'idp_returnees',
  'abroad_arrivals',
  'idp_share',
  'rainfall_season_mm',
  'rainfall_pct_normal',
  'temperature_12m_c',
  'temperature_anomaly_c',
  'precipitation_12m_mm',
  'precipitation_12m_pct_normal',
  'admin_units',
  'subdistricts',
  'area_km2',
];

/** The three figures a phone row carries. */
const MOBILE_COLUMNS = ['population_total', 'idps', 'rainfall_pct_normal'];

/**
 * The table scrolls both ways inside a box no taller than the window, below the
 * sticky site header: its headings stay pinned and its sideways scrollbar stays in view.
 * On paper the cap is lifted so every row prints.
 */
const SCROLL_BOX = 'max-h-[calc(100dvh-6rem)] print:max-h-none';

/**
 * Every figure of every unit, server-rendered: the governorates in the official
 * order, each followed by its districts. It is the page's readable,
 * crawlable form of the map, and links each governorate to its own page.
 */
export const DataTable = memo(function DataTable({ summary }: { summary: AtlasSummary }) {
  const byKey = new Map(summary.indicators.map((indicator) => [indicator.key, indicator]));
  const columns = COLUMNS.map((key) => byKey.get(key)).filter((indicator): indicator is AtlasIndicator => indicator !== undefined);
  const values = summary.values as Record<string, Record<string, number>>;

  // Damascus has no districts: its one district unit repeats the governorate, so the table leaves it out.
  const governorates = summary.units.filter((unit) => unit.level === 'governorate');
  const rows = governorates.flatMap((governorate) => [
    governorate,
    ...summary.units.filter((unit) => unit.level === 'district' && unit.governorate_id === governorate.governorate_id && unit.id !== 'dist:damascus'),
  ]);

  const cell = (unit: AtlasUnit, indicator: AtlasIndicator) => {
    const value = values[indicator.key]?.[unit.id];
    return value === undefined ? '—' : figureText(value, indicator);
  };

  const name = (unit: AtlasUnit) =>
    unit.level === 'governorate' ? (
      <Link href={`/governorates/${unit.governorate_id}`} className="font-bold text-foreground underline-offset-4 hover:text-primary hover:underline">
        {unit.name_ar}
      </Link>
    ) : (
      <span className="ps-3 text-foreground">{unit.name_ar}</span>
    );

  return (
    <ResponsiveTable
      items={rows}
      getKey={(unit) => unit.id}
      mobileLabel="أرقام المحافظات والمناطق"
      regionLabel="جدول بيانات المحافظات والمناطق"
      scrollClassName={SCROLL_BOX}
      desktopHeader={
        <TableRow>
          <TableHead scope="col" className="sticky start-0 top-0 z-20 bg-muted">الوحدة</TableHead>
          {columns.map((indicator) => (
            <TableHead key={indicator.key} scope="col" className="sticky top-0 z-10 h-auto whitespace-nowrap bg-muted py-2 text-end text-xs">
              {indicator.label_ar}
              {unitOf(indicator) && <span className="block font-normal">{unitOf(indicator)}</span>}
            </TableHead>
          ))}
        </TableRow>
      }
      renderDesktopRow={(unit) => (
        <TableRow key={unit.id} className={cn(unit.level === 'governorate' && 'bg-muted/40')}>
          <TableHead scope="row" className={cn('sticky start-0 h-auto whitespace-nowrap py-2 font-normal', unit.level === 'governorate' ? 'bg-muted' : 'bg-card')}>
            {name(unit)}
          </TableHead>
          {columns.map((indicator) => (
            <TableCell key={indicator.key} className="whitespace-nowrap px-3 py-2 text-end">
              <span dir="ltr" className="tabular-nums">{cell(unit, indicator)}</span>
            </TableCell>
          ))}
        </TableRow>
      )}
      renderMobileItem={(unit) => (
        <>
          <div className={cn(unit.level === 'district' && 'ps-3')}>{name(unit)}</div>
          <div className={cn('flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground', unit.level === 'district' && 'ps-3')}>
            {MOBILE_COLUMNS.map((key) => byKey.get(key))
              .filter((indicator): indicator is AtlasIndicator => indicator !== undefined)
              .map((indicator) => (
                <span key={indicator.key}>
                  {indicator.label_ar}: <span dir="ltr" className="font-semibold tabular-nums text-foreground">{cell(unit, indicator)}</span>
                </span>
              ))}
          </div>
        </>
      )}
    />
  );
});
