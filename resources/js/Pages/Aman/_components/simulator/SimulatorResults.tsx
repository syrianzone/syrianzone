import React, { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ArrowUpLeft,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Lightbulb,
  Lock,
  Newspaper,
  Play,
  RotateCcw,
  Share2,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/Components/ui/accordion';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { ARABIC_COUNTS, formatArabicCount } from '@/Domain/aman/plural';
import { AMAN_SIMULATOR_SCENARIOS } from '@/Domain/aman/simulator';
import {
  buildSimulatorShareText,
  buildWhatsAppShareUrl,
  getSimulatorRank,
} from '@/Domain/aman/tracks';
import type {
  AmanGaugeId,
  AmanSimulatorAnswerRecord,
  AmanStats,
} from '@/Domain/aman/types';
import { trackEvent } from '@/Lib/analyticsConsent';
import { copyText } from '@/Lib/copy';
import { cn } from '@/Lib/utils';
import AmanScoreShareCard, {
  type AmanScoreMetric,
  type AmanScoreTile,
} from '../AmanScoreShareCard';

export interface SimulatorResultsProps {
  answers: readonly AmanSimulatorAnswerRecord[];
  gauges: Record<AmanGaugeId, number>;
  stats: AmanStats | null;
  comfortMode?: boolean;
  onRestart: () => void;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}

const FINAL_GAUGE_ITEMS: readonly {
  id: AmanGaugeId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'wallet', label: 'محفظتك', icon: Wallet },
  { id: 'accounts', label: 'حساباتك', icon: Lock },
  { id: 'privacy', label: 'خصوصيتك', icon: Shield },
];

function gaugeFillClass(value: number): string {
  if (value >= 75) return 'bg-success';
  if (value >= 45) return 'bg-warning';
  return 'bg-destructive';
}

export default function SimulatorResults({
  answers,
  gauges,
  stats,
  comfortMode = false,
  onRestart,
  headingRef,
}: SimulatorResultsProps): React.ReactElement {
  const [shareOpen, setShareOpen] = useState(false);

  const total = AMAN_SIMULATOR_SCENARIOS.length;
  const answerByScenario = useMemo(
    () => new Map(answers.map((ans) => [ans.scenarioId, ans])),
    [answers],
  );
  const score = useMemo(
    () =>
      AMAN_SIMULATOR_SCENARIOS.filter((scenario) => answerByScenario.get(scenario.id)?.isSafe)
        .length,
    [answerByScenario],
  );
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  const rank = getSimulatorRank(score, total);

  const shareText = useMemo(() => buildSimulatorShareText(score, total), [score, total]);
  const whatsappUrl = useMemo(() => buildWhatsAppShareUrl(shareText), [shareText]);

  const shareTiles = useMemo<AmanScoreTile[]>(
    () =>
      AMAN_SIMULATOR_SCENARIOS.map((scenario) => ({
        id: scenario.id,
        state: answerByScenario.get(scenario.id)?.isSafe ? 'pass' : 'fail',
      })),
    [answerByScenario],
  );

  const shareMetrics = useMemo<[AmanScoreMetric, AmanScoreMetric]>(() => {
    const gaugeEntries = FINAL_GAUGE_ITEMS.map((item) => ({
      label: item.label,
      value: gauges[item.id],
    }));
    const avgGauge = Math.round(
      gaugeEntries.reduce((sum, g) => sum + g.value, 0) / gaugeEntries.length,
    );
    const allPerfect = gaugeEntries.every((g) => g.value >= 100);
    const strongest = [...gaugeEntries].sort((a, b) => b.value - a.value)[0];

    const shieldMetric: AmanScoreMetric = allPerfect
      ? { label: 'حماية الدروع', value: 'كل الدروع', note: '100% حماية كاملة' }
      : { label: 'أقوى درع', value: strongest.label, note: `${strongest.value}% · متوسّط ${avgGauge}%` };

    const hasCommunityAvg =
      stats !== null && stats.average_score !== null && stats.total_runs > 0;
    const contextMetric: AmanScoreMetric = hasCommunityAvg
      ? {
          label: 'متوسّط المشاركين',
          value: `${Number(stats.average_score).toFixed(1)} من ${total}`,
          note: formatArabicCount(stats.total_runs, ARABIC_COUNTS.round),
        }
      : {
          label: 'نسبة الأمان',
          value: `${pct}%`,
          note: formatArabicCount(score, ARABIC_COUNTS.safeSituation),
        };

    return [shieldMetric, contextMetric];
  }, [gauges, pct, score, stats, total]);

  const handleOpenShareCard = () => {
    trackEvent('aman_activity_milestone', {
      section: 'simulator',
      step: 'share',
      score,
    });
    setShareOpen(true);
  };

  const handleCopyResult = () => {
    trackEvent('aman_activity_milestone', {
      section: 'simulator',
      step: 'share',
      score,
    });
    void copyText(shareText, {
      successMessage: 'تم نسخ النتيجة إلى الحافظة',
    });
  };

  return (
    <div className="space-y-6">
      {/* Hero Rank Card */}
      <Card className="border-primary/35 bg-card shadow-sm">
        <CardContent className="space-y-5 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3.5 py-1.5 text-sm font-bold text-primary">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ملخص يوم بلا احتيال</span>
            </div>

            <div className="flex items-center gap-2">
              <span
                dir="ltr"
                className="text-2xl font-extrabold text-foreground tabular-nums"
              >
                {score} / {total}
              </span>
              <Badge
                variant={pct >= 75 ? 'success' : pct >= 50 ? 'default' : 'warning'}
                className="font-bold tabular-nums"
              >
                <bdi dir="ltr">{pct}%</bdi>
              </Badge>
            </div>
          </div>

          <div className="space-y-1.5">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-2xl font-extrabold leading-snug text-foreground focus:outline-none md:text-[28px]"
            >
              {rank.title}
            </h2>
            <p
              className={cn(
                'text-muted-foreground',
                comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed md:text-[15px]',
              )}
            >
              {rank.subtitle}
            </p>
          </div>

          {/* 8-Tile Visual Strip */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-muted-foreground">
              نتيجتك في المواقف الثمانية:
            </p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {AMAN_SIMULATOR_SCENARIOS.map((scenario, idx) => {
                const isSafe = Boolean(answerByScenario.get(scenario.id)?.isSafe);
                return (
                  <div
                    key={scenario.id}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center text-foreground',
                      isSafe
                        ? 'border-success/40 bg-success/10'
                        : 'border-destructive/40 bg-destructive/10',
                    )}
                  >
                    <span dir="ltr" className="text-[11px] font-bold tabular-nums">
                      {idx + 1}
                    </span>
                    {isSafe ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                        <span className="sr-only">موقف آمن</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
                        <span className="sr-only">وقع الفخ</span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Final State of the 3 Gauges */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {FINAL_GAUGE_ITEMS.map((item) => {
              const Icon = item.icon;
              const value = gauges[item.id];
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-border bg-muted/40 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <span
                      dir="ltr"
                      className="text-sm font-extrabold text-foreground tabular-nums"
                    >
                      {value}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`درع ${item.label}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={value}
                    className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className={cn('h-full rounded-full', gaugeFillClass(value))}
                      style={{ width: `${value}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Primary & Secondary Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              onClick={handleOpenShareCard}
              className="min-h-11 flex-1 gap-2 font-bold sm:flex-initial"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>مشاركة بطاقة النتيجة</span>
            </Button>

            <Button asChild variant="outline" className="min-h-11 gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent('aman_activity_milestone', {
                    section: 'simulator',
                    step: 'share',
                    score,
                  })
                }
              >
                <span>مشاركة عبر واتساب</span>
                <ArrowUpLeft className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleCopyResult}
              className="min-h-11 gap-2"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>نسخ النتيجة</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={onRestart}
              className="min-h-11 gap-2 text-muted-foreground"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>العب مجدّداً</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Anonymous Community Comparison */}
      {stats && stats.total_runs > 0 && (
        <Card className="border-border bg-card">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <Users className="h-5 w-5" />
              </span>
              <div className="space-y-0.5">
                <h3 className="text-base font-bold text-foreground">
                  مقارنة مع نتائج المشاركين
                </h3>
                <p className="text-sm text-muted-foreground">
                  مجموع الجولات المكتملة:{' '}
                  <bdi dir="ltr" className="font-bold text-foreground tabular-nums">
                    {stats.total_runs.toLocaleString('en-US')}
                  </bdi>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">نتيجتك</p>
                <p dir="ltr" className="font-extrabold text-primary tabular-nums">
                  {score}/{total}
                </p>
              </div>
              {stats.average_score !== null && (
                <div className="border-s border-border ps-4">
                  <p className="text-xs text-muted-foreground">المتوسط العام</p>
                  <p dir="ltr" className="font-extrabold text-foreground tabular-nums">
                    {Number(stats.average_score).toFixed(1)}/{total}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Full Episode Review Accordion */}
      <section aria-labelledby="simulator-review-heading" className="space-y-3">
        <h3 id="simulator-review-heading" className="text-lg font-bold text-foreground">
          مراجعة المواقف والقواعد الذهبية
        </h3>

        <Accordion type="multiple">
          {AMAN_SIMULATOR_SCENARIOS.map((scenario, idx) => {
            const ans = answerByScenario.get(scenario.id);
            const isSafe = Boolean(ans?.isSafe);

            return (
              <AccordionItem key={scenario.id} value={scenario.id}>
                <AccordionTrigger>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                      isSafe
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive',
                    )}
                  >
                    {isSafe ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="me-1.5 text-muted-foreground tabular-nums">
                      {idx + 1} —
                    </span>
                    {scenario.title}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold text-foreground',
                      isSafe
                        ? 'border-success/35 bg-success/15'
                        : 'border-destructive/35 bg-destructive/15',
                    )}
                  >
                    {isSafe ? 'آمن' : 'فخ'}
                  </span>
                </AccordionTrigger>

                <AccordionContent>
                  <p
                    className={cn(
                      'text-muted-foreground',
                      comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                    )}
                  >
                    {scenario.prompt}
                  </p>

                  <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-foreground">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>القاعدة الذهبية</span>
                    </p>
                    <p className={cn(comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed')}>
                      {scenario.takeaway}
                    </p>
                  </div>

                  {scenario.relatedLink && (
                    <div>
                      <Link
                        href={scenario.relatedLink.href}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <span>{scenario.relatedLink.label}</span>
                        <ArrowUpLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </section>

      {/* Footer Cross-Navigation Card */}
      <Card className="border-border bg-muted/30">
        <CardContent className="space-y-3 p-5">
          <h3 className="text-base font-bold text-foreground">
            أكمل رحلة حمايتك في مركز أمان
          </h3>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <Link
              href="/aman/reels"
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="inline-flex items-center gap-2">
                <Play className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>ريلز الأمان</span>
              </span>
              <ArrowUpLeft className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Link>

            <Link
              href="/aman/checklist"
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="inline-flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>فحص أمانك</span>
              </span>
              <ArrowUpLeft className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Link>

            <Link
              href="/aman/fakenews"
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="inline-flex items-center gap-2">
                <Newspaper className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>هل تميّزها؟</span>
              </span>
              <ArrowUpLeft className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Share Image Dialog */}
      <ShareImageDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        title="مشاركة بطاقة النتيجة"
        description="معاينة بطاقة نتيجتك في محاكي يوم بلا احتيال."
        filename={`syrianzone-aman-simulator-${score}-of-${total}.png`}
        shareTitle={`يوم بلا احتيال — ${rank.title}`}
        shareText={shareText}
        allowFormatToggle
        defaultFormat="story"
        analyticsModule="aman-simulator"
        renderCard={({ themeId, format, cardRef }) => (
          <AmanScoreShareCard
            ref={cardRef}
            canvasId="aman-simulator-card-canvas"
            themeKey={themeId}
            format={format}
            moduleLabel="يوم بلا احتيال"
            shareUrl="syrian.zone/aman/simulator"
            footerLabel={`${total} مواقف يومية`}
            eyebrow="نتيجتي في محاكي يوم بلا احتيال"
            score={score}
            total={total}
            rankTitle={rank.title}
            rankSubtitle={rank.subtitle}
            shields={FINAL_GAUGE_ITEMS.map((item) => ({
              label: item.label,
              value: gauges[item.id],
            }))}
            tiles={shareTiles}
            passLegend="تجنّبت الفخ"
            missLegend="وقع الفخ"
            metrics={shareMetrics}
          />
        )}
      />
    </div>
  );
}
