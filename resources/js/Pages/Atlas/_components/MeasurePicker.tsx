import { useId } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/Components/ui/select';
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
  const id = useId();
  return (
    <div className="block min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-foreground">المؤشر على الخريطة</label>
      <Select value={measure} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11 w-full bg-card text-base md:text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {groups.map((group) => (
            <SelectGroup key={group.id}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.indicators.map((indicator) => (
                <SelectItem key={indicator.key} value={indicator.key}>{indicator.label_ar}</SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function LevelSwitch({ level, onChange }: { level: AtlasLevel; onChange: (level: AtlasLevel) => void }) {
  return <Segmented label="المستوى الإداري" options={LEVEL_OPTIONS} value={level} onChange={onChange} />;
}
