import { FilterChip } from '@/Components/ui/filter-chip';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import type { AtlasIndicator, MeasureGroup } from '@/Domain/atlas/indicators';
import { LEVEL_LABELS, LEVELS, type AtlasLevel } from '@/Domain/atlas/units';

type Group = { id: MeasureGroup; label: string; indicators: AtlasIndicator[] };

/**
 * What the map is coloured by: a tab per group («السكان»، «النزوح والعودة»…)
 * and, under the open tab, its measures as chips with exactly one pressed.
 */
export function MeasurePicker({
  groups,
  measure,
  onChange,
}: {
  groups: Group[];
  measure: string;
  onChange: (measure: string) => void;
}) {
  const active = groups.find((group) => group.indicators.some((indicator) => indicator.key === measure)) ?? groups[0];
  const tabs = useTabList({
    ids: groups.map((group) => group.id),
    active: active.id,
    onChange: (id) => {
      const group = groups.find((candidate) => candidate.id === id);
      if (group) onChange(group.indicators[0].key);
    },
  });

  return (
    <div>
      <div {...tabs.tabListProps} aria-label="مجموعة المؤشرات" className="flex gap-1 overflow-x-auto border-b border-border">
        {groups.map((group) => (
          <button
            key={group.id}
            type="button"
            {...tabs.tabProps(group.id)}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-2.5 py-2 text-sm font-medium transition-colors',
              group.id === active.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {group.label}
          </button>
        ))}
      </div>

      <div {...tabs.panelProps(active.id)} className="pt-3 focus-visible:outline-none">
        <div role="group" aria-label="المؤشر" className="flex flex-wrap gap-1.5">
          {active.indicators.map((indicator) => (
            <FilterChip
              key={indicator.key}
              active={indicator.key === measure}
              onClick={() => onChange(indicator.key)}
              className="min-h-8 px-2.5 text-xs"
            >
              {indicator.label_ar}
            </FilterChip>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Governorates or districts. Offered only for a measure that exists at both
 * levels: a control that cannot be used is not shown (doc 06).
 */
export function LevelSwitch({
  tabs,
  level,
}: {
  tabs: ReturnType<typeof useTabList<AtlasLevel>>;
  level: AtlasLevel;
}) {
  return (
    <div {...tabs.tabListProps} aria-label="المستوى الإداري" className="inline-flex rounded-lg bg-muted p-1">
      {LEVELS.map((id) => (
        <button
          key={id}
          type="button"
          {...tabs.tabProps(id)}
          className={cn(
            'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
            level === id ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {LEVEL_LABELS[id]}
        </button>
      ))}
    </div>
  );
}
