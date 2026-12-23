import { ChevronDown } from 'lucide-react';
import type { AtlasIndicator, MeasureGroup } from '@/Domain/atlas/indicators';
import { LEVEL_LABELS, LEVELS, type AtlasLevel } from '@/Domain/atlas/units';
import { Segmented } from './Segmented';

const LEVEL_OPTIONS = LEVELS.map((id) => ({ id, label: LEVEL_LABELS[id] }));

type Group = { id: MeasureGroup; label: string; indicators: AtlasIndicator[] };

export function MeasurePicker({
  groups,
  measure,
  onChange,
}: {
  groups: Group[];
  measure: string;
  onChange: (measure: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm font-medium text-foreground">المؤشر على الخريطة</span>
      <span className="relative block">
        <select
          value={measure}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 w-full appearance-none rounded-md border border-input bg-card ps-3 pe-9 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
        >
          {groups.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.indicators.map((indicator) => (
                <option key={indicator.key} value={indicator.key}>{indicator.label_ar}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      </span>
    </label>
  );
}

export function LevelSwitch({ level, onChange }: { level: AtlasLevel; onChange: (level: AtlasLevel) => void }) {
  return <Segmented label="المستوى الإداري" options={LEVEL_OPTIONS} value={level} onChange={onChange} />;
}
