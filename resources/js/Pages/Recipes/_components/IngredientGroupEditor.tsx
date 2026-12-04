import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import FieldError from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { recipesApi } from '@/Domain/recipes/api';
import { toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  RecipeIngredientGroupInput,
  RecipeIngredientInputItem,
  RecipeIngredientOption,
} from '@/Domain/recipes/types';
import { cn } from '@/Lib/utils';

export interface IngredientGroupEditorProps {
  groups: RecipeIngredientGroupInput[];
  onChange: (next: RecipeIngredientGroupInput[]) => void;
  error?: string;
  className?: string;
}

const EMPTY_ITEM = (): RecipeIngredientInputItem => ({
  name: '',
  amount: '',
  unit: '',
  descriptor: '',
});

export default function IngredientGroupEditor({
  groups,
  onChange,
  error,
  className,
}: IngredientGroupEditorProps) {
  const baseId = useId();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<RecipeIngredientOption[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const triggerSearch = (key: string, query: string) => {
    setActiveKey(key);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }

    debounceRef.current = setTimeout(() => {
      recipesApi
        .searchIngredients(trimmed, 8)
        .then((results) => {
          setSuggestions(results);
        })
        .catch(() => {
          setSuggestions([]);
        });
    }, 220);
  };

  const updateGroupName = (groupIdx: number, name: string) => {
    const next = groups.map((group, idx) =>
      idx === groupIdx ? { ...group, name: name || null } : group,
    );
    onChange(next);
  };

  const addGroup = () => {
    onChange([...groups, { name: null, items: [EMPTY_ITEM()] }]);
  };

  const removeGroup = (groupIdx: number) => {
    if (groups.length <= 1) {
      onChange([{ name: null, items: [EMPTY_ITEM()] }]);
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

  const addItem = (groupIdx: number) => {
    const next = groups.map((group, idx) =>
      idx === groupIdx ? { ...group, items: [...group.items, EMPTY_ITEM()] } : group,
    );
    onChange(next);
  };

  const removeItem = (groupIdx: number, itemIdx: number) => {
    const next = groups.map((group, idx) => {
      if (idx !== groupIdx) return group;
      const filtered = group.items.filter((_, i) => i !== itemIdx);
      return { ...group, items: filtered.length > 0 ? filtered : [EMPTY_ITEM()] };
    });
    onChange(next);
  };

  const moveItem = (groupIdx: number, itemIdx: number, direction: -1 | 1) => {
    const group = groups[groupIdx];
    const target = itemIdx + direction;
    if (!group || target < 0 || target >= group.items.length) return;
    const nextItems = [...group.items];
    const [moved] = nextItems.splice(itemIdx, 1);
    nextItems.splice(target, 0, moved);
    onChange(groups.map((g, idx) => (idx === groupIdx ? { ...g, items: nextItems } : g)));
  };

  const updateItemField = (
    groupIdx: number,
    itemIdx: number,
    field: keyof RecipeIngredientInputItem,
    value: string,
  ) => {
    const next = groups.map((group, idx) => {
      if (idx !== groupIdx) return group;
      return {
        ...group,
        items: group.items.map((item, i) =>
          i === itemIdx ? { ...item, [field]: value } : item,
        ),
      };
    });
    onChange(next);
  };

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">المكونات</h3>
          <p className="text-xs text-muted-foreground">
            يمكنك تقسيم المكونات إلى مجموعات (مثل: العجينة، الحشوة، الصلصة) أو ترك عنوان المجموعة فارغاً.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={addGroup} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          إضافة مجموعة مكونات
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
                  عنوان مجموعة المكونات {toWesternDigits(groupIdx + 1)}
                </Label>
                <Input
                  id={`${baseId}-group-${groupIdx}`}
                  value={group.name ?? ''}
                  onChange={(e) => updateGroupName(groupIdx, e.target.value)}
                  placeholder={`عنوان المجموعة ${toWesternDigits(groupIdx + 1)} (اختياري، مثلاً: الحشوة)`}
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
                    aria-label={`تحريك مجموعة المكونات ${toWesternDigits(groupIdx + 1)} للأعلى`}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={groupIdx === groups.length - 1}
                    onClick={() => moveGroup(groupIdx, 1)}
                    aria-label={`تحريك مجموعة المكونات ${toWesternDigits(groupIdx + 1)} للأسفل`}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeGroup(groupIdx)}
                    aria-label={`حذف مجموعة المكونات ${toWesternDigits(groupIdx + 1)}`}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {group.items.map((item, itemIdx) => {
                const rowKey = `${groupIdx}-${itemIdx}`;
                const showDropdown = activeKey === rowKey && suggestions.length > 0;

                return (
                  <div
                    key={itemIdx}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-muted/25 p-2.5 sm:grid-cols-12 sm:items-start"
                  >
                    <div className="relative sm:col-span-4">
                      <Input
                        value={item.name}
                        onChange={(e) => {
                          updateItemField(groupIdx, itemIdx, 'name', e.target.value);
                          triggerSearch(rowKey, e.target.value);
                        }}
                        onFocus={() => {
                          if (item.name.trim()) triggerSearch(rowKey, item.name);
                        }}
                        onBlur={() => {
                          setTimeout(() => {
                            setActiveKey((prev) => (prev === rowKey ? null : prev));
                          }, 150);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setActiveKey(null);
                        }}
                        placeholder="اسم المكوّن (مثلاً: برغل ناعم)"
                        aria-label={`اسم المكوّن ${toWesternDigits(itemIdx + 1)} في المجموعة ${toWesternDigits(groupIdx + 1)}`}
                        className="bg-background"
                        autoComplete="off"
                      />

                      {showDropdown && (
                        <ul
                          role="listbox"
                          aria-label="اقتراحات المكونات"
                          className="absolute start-0 top-full z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md"
                        >
                          {suggestions.map((option) => (
                            <li key={option.id}>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  updateItemField(groupIdx, itemIdx, 'name', option.name);
                                  setActiveKey(null);
                                  setSuggestions([]);
                                }}
                                className="w-full rounded-sm px-2.5 py-1.5 text-start text-sm text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                              >
                                {option.name}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        value={item.amount ?? ''}
                        onChange={(e) => updateItemField(groupIdx, itemIdx, 'amount', e.target.value)}
                        placeholder="الكمية (2)"
                        aria-label={`كمية المكوّن ${toWesternDigits(itemIdx + 1)}`}
                        className="bg-background"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        value={item.unit ?? ''}
                        onChange={(e) => updateItemField(groupIdx, itemIdx, 'unit', e.target.value)}
                        placeholder="الوحدة (كوب)"
                        aria-label={`وحدة المكوّن ${toWesternDigits(itemIdx + 1)}`}
                        className="bg-background"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        value={item.descriptor ?? ''}
                        onChange={(e) => updateItemField(groupIdx, itemIdx, 'descriptor', e.target.value)}
                        placeholder="ملاحظة (مفروم)"
                        aria-label={`وصف المكوّن ${toWesternDigits(itemIdx + 1)}`}
                        className="bg-background"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-1 sm:col-span-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={itemIdx === 0}
                        onClick={() => moveItem(groupIdx, itemIdx, -1)}
                        aria-label={`تحريك المكوّن ${toWesternDigits(itemIdx + 1)} للأعلى`}
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={itemIdx === group.items.length - 1}
                        onClick={() => moveItem(groupIdx, itemIdx, 1)}
                        aria-label={`تحريك المكوّن ${toWesternDigits(itemIdx + 1)} للأسفل`}
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeItem(groupIdx, itemIdx)}
                        aria-label={`حذف المكوّن ${toWesternDigits(itemIdx + 1)}`}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => addItem(groupIdx)}
              className="gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              إضافة مكوّن
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
