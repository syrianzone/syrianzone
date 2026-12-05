import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Share2 } from 'lucide-react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { Button } from '@/Components/ui/button';
import { fetchAmanStats, recordAmanAnswer } from '@/Domain/aman/api';
import { ARABIC_COUNTS, formatArabicCount } from '@/Domain/aman/plural';
import { AMAN_REELS, getAmanReelsByTrack } from '@/Domain/aman/reels';
import { readReelsProgress, saveReelsProgress } from '@/Domain/aman/storage';
import {
  AMAN_TRACKS,
  buildReelFamilyShareText,
  buildReelsScoreShareText,
  getAmanTrack,
  getSimulatorRank,
} from '@/Domain/aman/tracks';
import type {
  AmanReel,
  AmanReelChoice,
  AmanReelsProgress,
  AmanStats,
  AmanTrackId,
} from '@/Domain/aman/types';
import MainLayout from '@/Layouts/MainLayout';
import { trackEvent } from '@/Lib/analyticsConsent';
import { cn } from '@/Lib/utils';
import AmanScoreShareCard, {
  type AmanScoreMetric,
  type AmanScoreTile,
} from './_components/AmanScoreShareCard';
import AmanShareCard from './_components/AmanShareCard';
import ReelCard from './_components/reels/ReelCard';
import {
  clampScrollTop,
  resolveVerticalSwipeNavigation,
  shouldIgnoreWheelForInnerScroll,
  type ScrollMetrics,
} from './_lib/reelSwipe';
import { useComfortMode } from './_lib/useComfortMode';

interface AmanReelsProps {
  initialStats?: AmanStats | null;
  initialTrack?: AmanTrackId | null;
  initialReelId?: string | null;
}

const VALID_TRACK_IDS = new Set<string>(AMAN_TRACKS.map((t) => t.id));
const WHEEL_DEBOUNCE_MS = 450;

function readScrollMetrics(element: HTMLElement): ScrollMetrics {
  return {
    scrollTop: element.scrollTop,
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  };
}

function targetElement(target: EventTarget | null): HTMLElement | null {
  if (target instanceof HTMLElement) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}

function findScrollableAncestor(
  target: EventTarget | null,
  boundary: HTMLElement | null,
): HTMLElement | null {
  let node = targetElement(target);
  while (node && node !== boundary) {
    if (node.scrollHeight > node.clientHeight + 1) {
      const overflowY = window.getComputedStyle(node).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

function isValidTrackParam(value: string | null): value is AmanTrackId {
  return value !== null && VALID_TRACK_IDS.has(value);
}

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
    return true;
  }
  if (target.isContentEditable) return true;
  if (target.closest('button, a, [role="button"], [role="link"], [role="dialog"]')) {
    return true;
  }
  return false;
}

export default function AmanReels({
  initialStats = null,
  initialTrack: serverInitialTrack = null,
  initialReelId = null,
}: AmanReelsProps): React.ReactElement {
  const { comfortMode, toggleComfortMode } = useComfortMode();
  const [stats, setStats] = useState<AmanStats | null>(initialStats);
  const initialSelection = useMemo(() => {
    const requestedTrack: AmanTrackId | 'all' =
      serverInitialTrack && isValidTrackParam(serverInitialTrack) ? serverInitialTrack : 'all';

    if (!initialReelId) {
      return { track: requestedTrack, index: 0 };
    }

    const indexInTrack = getAmanReelsByTrack(requestedTrack).findIndex(
      (r) => r.id === initialReelId,
    );
    if (indexInTrack >= 0) {
      return { track: requestedTrack, index: indexInTrack };
    }

    const indexInAll = AMAN_REELS.findIndex((r) => r.id === initialReelId);
    if (indexInAll >= 0) {
      return { track: 'all' as const, index: indexInAll };
    }

    return { track: requestedTrack, index: 0 };
  }, [initialReelId, serverInitialTrack]);

  const [activeTrack, setActiveTrack] = useState<AmanTrackId | 'all'>(initialSelection.track);
  const [answered, setAnswered] = useState<AmanReelsProgress['answered']>({});
  const [currentIndex, setCurrentIndex] = useState(initialSelection.index);
  const [enterDirection, setEnterDirection] = useState<'up' | 'down'>('up');
  const [filterOpen, setFilterOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [scoreShareOpen, setScoreShareOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const touchStartRef = useRef<{
    x: number;
    y: number;
    scrollContainer: HTMLElement | null;
    startScroll: ScrollMetrics | null;
    scrolledDuringGesture: boolean;
  } | null>(null);
  const lastWheelRef = useRef(0);
  const cardHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const verdictRef = useRef<HTMLDivElement | null>(null);

  // Hydrate saved progress & ?track= / ?reel= query params post-mount so SSR and initial render stay aligned.
  useEffect(() => {
    const saved = readReelsProgress();
    setAnswered(saved.answered);

    let nextTrack: AmanTrackId | 'all' = serverInitialTrack ?? saved.activeTrack;
    let reelParam: string | null = initialReelId;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const trackQuery = params.get('track');
      if (trackQuery === 'all') {
        nextTrack = 'all';
      } else if (isValidTrackParam(trackQuery)) {
        nextTrack = trackQuery;
      }
      const reelQuery = params.get('reel');
      if (reelQuery) {
        reelParam = reelQuery;
      }
    }

    if (reelParam) {
      const targetInTrack = getAmanReelsByTrack(nextTrack).findIndex((r) => r.id === reelParam);
      if (targetInTrack >= 0) {
        setActiveTrack(nextTrack);
        setCurrentIndex(targetInTrack);
        return;
      }
      const targetInAll = AMAN_REELS.findIndex((r) => r.id === reelParam);
      if (targetInAll >= 0) {
        setActiveTrack('all');
        setCurrentIndex(targetInAll);
        return;
      }
    }

    setActiveTrack(nextTrack);
    const initialReels = getAmanReelsByTrack(nextTrack);
    const firstUnansweredIndex = initialReels.findIndex((r) => !saved.answered[r.id]);
    setCurrentIndex(firstUnansweredIndex >= 0 ? firstUnansweredIndex : 0);
  }, [initialReelId, serverInitialTrack]);

  useEffect(() => {
    if (initialStats !== null) return;
    const controller = new AbortController();
    fetchAmanStats(controller.signal)
      .then((fresh) => setStats(fresh))
      .catch(() => {
        /* non-blocking: reels remain completely usable offline */
      });
    return () => controller.abort();
  }, [initialStats]);

  const filteredReels = useMemo(() => getAmanReelsByTrack(activeTrack), [activeTrack]);
  const safeIndex = Math.min(Math.max(0, currentIndex), Math.max(0, filteredReels.length - 1));
  const currentReel = filteredReels[safeIndex] ?? AMAN_REELS[0];

  const allAnsweredInDeck = useMemo(
    () => filteredReels.length > 0 && filteredReels.every((r) => Boolean(answered[r.id])),
    [filteredReels, answered],
  );

  const deckSafeCount = useMemo(
    () => filteredReels.filter((r) => answered[r.id]?.isSafe).length,
    [filteredReels, answered],
  );

  const deckTotal = filteredReels.length;
  const deckRank = useMemo(
    () => getSimulatorRank(deckSafeCount, deckTotal),
    [deckSafeCount, deckTotal],
  );
  const activeTrackLabel =
    activeTrack === 'all' ? undefined : getAmanTrack(activeTrack).shortTitle;

  const deckScoreTiles = useMemo<AmanScoreTile[]>(
    () =>
      filteredReels.map((r) => ({
        id: r.id,
        state: answered[r.id]?.isSafe ? 'pass' : 'fail',
      })),
    [filteredReels, answered],
  );

  const deckScoreMetrics = useMemo<[AmanScoreMetric, AmanScoreMetric]>(() => {
    let firstMetric: AmanScoreMetric;

    if (activeTrack === 'all') {
      const trackSummaries = AMAN_TRACKS.map((track) => {
        const items = filteredReels.filter((r) => r.track === track.id);
        const safe = items.filter((r) => answered[r.id]?.isSafe).length;
        const acc = items.length > 0 ? safe / items.length : 0;
        return { shortTitle: track.shortTitle, safe, total: items.length, acc };
      }).filter((t) => t.total > 0);

      const bestTrack = [...trackSummaries].sort(
        (a, b) => b.acc - a.acc || b.safe - a.safe,
      )[0];

      firstMetric = bestTrack
        ? {
            label: 'أقوى مسار',
            value: bestTrack.shortTitle,
            note: `${bestTrack.safe} من ${bestTrack.total}`,
          }
        : {
            label: 'المسارات',
            value: `${AMAN_TRACKS.length} مسارات`,
            note: formatArabicCount(deckTotal, ARABIC_COUNTS.card),
          };
    } else {
      firstMetric = {
        label: 'المسار',
        value: getAmanTrack(activeTrack).shortTitle,
        note: formatArabicCount(deckTotal, ARABIC_COUNTS.card),
      };
    }

    const missedCount = Math.max(0, deckTotal - deckSafeCount);
    const secondMetric: AmanScoreMetric = {
      label: 'حيل كشفتها',
      value: formatArabicCount(deckSafeCount, ARABIC_COUNTS.safeSituation),
      note:
        missedCount === 0
          ? 'بدون أي فخ — نتيجة كاملة'
          : `${formatArabicCount(missedCount, ARABIC_COUNTS.card)} تحتاج انتباهاً`,
    };

    return [firstMetric, secondMetric];
  }, [activeTrack, answered, deckSafeCount, deckTotal, filteredReels]);

  const deckScoreShareText = useMemo(
    () => buildReelsScoreShareText(deckSafeCount, deckTotal, activeTrackLabel),
    [activeTrackLabel, deckSafeCount, deckTotal],
  );

  const goToIndex = useCallback(
    (nextIndex: number) => {
      const clamped = Math.min(Math.max(0, nextIndex), Math.max(0, filteredReels.length - 1));
      if (clamped === safeIndex) return;

      setEnterDirection(clamped > safeIndex ? 'up' : 'down');
      setCurrentIndex(clamped);
      setFilterOpen(false);

      const targetReel = filteredReels[clamped];
      if (targetReel) {
        setAnnouncement(
          `البطاقة ${clamped + 1} من ${filteredReels.length}: ${targetReel.hookTitle}`,
        );
      }

      requestAnimationFrame(() => {
        cardHeadingRef.current?.focus({ preventScroll: false });
      });
    },
    [filteredReels, safeIndex],
  );

  const handlePrev = useCallback(() => goToIndex(safeIndex - 1), [goToIndex, safeIndex]);
  const handleNext = useCallback(() => goToIndex(safeIndex + 1), [goToIndex, safeIndex]);
  const handleRestartDeck = useCallback(() => goToIndex(0), [goToIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      if (document.querySelector('[role="dialog"]')) return;
      if (isInteractiveElement(event.target) || isInteractiveElement(document.activeElement)) {
        return;
      }

      if (event.key === 'ArrowDown' && safeIndex < filteredReels.length - 1) {
        event.preventDefault();
        goToIndex(safeIndex + 1);
      } else if (event.key === 'ArrowUp' && safeIndex > 0) {
        event.preventDefault();
        goToIndex(safeIndex - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredReels.length, goToIndex, safeIndex]);

  const handleSelectTrack = (nextTrack: AmanTrackId | 'all') => {
    setActiveTrack(nextTrack);
    setCurrentIndex(0);
    setEnterDirection('up');
    setFilterOpen(false);

    saveReelsProgress({ answered, activeTrack: nextTrack });

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTrack === 'all') {
        url.searchParams.delete('track');
      } else {
        url.searchParams.set('track', nextTrack);
      }
      url.searchParams.delete('reel');
      const nextUrl = url.toString();
      if (nextUrl !== window.location.href) {
        window.history.replaceState(null, '', nextUrl);
      }
    }

    const nextReels = getAmanReelsByTrack(nextTrack);
    const trackLabel = nextTrack === 'all' ? 'الكل' : getAmanTrack(nextTrack).shortTitle;
    setAnnouncement(
      `تمت تصفية المسار إلى ${trackLabel} (${formatArabicCount(nextReels.length, ARABIC_COUNTS.card)})`,
    );
  };

  const handleAnswer = (reel: AmanReel, choice: AmanReelChoice) => {
    const isFirstTime = !answered[reel.id];
    const nextAnswered: AmanReelsProgress['answered'] = {
      ...answered,
      [reel.id]: { choiceId: choice.id, isSafe: choice.isSafe },
    };

    setAnswered(nextAnswered);
    saveReelsProgress({ answered: nextAnswered, activeTrack });

    const verdictText = choice.isSafe
      ? 'تصرّف آمن! أحسنت.'
      : 'حيلة شائعة — إليك كيف تنكشف.';
    setAnnouncement(`${verdictText} القاعدة الذهبية: ${reel.goldenRule}`);
    requestAnimationFrame(() => {
      verdictRef.current?.focus({ preventScroll: false });
    });

    if (isFirstTime) {
      trackEvent('aman_activity_milestone', { section: 'reels', step: 'answer' });

      if (Object.keys(nextAnswered).length === AMAN_REELS.length) {
        trackEvent('aman_activity_milestone', {
          section: 'reels',
          step: 'complete',
          score: Object.values(nextAnswered).filter((a) => a.isSafe).length,
        });
      }

      recordAmanAnswer(reel.id, choice.isSafe ? 'safe' : 'trapped')
        .then((fresh) => setStats(fresh))
        .catch(() => {
          /* ignore offline failure: local progress is already saved */
        });
    }
  };

  const handleOpenShare = () => {
    trackEvent('aman_activity_milestone', { section: 'reels', step: 'share' });
    setShareOpen(true);
  };

  const handleOpenScoreShare = () => {
    trackEvent('aman_activity_milestone', {
      section: 'reels',
      step: 'share',
      score: deckSafeCount,
    });
    setScoreShareOpen(true);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (
      event.touches.length !== 1 ||
      filterOpen ||
      shareOpen ||
      scoreShareOpen ||
      Boolean(targetElement(event.target)?.closest('[role="dialog"]'))
    ) {
      touchStartRef.current = null;
      return;
    }

    const touch = event.touches[0];
    const scrollContainer = findScrollableAncestor(event.target, event.currentTarget);
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      scrollContainer,
      startScroll: scrollContainer ? readScrollMetrics(scrollContainer) : null,
      scrolledDuringGesture: false,
    };
  };

  const handleTouchMove = () => {
    const start = touchStartRef.current;
    if (!start?.scrollContainer || !start.startScroll) return;

    const startClamped = clampScrollTop(start.startScroll);
    const currentClamped = clampScrollTop(readScrollMetrics(start.scrollContainer));
    if (Math.abs(currentClamped - startClamped) > 1) {
      start.scrolledDuringGesture = true;
    }
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || event.changedTouches.length === 0) return;

    const touch = event.changedTouches[0];
    const direction = resolveVerticalSwipeNavigation({
      deltaX: touch.clientX - start.x,
      deltaY: touch.clientY - start.y,
      isRevealed: Boolean(answered[currentReel.id]),
      startScroll: start.startScroll,
      endScroll: start.scrollContainer ? readScrollMetrics(start.scrollContainer) : null,
      scrolledDuringGesture: start.scrolledDuringGesture,
    });

    if (direction === 'next' && safeIndex < filteredReels.length - 1) {
      goToIndex(safeIndex + 1);
    } else if (direction === 'prev' && safeIndex > 0) {
      goToIndex(safeIndex - 1);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(event.deltaY) < 42) return;
    if (filterOpen || shareOpen || scoreShareOpen) return;
    // Allow internal scroll inside revealed card without hijacking
    if (answered[currentReel.id]) return;

    const scrollContainer = findScrollableAncestor(event.target, event.currentTarget);
    if (
      scrollContainer &&
      shouldIgnoreWheelForInnerScroll(event.deltaY, readScrollMetrics(scrollContainer))
    ) {
      return;
    }

    const now = performance.now();
    if (now - lastWheelRef.current < WHEEL_DEBOUNCE_MS) return;
    lastWheelRef.current = now;

    if (event.deltaY > 0 && safeIndex < filteredReels.length - 1) {
      goToIndex(safeIndex + 1);
    } else if (event.deltaY < 0 && safeIndex > 0) {
      goToIndex(safeIndex - 1);
    }
  };

  const currentAnswer = answered[currentReel.id] ?? null;
  const familyShareMessage = useMemo(() => buildReelFamilyShareText(currentReel), [currentReel]);

  return (
    <MainLayout>
      {/* Full-Viewport Immersive Reels Theater */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onWheel={handleWheel}
        className={cn(
          'relative flex h-full w-full items-center justify-center overflow-hidden bg-background text-foreground sm:px-6 sm:py-3',
          comfortMode && 'text-[17px] leading-8',
        )}
      >
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>

        {/* Full-Screen Vertical 9:16 Reel Stage + Floating Side Rail */}
        <div className="relative z-10 flex h-full w-full items-center justify-center gap-5 sm:max-h-[840px]">
          {/* Vertical Reel Frame */}
          <div className="relative h-full w-full sm:w-[440px]">
            {/* Peeking Next-Card Stack Edge on Desktop */}
            {safeIndex < filteredReels.length - 1 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 -bottom-2 hidden h-10 rounded-b-[2rem] border border-t-0 border-border/80 bg-card/70 shadow-sm sm:block"
              />
            )}

            <ReelCard
              reel={currentReel}
              deckReels={filteredReels}
              currentIndex={safeIndex}
              activeTrack={activeTrack}
              filterOpen={filterOpen}
              onFilterOpenChange={setFilterOpen}
              onSelectTrack={handleSelectTrack}
              answeredMap={answered}
              answeredChoice={currentAnswer}
              stats={stats}
              comfortMode={comfortMode}
              onToggleComfortMode={toggleComfortMode}
              isLastInDeck={safeIndex >= filteredReels.length - 1}
              allAnsweredInDeck={allAnsweredInDeck}
              deckSafeCount={deckSafeCount}
              enterDirection={enterDirection}
              onAnswer={handleAnswer}
              onNext={handleNext}
              onRestartDeck={handleRestartDeck}
              onOpenShare={handleOpenShare}
              onOpenScoreShare={handleOpenScoreShare}
              headingRef={cardHeadingRef}
              verdictRef={verdictRef}
            />
          </div>

          {/* Floating Desktop Vertical Controls Rail */}
          <div
            role="group"
            aria-label="التنقل بين الريلز"
            className="hidden shrink-0 flex-col items-center gap-3 sm:flex"
          >
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handlePrev}
              disabled={safeIndex <= 0}
              aria-label="البطاقة السابقة"
              className="h-12 w-12 rounded-full bg-card/95 shadow-md backdrop-blur"
            >
              <ChevronUp className="h-5 w-5" aria-hidden="true" />
            </Button>

            <span className="text-xs font-extrabold text-foreground tabular-nums">
              <bdi dir="ltr">
                {safeIndex + 1}/{filteredReels.length}
              </bdi>
            </span>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleNext}
              disabled={safeIndex >= filteredReels.length - 1}
              aria-label="البطاقة التالية"
              className="h-12 w-12 rounded-full bg-card/95 shadow-md backdrop-blur"
            >
              <ChevronDown className="h-5 w-5" aria-hidden="true" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleOpenShare}
              aria-label="مشاركة البطاقة مع العائلة"
              className="mt-2 h-12 w-12 rounded-full bg-card/95 shadow-md backdrop-blur"
            >
              <Share2 className="h-4 w-4 text-primary" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <ShareImageDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          title="مشاركة التنبيه مع العائلة"
          description="احفظ البطاقة أو أرسلها مباشرة إلى مجموعة العائلة لحمايتهم من هذه الحيلة."
          filename={`syrianzone-aman-${currentReel.id}.png`}
          shareTitle={currentReel.hookTitle}
          shareText={familyShareMessage}
          allowFormatToggle
          defaultFormat="square"
          analyticsModule="aman-reels"
          renderCard={({ themeId, format, cardRef }) => (
            <AmanShareCard
              ref={cardRef}
              themeKey={themeId}
              format={format}
              moduleLabel="ريلز الأمان"
              shareUrl="syrian.zone/aman/reels"
              eyebrow="تنبيه سريع للأهل"
              contextTag={currentReel.suspiciousBadge}
              headline={currentReel.hookTitle}
              body={currentReel.familyShareText}
              highlightLabel="القاعدة الذهبية"
              highlightValue={currentReel.goldenRule}
              facts={[getAmanTrack(currentReel.track).shortTitle, 'شاركها في مجموعة العائلة']}
              footerLabel="تنبيه توعوي"
              badgeTone="warning"
            />
          )}
        />
        <ShareImageDialog
          open={scoreShareOpen}
          onOpenChange={setScoreShareOpen}
          title="مشاركة بطاقة النتيجة"
          description="معاينة بطاقة نتيجتك في ريلز الأمان."
          filename={`syrianzone-aman-reels-${deckSafeCount}-of-${deckTotal}.png`}
          shareTitle={`ريلز الأمان — ${deckRank.title}`}
          shareText={deckScoreShareText}
          allowFormatToggle
          defaultFormat="story"
          analyticsModule="aman-reels-score"
          renderCard={({ themeId, format, cardRef }) => (
            <AmanScoreShareCard
              ref={cardRef}
              canvasId="aman-reels-score-card-canvas"
              themeKey={themeId}
              format={format}
              moduleLabel="ريلز الأمان"
              shareUrl="syrian.zone/aman/reels"
              footerLabel={formatArabicCount(deckTotal, ARABIC_COUNTS.card)}
              eyebrow={
                activeTrackLabel
                  ? `نتيجتي في مسار ${activeTrackLabel}`
                  : 'نتيجتي في ريلز الأمان الرقمي'
              }
              score={deckSafeCount}
              total={deckTotal}
              rankTitle={deckRank.title}
              rankSubtitle={deckRank.subtitle}
              tiles={deckScoreTiles}
              passLegend="تصرّف آمن"
              missLegend="انطلت الحيلة"
              metrics={deckScoreMetrics}
            />
          )}
        />
      </div>
    </MainLayout>
  );
}
