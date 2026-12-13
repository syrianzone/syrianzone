import { ChevronDown } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import type { AtlasIndicator, MeasureGroup } from '@/Domain/atlas/indicators';
import { LEVEL_LABELS, LEVELS, type AtlasLevel } from '@/Domain/atlas/units';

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
  return (
    <div role="group" aria-labelledby="atlas-level-label">
      <p id="atlas-level-label" className="mb-1.5 text-sm font-medium text-foreground">المستوى الإداري</p>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {LEVELS.map((id) => (
          <Button
            key={id}
            type="button"
            variant={level === id ? 'outline' : 'ghost'}
            aria-pressed={level === id}
            onClick={() => onChange(id)}
            className="h-11 px-4 sm:h-9"
          >
            {LEVEL_LABELS[id]}
          </Button>
        ))}
      </div>
    </div>
  );
}
