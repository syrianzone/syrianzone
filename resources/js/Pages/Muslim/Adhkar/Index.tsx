import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  List,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  ADHKAR_PERIODS,
  computePeriodProgress,
  defaultPeriodForNow,
  dhikrId,
  getAdhkarForPeriod,
  getPeriodMeta,
  type AdhkarPeriod,
  type DhikrEntry,
} from '@/Domain/adhkar/data';
import { useAdhkarProgress } from '@/Domain/adhkar/useAdhkarProgress';
import MainLayout from '@/Layouts/MainLayout';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import MuslimShell from '../_components/MuslimShell';
import AdhkarCompletionCard from './_components/AdhkarCompletionCard';
import DhikrFocusView from './_components/DhikrFocusView';
import DhikrInfoDialog from './_components/DhikrInfoDialog';
import DhikrListCard from './_components/DhikrListCard';

const PERIOD_IDS = ['morning', 'evening'] as const;

function vibrateTap(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore unsupported or blocked haptics
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function Index() {
  // Start with 'morning' for deterministic SSR; adopt Damascus time-of-day (or ?period=) after mount.
  const [activePeriod, setActivePeriod] = useState<AdhkarPeriod>('morning');
  const [focusIndex, setFocusIndex] = useState(0);
  const [highlightedOrder, setHighlightedOrder] = useState<number | null>(null);
  const [infoEntry, setInfoEntry] = useState<DhikrEntry | null>(null);
  const [celebratingPeriod, setCelebratingPeriod] = useState<AdhkarPeriod | null>(null);

  const cardRefs = useRef<Record<number, HTMLElement | null>>({});
  const focusCardRef = useRef<HTMLElement>(null);
  const stickyControlsRef = useRef<HTMLDivElement>(null);
  const shouldScrollToFocus = useRef(false);
  const autoAdvanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedPeriod = useRef(false);

  const handleDayChange = useCallback(() => {
    setCelebratingPeriod(null);
    setHighlightedOrder(null);
    setFocusIndex(0);
  }, []);

  const {
    progress,
    ready,
    storageError,
    prefs,
    increment,
    resetOne,
    resetAll,
    updatePrefs,
  } = useAdhkarProgress({ onDayChange: handleDayChange });

  // Adopt Damascus time-of-day or ?period=morning|evening once on mount.
  useEffect(() => {
    if (!ready || initializedPeriod.current) return;
    initializedPeriod.current = true;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('period');
    const chosen: AdhkarPeriod =
      requested === 'morning' || requested === 'evening' ? requested : defaultPeriodForNow();
    setActivePeriod(chosen);
    const initialSummary = computePeriodProgress(chosen, progress.counts);
    setFocusIndex(initialSummary.firstIncompleteIndex >= 0 ? initialSummary.firstIncompleteIndex : 0);
  }, [ready, progress.counts]);

  useEffect(() => () => {
    if (autoAdvanceTimer.current) clearTimeout(autoAdvanceTimer.current);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
  }, []);

  const entries = useMemo(() => getAdhkarForPeriod(activePeriod), [activePeriod]);
  const morningSummary = useMemo(
    () => computePeriodProgress('morning', progress.counts),
    [progress.counts],
  );
  const eveningSummary = useMemo(
    () => computePeriodProgress('evening', progress.counts),
    [progress.counts],
  );
  const activeSummary = activePeriod === 'morning' ? morningSummary : eveningSummary;
  const activeMeta = getPeriodMeta(activePeriod);

  const switchPeriod = useCallback(
    (next: AdhkarPeriod) => {
      if (autoAdvanceTimer.current) clearTimeout(autoAdvanceTimer.current);
      setActivePeriod(next);
      setCelebratingPeriod(null);
      setHighlightedOrder(null);
      const nextSummary = computePeriodProgress(next, progress.counts);
      setFocusIndex(nextSummary.firstIncompleteIndex >= 0 ? nextSummary.firstIncompleteIndex : 0);
    },
    [progress.counts],
  );

  const tabs = useTabList<AdhkarPeriod>({
    ids: PERIOD_IDS,
    active: activePeriod,
    onChange: switchPeriod,
    dir: 'rtl',
  });

  const scrollToDhikr = useCallback((order: number) => {
    const el = cardRefs.current[order];
    if (!el) return;
    el.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'center',
    });
    setHighlightedOrder(order);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => {
      setHighlightedOrder((current) => (current === order ? null : current));
    }, 1800);
  }, []);

  const selectFocusEntry = useCallback((index: number) => {
    if (autoAdvanceTimer.current) clearTimeout(autoAdvanceTimer.current);
    if (index === focusIndex) return;
    shouldScrollToFocus.current = true;
    setFocusIndex(index);
  }, [focusIndex]);

  useLayoutEffect(() => {
    if (!shouldScrollToFocus.current) return;
    shouldScrollToFocus.current = false;

    const card = focusCardRef.current;
    const controls = stickyControlsRef.current;
    if (!card || !controls) return;

    const stickyTop = Number.parseFloat(window.getComputedStyle(controls).top) || 0;
    const stickyBottom = stickyTop + controls.getBoundingClientRect().height;
    const cardRect = card.getBoundingClientRect();
    const readingPane = card.querySelector<HTMLElement>('[data-adhkar-reading-pane]');
    const readingTop = readingPane ? readingPane.getBoundingClientRect().top : cardRect.top;

    // Keep the counter button anchored when the reading start is already visible,
    // and only scroll the page if it was obscured behind the sticky bar or pushed below view.
    const isReadingObscuredAbove = readingTop < stickyBottom;
    const isReadingOffScreenBelow = readingTop > window.innerHeight - 80;
    if (!isReadingObscuredAbove && !isReadingOffScreenBelow) return;

    window.scrollBy({
      top: cardRect.top - stickyBottom - 8,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [focusIndex]);

  const handleIncrement = useCallback(
    (entry: DhikrEntry, index: number, step = 1) => {
      const id = dhikrId(activePeriod, entry.order);
      const prevCount = progress.counts[id] ?? 0;
      if (prevCount >= entry.count) return;

      const updated = increment(activePeriod, entry.order, entry.count, step);
      const nextCount = updated.counts[id] ?? 0;
      const justCompletedEntry = nextCount >= entry.count;
      const nextSummary = computePeriodProgress(activePeriod, updated.counts);

      if (nextSummary.isComplete) {
        vibrateTap([20, 45, 30]);
        setCelebratingPeriod(activePeriod);
        return;
      }

      if (justCompletedEntry) {
        vibrateTap([16, 32, 16]);
        if (prefs.autoAdvance) {
          // Find the next incomplete dhikr after the current one, wrapping if needed.
          let nextIdx = -1;
          for (let i = index + 1; i < entries.length; i++) {
            const candidate = entries[i];
            if ((updated.counts[dhikrId(activePeriod, candidate.order)] ?? 0) < candidate.count) {
              nextIdx = i;
              break;
            }
          }
          if (nextIdx === -1) {
            nextIdx = nextSummary.firstIncompleteIndex;
          }

          if (nextIdx >= 0) {
            if (autoAdvanceTimer.current) clearTimeout(autoAdvanceTimer.current);
            const delay = prefersReducedMotion() ? 60 : 320;
            autoAdvanceTimer.current = setTimeout(() => {
              if (prefs.viewMode === 'focus') {
                selectFocusEntry(nextIdx);
              } else {
                const target = entries[nextIdx];
                if (target) scrollToDhikr(target.order);
              }
            }, delay);
          }
        }
      } else {
        vibrateTap(10);
      }
    },
    [activePeriod, entries, increment, prefs.autoAdvance, prefs.viewMode, progress.counts, scrollToDhikr, selectFocusEntry],
  );

  const handleResetOne = useCallback(
    async (entry: DhikrEntry) => {
      const confirmed = await confirmDialog({
        title: 'تصفير عدّاد هذا الذكر؟',
        description: 'سيُعاد ضبط عدّاد هذا الذكر إلى الصفر.',
        confirmText: 'تصفير العدّاد',
        cancelText: 'إلغاء',
        destructive: true,
      });
      if (!confirmed) return;
      resetOne(activePeriod, entry.order);
      if (celebratingPeriod === activePeriod) {
        setCelebratingPeriod(null);
      }
    },
    [activePeriod, celebratingPeriod, resetOne],
  );

  const handleResetPeriod = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: `تصفير ${activeMeta.label}؟`,
      description: 'سيُعاد ضبط جميع عدّادات هذه الفترة إلى الصفر لليوم.',
      confirmText: 'تصفير العدّادات',
      cancelText: 'إلغاء',
      destructive: true,
    });
    if (!confirmed) return;
    resetAll(activePeriod);
    setCelebratingPeriod(null);
    setHighlightedOrder(null);
    setFocusIndex(0);
    notify.success(`تم تصفير ${activeMeta.label}`);
  }, [activeMeta.label, activePeriod, resetAll]);

  const handleJumpToNext = useCallback(() => {
    const nextIdx = activeSummary.firstIncompleteIndex;
    if (nextIdx < 0) return;
    if (prefs.viewMode === 'focus') {
      selectFocusEntry(nextIdx);
      return;
    }
    const target = entries[nextIdx];
    if (target) scrollToDhikr(target.order);
  }, [activeSummary.firstIncompleteIndex, entries, prefs.viewMode, scrollToDhikr, selectFocusEntry]);

  const visibleListEntries = useMemo(() => {
    const indexed = entries.map((entry, index) => ({ entry, index }));
    if (!prefs.hideCompleted || activeSummary.isComplete) return indexed;
    return indexed.filter(({ entry }) => (progress.counts[dhikrId(activePeriod, entry.order)] ?? 0) < entry.count);
  }, [activePeriod, activeSummary.isComplete, entries, prefs.hideCompleted, progress.counts]);

  const showCelebration = celebratingPeriod === activePeriod && activeSummary.isComplete;

  return (
    <MainLayout>
      <MuslimShell title="أذكار الصباح والمساء" width="narrow">
        <div className="space-y-4 pb-10">
          {/* Period Switcher Tabs (Morning / Evening) */}
          <div
            {...tabs.tabListProps}
            aria-label="فترة الأذكار"
            className="grid grid-cols-2 gap-2.5 rounded-2xl border border-border bg-card/60 p-1.5"
          >
            {ADHKAR_PERIODS.map((period) => {
              const summary = period.key === 'morning' ? morningSummary : eveningSummary;
              const isSelected = activePeriod === period.key;
              const Icon = period.key === 'morning' ? Sun : Moon;
              return (
                <button
                  key={period.key}
                  type="button"
                  {...tabs.tabProps(period.key)}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4',
                    isSelected
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-foreground hover:bg-muted/60',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate text-sm font-bold">{period.label}</span>
                  </span>
                  <span
                    dir="ltr"
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
                      summary.isComplete
                        ? isSelected
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-success/15 text-success'
                        : isSelected
                          ? 'bg-primary-foreground/15 text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {summary.isComplete ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : null}
                    <span>
                      {summary.completedItems}/{summary.totalItems}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sticky Progress & Controls Bar — stays with you as you recite */}
          <div ref={stickyControlsRef} className="sticky top-[calc(var(--sz-navbar-h)+0.5rem)] z-20 rounded-2xl border border-border/80 bg-background/90 p-3.5 shadow-xs backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-foreground">{activeMeta.label}</span>
                  <span
                    dir="ltr"
                    className={cn(
                      'rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
                      activeSummary.isComplete
                        ? 'bg-success/15 text-success'
                        : 'bg-primary/10 text-primary',
                    )}
                  >
                    {activeSummary.completedItems} / {activeSummary.totalItems}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{activeMeta.subtitle}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {activeSummary.hasAnyProgress && !activeSummary.isComplete && prefs.viewMode === 'list' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleJumpToNext}
                    className="h-8 gap-1 px-2.5 text-xs"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>تابع</span>
                  </Button>
                )}

                {activeSummary.hasAnyProgress && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleResetPeriod()}
                    aria-label={`تصفير ${activeMeta.label}`}
                    className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-destructive"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>تصفير</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Overall period progress bar */}
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none',
                  activeSummary.isComplete ? 'bg-success' : 'bg-primary',
                )}
                style={{ width: `${activeSummary.percent}%` }}
              />
            </div>
          </div>

          {/* Reader mode & helper toggles (kept outside sticky bar to preserve mobile viewport) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2">
              <div className="inline-flex rounded-lg bg-background/75 p-0.5" role="group" aria-label="طريقة العرض">
                <button
                  type="button"
                  aria-pressed={prefs.viewMode === 'list'}
                  onClick={() => updatePrefs({ viewMode: 'list' })}
                  className={cn(
                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    prefs.viewMode === 'list'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>قائمة</span>
                </button>
                <button
                  type="button"
                  aria-pressed={prefs.viewMode === 'focus'}
                  onClick={() => {
                    updatePrefs({ viewMode: 'focus' });
                    if (activeSummary.firstIncompleteIndex >= 0) {
                      setFocusIndex(activeSummary.firstIncompleteIndex);
                    }
                  }}
                  className={cn(
                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    prefs.viewMode === 'focus'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ذِكر بذِكر</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={prefs.autoAdvance}
                  onClick={() => updatePrefs({ autoAdvance: !prefs.autoAdvance })}
                  className={cn(
                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    prefs.autoAdvance
                      ? 'bg-primary/12 text-primary'
                      : 'bg-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground',
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تنقّل تلقائي</span>
                </button>

                {prefs.viewMode === 'list' && (
                  <button
                    type="button"
                    aria-pressed={prefs.hideCompleted}
                    onClick={() => updatePrefs({ hideCompleted: !prefs.hideCompleted })}
                    className={cn(
                      'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      prefs.hideCompleted
                        ? 'bg-primary/12 text-primary'
                        : 'bg-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground',
                    )}
                  >
                    {prefs.hideCompleted ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>إخفاء المكتمل</span>
                  </button>
                )}
              </div>
          </div>

          {storageError && (
            <p
              role="status"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
            >
              تعذّر حفظ التقدّم في ذاكرة المتصفح؛ ستعمل العدّادات خلال هذه الجلسة فقط.
            </p>
          )}

          {/* Active Period Tabpanel */}
          <div {...tabs.panelProps(activePeriod)} className="space-y-3.5 outline-none">
            {showCelebration ? (
              <AdhkarCompletionCard
                period={activePeriod}
                onDismiss={() => setCelebratingPeriod(null)}
                onSwitchPeriod={switchPeriod}
                onResetPeriod={() => void handleResetPeriod()}
              />
            ) : (
              <>
                {activeSummary.isComplete && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/35 bg-success/10 px-4 py-3 text-sm"
                  >
                    <span className="flex items-center gap-2 font-semibold text-success">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>أتممت {activeMeta.label} اليوم — تقبّل الله منك</span>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => switchPeriod(activePeriod === 'morning' ? 'evening' : 'morning')}
                      className="h-8 text-xs"
                    >
                      {activePeriod === 'morning' ? 'أذكار المساء' : 'أذكار الصباح'}
                    </Button>
                  </div>
                )}

                {prefs.viewMode === 'focus' ? (
                  <DhikrFocusView
                    cardRef={focusCardRef}
                    period={activePeriod}
                    entries={entries}
                    activeIndex={focusIndex}
                    counts={progress.counts}
                    onSelectIndex={selectFocusEntry}
                    onIncrement={(entry, step) => handleIncrement(entry, focusIndex, step)}
                    onReset={handleResetOne}
                    onShowInfo={setInfoEntry}
                  />
                ) : (
                  <div className="space-y-3.5">
                    {visibleListEntries.map(({ entry, index }) => {
                      const count = Math.min(
                        entry.count,
                        progress.counts[dhikrId(activePeriod, entry.order)] ?? 0,
                      );
                      return (
                        <DhikrListCard
                          key={`${activePeriod}:${entry.order}`}
                          entry={entry}
                          index={index}
                          count={count}
                          highlighted={highlightedOrder === entry.order}
                          onIncrement={(step) => handleIncrement(entry, index, step)}
                          onReset={() => handleResetOne(entry)}
                          onShowInfo={() => setInfoEntry(entry)}
                          cardRef={(el) => {
                            cardRefs.current[entry.order] = el;
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <p className="pt-2 text-center text-xs leading-relaxed text-muted-foreground">
            يُحفظ تقدّمك تلقائياً على هذا الجهاز، ويتجدّد يومياً عند منتصف الليل بتوقيت دمشق.
          </p>
        </div>

        <DhikrInfoDialog entry={infoEntry} onClose={() => setInfoEntry(null)} />
      </MuslimShell>
    </MainLayout>
  );
}
