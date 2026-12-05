import React, { useMemo } from 'react';
import { Link } from '@inertiajs/react';
import { CalendarDays, CheckCircle2, Circle, Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { MEAL_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type { MealPlan, MealPlanEntry, MealPlanEntryType } from '@/Domain/recipes/types';
import { cn } from '@/Lib/utils';

export interface MealPlanCalendarProps {
  plan: MealPlan;
  entries: MealPlanEntry[];
  readOnly?: boolean;
  onAddEntry?: (date: string) => void;
  onToggleDone?: (entry: MealPlanEntry) => void;
  onDeleteEntry?: (entry: MealPlanEntry) => void;
  togglingEntryId?: number | null;
  deletingEntryId?: number | null;
}

const MEAL_ORDER: readonly MealPlanEntryType[] = [
  'suhoor',
  'breakfast',
  'lunch',
  'iftar',
  'main',
  'dinner',
  'snack',
  'dessert',
];

function enumerateDays(startDate: string, endDate: string): string[] {
  const startParts = startDate.slice(0, 10).split('-').map(Number);
  const endParts = endDate.slice(0, 10).split('-').map(Number);
  if (startParts.length !== 3 || endParts.length !== 3) return [];

  const cursor = new Date(Date.UTC(startParts[0], startParts[1] - 1, startParts[2]));
  const end = new Date(Date.UTC(endParts[0], endParts[1] - 1, endParts[2]));
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime()) || cursor > end) {
    return [];
  }

  const days: string[] = [];
  for (let i = 0; i < 95 && cursor <= end; i += 1) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function formatDayHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return toWesternDigits(isoDate);
  const formatted = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(dt);
  return toWesternDigits(formatted);
}

export default function MealPlanCalendar({
  plan,
  entries,
  readOnly = false,
  onAddEntry,
  onToggleDone,
  onDeleteEntry,
  togglingEntryId = null,
  deletingEntryId = null,
}: MealPlanCalendarProps) {
  const days = useMemo(() => enumerateDays(plan.start_date, plan.end_date), [plan.start_date, plan.end_date]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, MealPlanEntry[]>();
    for (const entry of entries) {
      const key = entry.date.slice(0, 10);
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        map.set(key, [entry]);
      }
    }
    for (const bucket of map.values()) {
      bucket.sort((a, b) => {
        const mealDiff = MEAL_ORDER.indexOf(a.meal_type) - MEAL_ORDER.indexOf(b.meal_type);
        if (mealDiff !== 0) return mealDiff;
        return a.sort_order - b.sort_order || a.id - b.id;
      });
    }
    return map;
  }, [entries]);

  const totalCount = entries.length;
  const doneCount = entries.filter((e) => e.is_done).length;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              {toWesternDigits(plan.start_date.slice(0, 10))} — {toWesternDigits(plan.end_date.slice(0, 10))}
            </span>
            <Badge variant="outline" className="tabular-nums">
              {toWesternDigits(days.length)} يوم
            </Badge>
          </div>

          <div className="flex flex-1 flex-col gap-1.5 sm:max-w-xs">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>نسبة الإنجاز</span>
              <span className="font-semibold text-foreground tabular-nums" dir="ltr">
                {toWesternDigits(doneCount)} / {toWesternDigits(totalCount)} ({toWesternDigits(progressPct)}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="نسبة إنجاز خطة الوجبات"
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {days.map((day, idx) => {
          const dayEntries = entriesByDate.get(day) ?? [];
          return (
            <Card key={day} className="flex flex-col">
              <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-foreground">
                    {formatDayHeading(day)}
                  </CardTitle>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    اليوم {toWesternDigits(idx + 1)} · {toWesternDigits(day)}
                  </p>
                </div>

                {!readOnly && onAddEntry && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onAddEntry(day)}
                    className="shrink-0 gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    إضافة
                  </Button>
                )}
              </CardHeader>

              <CardContent className="flex-1 pt-4">
                {dayEntries.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    لا توجد وجبات مضافة لهذا اليوم.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {dayEntries.map((entry) => {
                      const mealLabel = MEAL_TYPE_LABELS[entry.meal_type] ?? entry.meal_type;
                      const isToggling = togglingEntryId === entry.id;
                      const isDeleting = deletingEntryId === entry.id;

                      return (
                        <li
                          key={entry.id}
                          className={cn(
                            'flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 p-3 transition-colors',
                            entry.is_done && 'bg-muted/50 opacity-80',
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            {!readOnly && onToggleDone ? (
                              <button
                                type="button"
                                onClick={() => onToggleDone(entry)}
                                disabled={isToggling}
                                aria-label={entry.is_done ? `إلغاء إنجاز ${entry.title}` : `تحديد ${entry.title} كمنجز`}
                                className="mt-0.5 shrink-0 rounded-full text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {entry.is_done ? (
                                  <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
                                ) : (
                                  <Circle className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                )}
                              </button>
                            ) : (
                              <span className="mt-0.5 shrink-0" aria-hidden="true">
                                {entry.is_done ? (
                                  <CheckCircle2 className="h-5 w-5 text-success" />
                                ) : (
                                  <UtensilsCrossed className="h-4 w-4 text-muted-foreground" />
                                )}
                              </span>
                            )}

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="secondary" className="text-[11px]">
                                  {mealLabel}
                                </Badge>
                                {entry.recipe ? (
                                  <Link
                                    href={entry.recipe.url}
                                    className={cn(
                                      'truncate text-sm font-semibold text-foreground transition-colors hover:text-primary',
                                      entry.is_done && 'line-through text-muted-foreground',
                                    )}
                                  >
                                    {entry.title}
                                  </Link>
                                ) : (
                                  <span
                                    className={cn(
                                      'truncate text-sm font-semibold text-foreground',
                                      entry.is_done && 'line-through text-muted-foreground',
                                    )}
                                  >
                                    {entry.title}
                                  </span>
                                )}
                              </div>

                              {entry.notes && (
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                  {entry.notes}
                                </p>
                              )}
                            </div>
                          </div>

                          {!readOnly && onDeleteEntry && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={isDeleting}
                              aria-label={`حذف ${entry.title}`}
                              onClick={() => onDeleteEntry(entry)}
                              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
