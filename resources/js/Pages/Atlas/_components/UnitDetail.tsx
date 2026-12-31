import { Fragment, type Ref } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, Check, Link2, Plus } from 'lucide-react';
import { Node } from '@/Components/brand/Node';
import { Button } from '@/Components/ui/button';
import { figureOf, figureText, unitOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import { sourceAnchor } from '@/Domain/atlas/datasets';
import { STATUS_NOTES, adminCountsLine, unitTrail, type AtlasSummary, type AtlasUnit } from '@/Domain/atlas/units';
import { topTowns, townHref } from '@/Domain/atlas/topTowns';
import { peopleText } from '@/Domain/atlas/towns';
import { HISTORY_MEASURES, HistoryChart } from './HistoryChart';
import { LiveStrip } from './LiveStrip';

/** The rows of «كل الأرقام», in the card's order. */
const FIGURES: readonly { key: string; parts?: readonly string[] }[] = [
  { key: 'population_total' },
  { key: 'population_modelled' },
  { key: 'idps' },
  { key: 'idp_returnees' },
  { key: 'abroad_arrivals', parts: ['abroad_arrivals_origin', 'abroad_arrivals_elsewhere'] },
  { key: 'density' },
  { key: 'rainfall_season_mm', parts: ['rainfall_season_normal_mm', 'rainfall_pct_normal'] },
  { key: 'temperature_12m_c', parts: ['temperature_anomaly_c'] },
  { key: 'precipitation_12m_mm', parts: ['precipitation_12m_pct_normal'] },
  { key: 'area_km2' },
];

/** The words that join a part to its row: «منها … إلى مناطقهم الأصلية». */
const PART_LABELS: Record<string, string> = {
  abroad_arrivals_origin: 'إلى مناطقهم الأصلية',
  abroad_arrivals_elsewhere: 'إلى مناطق أخرى',
  rainfall_season_normal_mm: 'المعدل',
  rainfall_pct_normal: 'من المعدل',
  temperature_anomaly_c: 'عن معدل 1991–2020',
  precipitation_12m_pct_normal: 'من معدل 1991–2020',
};

/**
 * One unit's card (doc 06 § The detail card): its name and trail, the active
 * measure large with its rank, every figure with its citation, the live
 * weather, the notes the official records carry, and a link to this view.
 */
export function UnitDetail({
  unit,
  summary,
  byId,
  indicator,
  active,
  rank,
  estimate,
  citations,
  headingRef,
  onClose,
  onCopyLink,
  compare,
}: {
  unit: AtlasUnit;
  summary: AtlasSummary;
  byId: ReadonlyMap<string, AtlasUnit>;
  indicator: AtlasIndicator;
  /** The active measure's value for this unit; undefined without one. */
  active: number | undefined;
  rank: { rank: number; of: number } | null;
  estimate: boolean;
  citations: ReadonlyMap<string, number>;
  headingRef?: Ref<HTMLHeadingElement>;
  onClose: () => void;
  onCopyLink: () => void;
  /** The unit's place in the compare tray: whether it is in, whether the tray is full, and the toggle. */
  compare: { added: boolean; full: boolean; onToggle: () => void };
}) {
  const indicators = new Map(summary.indicators.map((candidate) => [candidate.key, candidate]));
  const valueOf = (key: string): number | undefined => (summary.values as Record<string, Record<string, number>>)[key]?.[unit.id];
  const estimatedFrom = (key: string): string | undefined => (summary.estimated as Record<string, Record<string, string>>)[key]?.[unit.id];

  const trail = unitTrail(unit, byId);
  const admin = adminCountsLine(unit);
  const subdistricts = valueOf('subdistricts');
  const adminCitation = citations.get('admin-divisions');
  const notes = [
    ...(unit.status && STATUS_NOTES[unit.status] ? [STATUS_NOTES[unit.status]] : []),
    ...(unit.admin.notes_ar ?? []),
    ...displacedNote(unit, byId),
  ];
  const activeFigure = active === undefined ? null : figureOf(active, indicator);
  const activeUnit = unitOf(indicator);
  const estimatedActive = estimatedFrom(indicator.key);
  // The rounds chart follows the active measure when the rounds report it, else the population.
  const historyIndicator = (HISTORY_MEASURES as readonly string[]).includes(indicator.key) ? indicator : indicators.get('population_total');
  // The towns behind the active measure come before the other figures.
  const returnsFirst = indicator.key === 'idp_returnees' || indicator.key === 'abroad_arrivals';
  const hasDtm = valueOf('population_total') !== undefined;

  return (
    <div className="px-3 pb-4 pt-2 text-sm sm:px-4 lg:h-full lg:overflow-y-auto">
      <Button variant="ghost" size="sm" className="-ms-2 mb-1 h-11 sm:h-9" onClick={onClose}>
        <ArrowRight aria-hidden="true" />
        العودة إلى القائمة
      </Button>
      <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24 font-display text-xl font-bold leading-snug text-foreground">
        {unit.name_ar}
      </h2>
      {trail.length > 0 && (
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {trail.map((part, index) => (
            <Fragment key={part}>
              {index > 0 && <Node size="xs" />}
              <span>{part}</span>
            </Fragment>
          ))}
        </p>
      )}

      <div className="mt-3 border-b border-border pb-3">
        <p className="text-xs text-muted-foreground">{indicator.label_ar}</p>
        {activeFigure ? (
          <p className="mt-0.5 text-foreground">
            <span dir="ltr" className="font-display text-2xl font-bold tabular-nums">{activeFigure.digits}</span>
            {activeUnit && <span className="ms-1.5 text-sm text-muted-foreground">{activeUnit}</span>}
          </p>
        ) : (
          <p className="mt-0.5 text-sm text-muted-foreground">لا بيانات لهذه الوحدة من هذا المصدر.</p>
        )}
        {rank && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            المرتبة <span dir="ltr" className="tabular-nums">{rank.rank}</span> من <span dir="ltr" className="tabular-nums">{rank.of}</span>
          </p>
        )}
        {(estimate || estimatedActive) && activeFigure && (
          <p className="mt-1 text-xs text-muted-foreground">
            {estimatedActive ? 'تقدير: قيمة المنطقة التي كانت تضمها قبل تقسيم 2025.' : 'تقدير.'}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border py-3">
        <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={compare.onToggle} disabled={!compare.added && compare.full} aria-pressed={compare.added}>
          {compare.added ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {compare.added ? 'في المقارنة' : compare.full ? 'المقارنة ممتلئة (3)' : 'أضف إلى المقارنة'}
        </Button>
        <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={onCopyLink}>
          <Link2 className="h-4 w-4" aria-hidden="true" />
          نسخ الرابط
        </Button>
        {compare.added && (
          <Button variant="link" size="sm" className="h-11 sm:h-9" asChild>
            <a href="#compare">عرض المقارنة</a>
          </Button>
        )}
        {unit.level === 'governorate' && (
          <Button variant="ghost" size="sm" className="h-11 sm:h-9" asChild>
            <Link href={`/governorates/${unit.governorate_id}`}>صفحة المحافظة</Link>
          </Button>
        )}
      </div>

      {returnsFirst && <ReturnedTowns unitId={unit.id} />}

      <dl className="divide-y divide-border/60 border-b border-border">
        {FIGURES.map(({ key, parts }) => {
          const definition = indicators.get(key);
          const value = valueOf(key);
          if (!definition || value === undefined) return null;
          const citation = citations.get(definition.source);
          const partTexts = (parts ?? []).flatMap((part) => {
            const partValue = valueOf(part);
            const partDefinition = indicators.get(part);
            if (partValue === undefined || !partDefinition) return [];
            const text = figureText(partValue, partDefinition);
            const unitText = unitOf(partDefinition);
            return [`${text}${unitText ? ` ${unitText}` : ''} ${PART_LABELS[part] ?? ''}`.trim()];
          });

          return (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5">
              <dt className="text-xs text-muted-foreground">{definition.label_ar}</dt>
              <dd className="text-end font-semibold text-foreground">
                <span dir="ltr" className="tabular-nums">{figureText(value, definition)}</span>
                {unitOf(definition) && <span className="ms-1 text-xs font-normal text-muted-foreground">{unitOf(definition)}</span>}
                {citation !== undefined && <Citation source={definition.source} n={citation} />}
              </dd>
              {(partTexts.length > 0 || estimatedFrom(key)) && (
                <dd className="col-span-2 mt-0.5 text-[11px] text-muted-foreground">
                  {partTexts.join(' · ')}
                  {estimatedFrom(key) && `${partTexts.length > 0 ? ' · ' : ''}تقدير من المنطقة الأم قبل تقسيم 2025`}
                </dd>
              )}
            </div>
          );
        })}
        {(admin || subdistricts !== undefined) && (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 py-1.5">
            <dt className="text-xs text-muted-foreground">الوحدات الإدارية</dt>
            <dd className="text-end text-xs font-semibold text-foreground">
              {[admin, subdistricts !== undefined ? `${subdistricts} ${subdistricts > 2 && subdistricts < 11 ? 'نواحٍ' : 'ناحية'}` : null]
                .filter(Boolean)
                .join(' · ')}
              {adminCitation !== undefined && <Citation source="admin-divisions" n={adminCitation} />}
            </dd>
          </div>
        )}
      </dl>

      {hasDtm && historyIndicator && (
        <div className="border-b border-border py-3">
          <HistoryChart unitId={unit.id} indicator={historyIndicator} />
        </div>
      )}

      {!returnsFirst && <ReturnedTowns unitId={unit.id} />}

      <div className="border-b border-border py-3">
        <LiveStrip unitId={unit.id} />
      </div>

      {notes.length > 0 && (
        <ul className="space-y-1 border-b border-border py-3 text-xs text-muted-foreground">
          {notes.map((note) => (
            <li key={note} className="flex gap-1.5">
              <Node size="xs" className="mt-1.5" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      )}

    </div>
  );
}

/** The towns most people came back to, each opening `/atlas/my-town`. */
function ReturnedTowns({ unitId }: { unitId: string }) {
  const towns = topTowns(unitId);
  if (towns.length === 0) return null;
  return (
    <section className="border-b border-border py-3 text-xs">
      <h3 className="font-semibold text-foreground">البلدات الأكثر عودة، من النزوح والخارج</h3>
      <ul className="mt-1">
        {towns.map((town) => (
          <li key={town.code}>
            <Link href={townHref(town.code)} className="flex min-h-9 items-center justify-between gap-3 text-primary hover:underline max-sm:min-h-11">
              <bdi>{town.name}</bdi>
              <span dir="ltr" className="font-semibold tabular-nums text-foreground">{peopleText(town.returned)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A figure's source number, linking to its entry in the sources section. */
function Citation({ source, n }: { source: string; n: number }) {
  return (
    <sup className="ms-1">
      <a href={`#${sourceAnchor(source)}`} aria-label={`المصدر ${n}`} className="font-normal text-primary hover:underline">
        {n}
      </a>
    </sup>
  );
}

/** Quneitra's Golan units, displaced and seated in other governorates (doc 03). */
function displacedNote(unit: AtlasUnit, byId: ReadonlyMap<string, AtlasUnit>): string[] {
  const displaced = unit.admin.displaced_units ?? [];
  if (displaced.length === 0) return [];
  const hosts = [...new Set(displaced.map((entry) => byId.get(`gov:${entry.host_district.split('/')[0]}`)?.name_ar).filter(Boolean))];
  return [`تضم السجلات الرسمية ${displaced.length} وحدة إدارية من الجولان مهجّرة، مقرّاتها اليوم في ${hosts.join(' و')}.`];
}
