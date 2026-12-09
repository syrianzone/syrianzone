import { useId } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import FieldError from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import { toWesternDigits } from '@/Domain/recipes/formatters';
import type { RecipeStepGroup } from '@/Domain/recipes/types';
import { cn } from '@/Lib/utils';

export interface StepGroupEditorProps {
  groups: RecipeStepGroup[];
  onChange: (next: RecipeStepGroup[]) => void;
  error?: string;
  className?: string;
}

export default function StepGroupEditor({
  groups,
  onChange,
  error,
  className,
}: StepGroupEditorProps) {
  const baseId = useId();

  const updateGroupName = (groupIdx: number, name: string) => {
    onChange(
      groups.map((group, idx) => (idx === groupIdx ? { ...group, name: name || null } : group)),
    );
  };

  const addGroup = () => {
    onChange([...groups, { name: null, items: [''] }]);
  };

  const removeGroup = (groupIdx: number) => {
    if (groups.length <= 1) {
      onChange([{ name: null, items: [''] }]);
      return;
    }
    onChange(groups.filter((_, idx) => idx !== groupIdx));
  };

  const moveGroup = (groupIdx: number, direction: -1 | 1) => {
    const target = groupIdx + direction;
    if (target < 0 || target >= groups.length) return;
    const next = [...groups];
    const [moved] = next.splice(groupIdx, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  const addStep = (groupIdx: number) => {
    onChange(
      groups.map((group, idx) =>
        idx === groupIdx ? { ...group, items: [...group.items, ''] } : group,
      ),
    );
  };

  const removeStep = (groupIdx: number, stepIdx: number) => {
    onChange(
      groups.map((group, idx) => {
        if (idx !== groupIdx) return group;
        const filtered = group.items.filter((_, i) => i !== stepIdx);
        return { ...group, items: filtered.length > 0 ? filtered : [''] };
      }),
    );
  };

  const moveStep = (groupIdx: number, stepIdx: number, direction: -1 | 1) => {
    const group = groups[groupIdx];
    const target = stepIdx + direction;
    if (!group || target < 0 || target >= group.items.length) return;
    const nextItems = [...group.items];
    const [moved] = nextItems.splice(stepIdx, 1);
    nextItems.splice(target, 0, moved);
    onChange(groups.map((g, idx) => (idx === groupIdx ? { ...g, items: nextItems } : g)));
  };

  const updateStepText = (groupIdx: number, stepIdx: number, text: string) => {
    onChange(
      groups.map((group, idx) =>
        idx === groupIdx
          ? { ...group, items: group.items.map((step, i) => (i === stepIdx ? text : step)) }
          : group,
      ),
    );
  };

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">خطوات التحضير</h2>
          <p className="text-xs text-muted-foreground">
            أضف خطوات التحضير بالترتيب، مع إمكانية تقسيمها إلى مراحل (مثل: التحضير، الطهي، التقديم).
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={addGroup} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          إضافة مرحلة تحضير
        </Button>
      </div>

      <FieldError id={`${baseId}-error`} message={error} />

      <div className="space-y-4">
        {groups.map((group, groupIdx) => (
          <div
            key={groupIdx}
            className="space-y-3 rounded-xl border border-border bg-card p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                <Label htmlFor={`${baseId}-group-${groupIdx}`} className="sr-only">
                  اسم مرحلة التحضير {toWesternDigits(groupIdx + 1)}
                </Label>
                <Input
                  id={`${baseId}-group-${groupIdx}`}
                  value={group.name ?? ''}
                  onChange={(e) => updateGroupName(groupIdx, e.target.value)}
                  placeholder={`اسم المرحلة ${toWesternDigits(groupIdx + 1)} (اختياري، مثلاً: التحضير)`}
                  className="bg-background text-sm font-medium"
                />
              </div>

              {groups.length > 1 && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={groupIdx === 0}
                    onClick={() => moveGroup(groupIdx, -1)}
                    aria-label={`تحريك مرحلة التحضير ${toWesternDigits(groupIdx + 1)} للأعلى`}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={groupIdx === groups.length - 1}
                    onClick={() => moveGroup(groupIdx, 1)}
                    aria-label={`تحريك مرحلة التحضير ${toWesternDigits(groupIdx + 1)} للأسفل`}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeGroup(groupIdx)}
                    aria-label={`حذف مرحلة التحضير ${toWesternDigits(groupIdx + 1)}`}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {group.items.map((step, stepIdx) => (
                <div
                  key={stepIdx}
                  className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-muted/25 p-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                  >
                    {toWesternDigits(stepIdx + 1)}
                  </span>

                  <Textarea
                    value={step}
                    onChange={(e) => updateStepText(groupIdx, stepIdx, e.target.value)}
                    placeholder={`اكتب الخطوة رقم ${toWesternDigits(stepIdx + 1)}...`}
                    aria-label={`الخطوة ${toWesternDigits(stepIdx + 1)} في المرحلة ${toWesternDigits(groupIdx + 1)}`}
                    rows={2}
                    className="min-h-[64px] flex-1 bg-background"
                  />

                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={stepIdx === 0}
                      onClick={() => moveStep(groupIdx, stepIdx, -1)}
                      aria-label={`تحريك الخطوة ${toWesternDigits(stepIdx + 1)} للأعلى`}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={stepIdx === group.items.length - 1}
                      onClick={() => moveStep(groupIdx, stepIdx, 1)}
                      aria-label={`تحريك الخطوة ${toWesternDigits(stepIdx + 1)} للأسفل`}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeStep(groupIdx, stepIdx)}
                      aria-label={`حذف الخطوة ${toWesternDigits(stepIdx + 1)}`}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => addStep(groupIdx)}
              className="gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              إضافة خطوة
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
