import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { confirmDialog } from '@/Lib/confirm';
import { eventDates, personalStarts, type PersonalDate } from '../_lib/yearWheel';

/** The visitor's own dates, including those outside the shown period. */
export default function PersonalDates({ dates, off, from, to, onSelect, onEdit, onDelete, readOnly }: {
  dates: PersonalDate[];
  off: number;
  from: number;
  to: number;
  onSelect: (day: number) => void;
  onEdit: (index: number) => void;
  onDelete: (index: number) => void;
  readOnly: boolean;
}) {
  if (dates.length === 0) {
    return <p className="text-sm leading-relaxed text-muted-foreground">لا مواعيد شخصية بعد. تظهر مواعيدك في حلقتها الخاصة داخل الدائرة.</p>;
  }
  return (
    <ol className="divide-y divide-border">
      {dates.map((date, index) => {
        const starts = personalStarts(date, off);
        const shown = starts.find((s) => s + date.l > from && s <= to);
        const start = shown ?? starts[0];
        const text = start === undefined ? null : eventDates({ start, end: start + date.l - 1 }, off);
        return (
          <li key={index} className="flex items-center gap-1 py-1.5">
            <button
              type="button"
              disabled={shown === undefined}
              onClick={() => shown !== undefined && onSelect(Math.max(from, shown))}
              className="flex min-w-0 flex-1 items-start gap-3 rounded-md px-1 py-1.5 text-start transition-colors enabled:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 rounded-full" style={{ background: `hsl(var(--yw-p${date.c}))` }} />
              <span className="min-w-0 text-sm leading-relaxed text-foreground">
                <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{date.n}</span>
                {text && <span className="block">{text.gregorian}</span>}
                {text && <span className="block text-primary">{text.hijri}</span>}
                {date.r === 1 && <span className="block text-[13px] text-muted-foreground">يتكرر كل سنة</span>}
                {shown === undefined && <span className="block text-[13px] text-muted-foreground">خارج الفترة المعروضة</span>}
              </span>
            </button>
            {!readOnly && (
              <>
                <Button type="button" variant="ghost" className="h-11 w-11 shrink-0 px-0" aria-label={`تعديل ${date.n}`} onClick={() => onEdit(index)}>
                  <Pencil aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 w-11 shrink-0 px-0"
                  aria-label={`حذف ${date.n}`}
                  onClick={async () => {
                    const confirmed = await confirmDialog({
                      title: `حذف «${date.n}»؟`,
                      description: 'سيُزال هذا الموعد من دائرتك المحفوظة في هذا المتصفح.',
                      confirmText: 'حذف',
                      cancelText: 'إلغاء',
                      destructive: true,
                    });
                    if (confirmed) onDelete(index);
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
