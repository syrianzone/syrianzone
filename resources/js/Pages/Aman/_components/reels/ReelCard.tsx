import React, { useMemo } from 'react';
import { Link } from '@inertiajs/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Filter,
  RotateCcw,
  SearchCheck,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Type,
  X,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import BdiText from '@/Components/BdiText';
import { findSafeReelChoice } from '@/Domain/aman/reels';
import {
  AMAN_TRACKS,
  buildReelFamilyShareText,
  buildWhatsAppShareUrl,
  getAmanTrack,
  getItemTrapPercentage,
  getSimulatorRank,
} from '@/Domain/aman/tracks';
import type {
  AmanReel,
  AmanReelChoice,
  AmanReelsProgress,
  AmanStats,
  AmanTrackId,
} from '@/Domain/aman/types';
import { trackEvent } from '@/Lib/analyticsConsent';
import { cn } from '@/Lib/utils';
import ReelVisualMock from './ReelVisualMock';

export interface ReelCardProps {
  reel: AmanReel;
  deckReels: readonly AmanReel[];
  currentIndex: number;
  activeTrack: AmanTrackId | 'all';
  filterOpen: boolean;
  onFilterOpenChange: (open: boolean) => void;
  onSelectTrack: (track: AmanTrackId | 'all') => void;
  answeredMap: AmanReelsProgress['answered'];
  answeredChoice: { choiceId: 'a' | 'b'; isSafe: boolean } | null;
  stats: AmanStats | null;
  comfortMode: boolean;
  onToggleComfortMode: () => void;
  isLastInDeck: boolean;
  allAnsweredInDeck: boolean;
  deckSafeCount: number;
  enterDirection: 'up' | 'down';
  onAnswer: (reel: AmanReel, choice: AmanReelChoice) => void;
  onNext: () => void;
  onRestartDeck: () => void;
  onOpenShare: () => void;
  onOpenScoreShare: () => void;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  verdictRef?: React.RefObject<HTMLDivElement | null>;
}

export default function ReelCard({
  reel,
  deckReels,
  currentIndex,
  activeTrack,
  filterOpen,
  onFilterOpenChange,
  onSelectTrack,
  answeredMap,
  answeredChoice,
  stats,
  comfortMode,
  onToggleComfortMode,
  isLastInDeck,
  allAnsweredInDeck,
  deckSafeCount,
  enterDirection,
  onAnswer,
  onNext,
  onRestartDeck,
  onOpenShare,
  onOpenScoreShare,
  headingRef,
  verdictRef,
}: ReelCardProps): React.ReactElement {
  const isRevealed = Boolean(answeredChoice);
  const safeChoice = useMemo(() => findSafeReelChoice(reel), [reel]);
  const trapPct = useMemo(() => getItemTrapPercentage(stats, reel.id), [stats, reel.id]);
  const participantCount = useMemo(() => {
    const entry = stats?.items?.[reel.id];
    if (!entry) return 0;
    return Math.max(0, Number(entry.safe) || 0) + Math.max(0, Number(entry.trapped) || 0);
  }, [stats, reel.id]);

  const familyShareMessage = useMemo(() => buildReelFamilyShareText(reel), [reel]);
  const whatsappHref = useMemo(
    () => buildWhatsAppShareUrl(familyShareMessage),
    [familyShareMessage],
  );

  const activeTrackLabel =
    activeTrack === 'all' ? 'الكل' : getAmanTrack(activeTrack).shortTitle;

  const handleWhatsAppTextShare = () => {
    trackEvent('aman_activity_milestone', { section: 'reels', step: 'share' });
  };

  return (
    <article className="relative flex h-full w-full flex-col overflow-hidden bg-card shadow-xl sm:rounded-[2.25rem] sm:border-2 sm:border-foreground/15">
      {/* Top Stories-Style Progress Bar + Persistent Header Controls */}
      <div className="shrink-0 space-y-2 border-b border-border/60 bg-card/95 px-4 pt-3 pb-2.5">
        <div aria-hidden="true" className="flex items-center gap-1">
          {deckReels.map((item, idx) => {
            const isCurrent = idx === currentIndex;
            const ans = answeredMap[item.id];
            return (
              <span
                key={item.id}
                className={cn(
                  'h-1 flex-1 rounded-full transition-colors motion-reduce:transition-none',
                  isCurrent
                    ? 'bg-primary'
                    : ans?.isSafe === true
                      ? 'bg-success/80'
                      : ans?.isSafe === false
                        ? 'bg-warning/90'
                        : 'bg-border',
                )}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href="/aman"
              aria-label="العودة إلى مركز أمان"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <h1 className="font-display text-base font-extrabold text-foreground sm:text-lg">
              ريلز الأمان
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            <Popover open={filterOpen} onOpenChange={onFilterOpenChange}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    activeTrack !== 'all' || filterOpen
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-muted',
                  )}
                >
                  <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{activeTrackLabel}</span>
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                aria-label="اختر موضوع الريلز"
                className="w-[min(21rem,calc(100vw-2rem))] rounded-2xl p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-foreground">اختر موضوع الريلز</span>
                  <button
                    type="button"
                    aria-label="إغلاق التصفية"
                    onClick={() => onFilterOpenChange(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="تصفية ريلز الأمان حسب الموضوع">
                  <FilterChip
                    active={activeTrack === 'all'}
                    onClick={() => onSelectTrack('all')}
                    className="min-h-10 rounded-full px-3 text-xs font-bold"
                  >
                    الكل
                  </FilterChip>
                  {AMAN_TRACKS.map((track) => (
                    <FilterChip
                      key={track.id}
                      active={activeTrack === track.id}
                      onClick={() => onSelectTrack(track.id)}
                      className="min-h-10 rounded-full px-3 text-xs font-bold"
                    >
                      {track.shortTitle}
                    </FilterChip>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            <button
              type="button"
              aria-pressed={comfortMode}
              aria-label="تبديل خط كبير"
              onClick={onToggleComfortMode}
              className={cn(
                'inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                comfortMode
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted',
              )}
            >
              <Type className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Scrollable-Safe Full-Canvas Stage (keyed here so <h1> stays mounted) */}
      <div
        key={reel.id}
        className={cn(
          'flex min-h-0 flex-1 flex-col justify-between gap-3.5 overflow-y-auto p-4',
          enterDirection === 'up' ? 'aman-reel-up' : 'aman-reel-down',
        )}
      >
        {/* Hook Headline */}
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-xl font-extrabold leading-snug text-foreground focus:outline-none sm:text-[22px]"
        >
          {reel.hookTitle}
        </h2>

        {/* Full-Canvas Animated Channel Visual */}
        <ReelVisualMock reel={reel} revealed={isRevealed} comfortMode={comfortMode} />

        {/* Bottom Interactive Choice Dock OR Animated Forensic Verdict Sheet */}
        {!answeredChoice ? (
          <div
            className="shrink-0 space-y-2 pt-0.5"
            role="group"
            aria-label="اختر تصرّفك في هذا الموقف"
          >
            {reel.choices.map((choice) => {
              const marker = choice.id === 'a' ? 'أ' : 'ب';

              return (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => onAnswer(reel, choice)}
                  className={cn(
                    'group flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 border-border bg-background px-3.5 py-2.5 text-start font-bold text-foreground transition-all hover:border-primary hover:bg-primary/[0.06] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    comfortMode ? 'py-3 text-base leading-7' : 'text-sm sm:text-[15px]',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-xs font-extrabold text-foreground transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground"
                  >
                    {marker}
                  </span>
                  <span className="flex-1 leading-snug">{choice.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="aman-sheet-up shrink-0 space-y-3 pt-0.5">
            {/* Kinetic Verdict Banner */}
            <div
              ref={verdictRef}
              tabIndex={-1}
              className={cn(
                'aman-stamp rounded-2xl border p-3.5 focus:outline-none',
                answeredChoice.isSafe
                  ? 'border-success/40 bg-success/10'
                  : 'border-destructive/35 bg-destructive/10',
              )}
            >
              <div className="flex items-start gap-2.5">
                {answeredChoice.isSafe ? (
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-success"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldAlert
                    className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-1">
                  <p className="font-display text-base font-extrabold text-foreground">
                    {answeredChoice.isSafe
                      ? 'تصرّف آمن! أحسنت'
                      : 'حيلة شائعة — إليك كيف تنكشف'}
                  </p>
                  {!answeredChoice.isSafe && (
                    <p className="text-xs font-medium text-foreground/90">
                      الأسلم: <span className="font-bold">{safeChoice.label}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Clue + Explanation + Golden Rule */}
            <div className="space-y-2 rounded-2xl border border-border bg-muted/35 p-3.5">
              <div className="flex items-start gap-2">
                <SearchCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <p className={cn('text-foreground', comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm')}>
                  <span className="font-extrabold">العلامة الكاشفة: </span>
                  <BdiText text={reel.clueHighlight} />
                </p>
              </div>
              {reel.explanation && (
                <p
                  className={cn(
                    'border-t border-border/60 pt-2 text-muted-foreground',
                    comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed',
                  )}
                >
                  <BdiText text={reel.explanation} />
                </p>
              )}
              <div className="flex items-start gap-2 border-t border-border/70 pt-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p className={cn('font-bold text-foreground', comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm')}>
                  <BdiText text={reel.goldenRule} />
                </p>
              </div>
            </div>

            {/* Anonymous Community Trap Meter */}
            {trapPct !== null && participantCount > 0 && (
              <div className="flex items-center justify-between gap-2 px-1 text-xs font-semibold text-muted-foreground">
                <span>
                  شارك{' '}
                  <bdi dir="ltr" className="font-bold text-foreground tabular-nums">
                    {participantCount}
                  </bdi>{' '}
                  شخصاً
                </span>
                <span>
                  انطلت على{' '}
                  <bdi dir="ltr" className="font-extrabold text-foreground tabular-nums">
                    {trapPct}%
                  </bdi>
                </span>
              </div>
            )}

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {!isLastInDeck ? (
                <Button
                  type="button"
                  onClick={onNext}
                  className="min-h-11 flex-1 gap-2 font-bold"
                >
                  <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>البطاقة التالية</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={onRestartDeck}
                  className="min-h-11 flex-1 gap-2 font-bold"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>من البداية</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={onOpenShare}
                className="min-h-11 gap-1.5 font-bold"
              >
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>للعائلة</span>
              </Button>

              <Button
                asChild
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
              >
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="إرسال عبر واتساب"
                  onClick={handleWhatsAppTextShare}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </Button>
            </div>

            {allAnsweredInDeck && (
              <div className="space-y-2.5 rounded-2xl border border-primary/35 bg-primary/[0.06] p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-display text-base font-extrabold text-foreground">
                    {getSimulatorRank(deckSafeCount, deckReels.length).title}
                  </p>
                  <span
                    dir="ltr"
                    className="font-mono text-sm font-extrabold text-primary tabular-nums"
                  >
                    {deckSafeCount}/{deckReels.length} (
                    {deckReels.length > 0
                      ? Math.round((deckSafeCount / deckReels.length) * 100)
                      : 0}
                    %)
                  </span>
                </div>
                <Button
                  type="button"
                  onClick={onOpenScoreShare}
                  className="min-h-11 w-full gap-2 font-bold"
                >
                  <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>مشاركة بطاقة النتيجة</span>
                </Button>
              </div>
            )}

            {(isLastInDeck || allAnsweredInDeck) && (
              <Button
                asChild
                variant="outline"
                className="min-h-11 w-full gap-2 border-primary/40 font-bold text-primary"
              >
                <Link href="/aman/simulator">
                  <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>افتح محاكي الهاتف «يوم بلا احتيال»</span>
                </Link>
              </Button>
            )}

            {reel.relatedLink && (
              <div className="pt-0.5">
                <Link
                  href={reel.relatedLink.href}
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-primary hover:underline"
                >
                  <span>{reel.relatedLink.label}</span>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
