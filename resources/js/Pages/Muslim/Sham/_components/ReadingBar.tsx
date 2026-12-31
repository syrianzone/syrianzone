import { Button } from '@/Components/ui/button';
import { clampTextSize, HADITH_TEXT_SIZES, type HadithReaderPrefs } from '@/Domain/shamHadiths/prefs';
import { cn } from '@/Lib/utils';

interface Props {
  prefs: HadithReaderPrefs;
  onChange: (patch: Partial<HadithReaderPrefs>) => void;
}

const LAST = HADITH_TEXT_SIZES.length - 1;

/** Sticky reading controls: the text size and the vowel marks. */
export default function ReadingBar({ prefs, onChange }: Props) {
  const setSize = (size: number) => onChange({ size: clampTextSize(size) });

  return (
    <div
      role="group"
      aria-label="إعدادات القراءة"
      className="sticky top-[calc(var(--sz-navbar-h)+0.5rem)] z-20 flex items-center gap-2 rounded-2xl border border-border/80 bg-background/90 p-2 shadow-xs backdrop-blur-md sm:gap-3 sm:px-3"
    >
      <span className="hidden shrink-0 text-xs font-medium text-muted-foreground sm:inline">حجم النص</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={prefs.size === 0}
        onClick={() => setSize(prefs.size - 1)}
        aria-label="تصغير نص الحديث"
        title="تصغير النص"
        className="h-10 w-10 shrink-0 rounded-xl"
      >
        <span className="text-sm font-bold leading-none" aria-hidden="true">ع</span>
      </Button>
      <input
        type="range"
        min={0}
        max={LAST}
        step={1}
        value={prefs.size}
        onChange={(event) => setSize(Number(event.target.value))}
        aria-label="حجم نص الحديث"
        aria-valuetext={`${prefs.size + 1} من ${LAST + 1}`}
        className="h-10 min-w-0 flex-1 cursor-pointer accent-primary"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={prefs.size === LAST}
        onClick={() => setSize(prefs.size + 1)}
        aria-label="تكبير نص الحديث"
        title="تكبير النص"
        className="h-10 w-10 shrink-0 rounded-xl"
      >
        <span className="text-2xl font-bold leading-none" aria-hidden="true">ع</span>
      </Button>
      <span className="h-6 w-px shrink-0 bg-border" aria-hidden="true" />
      <button
        type="button"
        aria-pressed={prefs.tashkeel}
        onClick={() => onChange({ tashkeel: !prefs.tashkeel })}
        className={cn(
          'min-h-10 shrink-0 cursor-pointer rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          prefs.tashkeel ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/60',
        )}
      >
        التشكيل
      </button>
    </div>
  );
}
