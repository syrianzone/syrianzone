import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/Components/ui/button';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { notify } from '@/Lib/notify';
import {
  HIJRI_MONTH_OPTIONS, MAX_LENGTH_DAYS, MAX_NAME_LENGTH, PERSONAL_COLORS, hijri, hijriMonthLength, isoOf, parsePersonalDate,
  type PersonalDate,
} from '../_lib/yearWheel';

export interface DateDraft {
  name: string;
  calendar: 'g' | 'h';
  gregorian: string;
  /** `1448-09`. */
  hijriMonth: string;
  hijriDay: number;
  length: string;
  repeats: boolean;
  color: number;
}

const hijriFields = (day: number, off: number) => {
  const h = hijri(day, off);
  return { hijriMonth: `${h.year}-${String(h.month + 1).padStart(2, '0')}`, hijriDay: h.day };
};

export function draftForDay(day: number, off: number): DateDraft {
  return { name: '', calendar: 'g', gregorian: isoOf(day), ...hijriFields(day, off), length: '1', repeats: false, color: 0 };
}

export function draftFromDate(date: PersonalDate, day: number, off: number): DateDraft {
  const base = { ...draftForDay(day, off), name: date.n, length: String(date.l), repeats: date.r === 1, color: date.c };
  return date.h
    ? { ...base, calendar: 'h', hijriMonth: date.d.slice(0, 7), hijriDay: Number(date.d.slice(8)) }
    : { ...base, gregorian: date.d };
}

const FIELD = 'h-11 scroll-mt-24 bg-background text-base md:text-base';
const SELECT = 'h-11 scroll-mt-24 rounded-md border border-input bg-background px-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Remount with a new `key` to load another draft. */
export default function DateForm({ initial, editing, focusName, onSave, onCancel }: {
  initial: DateDraft;
  editing: boolean;
  focusName: boolean;
  onSave: (date: PersonalDate) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<{ field: 'name' | 'date'; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<DateDraft>) => { setDraft((d) => ({ ...d, ...patch })); setError(null); };

  const [hijriYear, hijriMonthNum] = draft.hijriMonth.split('-').map(Number);
  const hijriDaysInMonth = hijriMonthLength(hijriYear, hijriMonthNum) ?? 30;
  const effectiveHijriDay = Math.min(draft.hijriDay, hijriDaysInMonth);

  useEffect(() => {
    if (focusName) nameRef.current?.focus();
  }, [focusName]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      setError({ field: 'name', text: 'اكتب اسم الموعد' });
      nameRef.current?.focus();
      return;
    }
    const isHijri = draft.calendar === 'h';
    const date = parsePersonalDate({
      n: draft.name,
      d: isHijri ? `${draft.hijriMonth}-${String(effectiveHijriDay).padStart(2, '0')}` : draft.gregorian,
      h: isHijri, l: draft.length, r: draft.repeats, c: draft.color,
    });
    if (!date) {
      if (isHijri) return void notify.error('التاريخ غير صحيح');
      setError({ field: 'date', text: 'اختر تاريخاً صحيحاً' });
      dateRef.current?.focus();
      return;
    }
    onSave(date);
  };

  return (
    <form onSubmit={submit} noValidate autoComplete="off" className="grid gap-4" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="font-display text-xl font-extrabold text-foreground">
        {editing ? 'عدّل الموعد' : 'أضف موعداً شخصياً'}
      </h3>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-name`}>الاسم</Label>
        <Input
          id={`${id}-name`} ref={nameRef} className={FIELD} maxLength={MAX_NAME_LENGTH} placeholder="مثال: زواجي / عرسي"
          required value={draft.name} onChange={(e) => set({ name: e.target.value })}
          {...fieldA11y(`${id}-name-error`, error?.field === 'name' ? error.text : undefined)}
        />
        <FieldError id={`${id}-name-error`} message={error?.field === 'name' ? error.text : undefined} />
      </div>
      <fieldset>
        <legend className="text-sm font-medium">نوع التاريخ</legend>
        <div className="flex gap-5">
          {([['g', 'ميلادي'], ['h', 'هجري']] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio" name={`${id}-calendar`} value={value} checked={draft.calendar === value}
                onChange={() => set({ calendar: value })} className="h-5 w-5 accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-[minmax(0,1fr)_92px] gap-3">
        {draft.calendar === 'g' ? (
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-date`}>التاريخ</Label>
            <Input
              id={`${id}-date`} ref={dateRef} type="date" min="1900-01-01" max="2100-12-31" className={FIELD} required
              value={draft.gregorian} onChange={(e) => set({ gregorian: e.target.value })}
              {...fieldA11y(`${id}-date-error`, error?.field === 'date' ? error.text : undefined)}
            />
            <FieldError id={`${id}-date-error`} message={error?.field === 'date' ? error.text : undefined} />
          </div>
        ) : (
          <div role="group" aria-label="التاريخ الهجري" className="grid gap-1.5">
            <span className="text-sm font-medium leading-none">اليوم والشهر</span>
            <div className="flex gap-2">
              <select aria-label="اليوم الهجري" className={`${SELECT} w-[68px]`} value={effectiveHijriDay} onChange={(e) => set({ hijriDay: Number(e.target.value) })}>
                {Array.from({ length: hijriDaysInMonth }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
              <select
                aria-label="الشهر الهجري"
                className={`${SELECT} min-w-0 flex-1`}
                value={draft.hijriMonth}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  const [y, m] = nextMonth.split('-').map(Number);
                  const maxDays = hijriMonthLength(y, m) ?? 30;
                  set({ hijriMonth: nextMonth, hijriDay: Math.min(draft.hijriDay, maxDays) });
                }}
              >
                {HIJRI_MONTH_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-length`}>عدد الأيام</Label>
          <Input
            id={`${id}-length`} type="number" inputMode="numeric" min={1} max={MAX_LENGTH_DAYS} className={FIELD}
            value={draft.length} onChange={(e) => set({ length: e.target.value })}
          />
        </div>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={draft.repeats} onChange={(e) => set({ repeats: e.target.checked })} className="h-5 w-5 accent-primary" />
        يتكرر كل سنة
      </label>
      <fieldset>
        <legend className="text-sm font-medium">اللون</legend>
        <div className="flex flex-wrap gap-1">
          {PERSONAL_COLORS.map((label, i) => (
            <label key={label} className="grid h-11 w-11 cursor-pointer place-items-center">
              <input
                type="radio" name={`${id}-color`} aria-label={label} checked={draft.color === i} onChange={() => set({ color: i })}
                style={{ background: `hsl(var(--yw-p${i}))` }}
                className="h-7 w-7 cursor-pointer appearance-none rounded-full border-[3px] border-card ring-1 ring-input checked:ring-[3px] checked:ring-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring forced-colors:appearance-auto"
              />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11 px-5 font-bold">{editing ? 'احفظ التعديل' : 'أضف إلى الدائرة'}</Button>
        {editing && <Button type="button" variant="outline" className="h-11" onClick={onCancel}>إلغاء التعديل</Button>}
      </div>
    </form>
  );
}
