import React from 'react';
import { Link } from '@inertiajs/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpLeft,
  CheckCircle2,
  Lightbulb,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { getItemTrapPercentage } from '@/Domain/aman/content';
import type {
  AmanSimulatorAnswerRecord,
  AmanSimulatorScenario,
  AmanStats,
} from '@/Domain/aman/types';
import { cn } from '@/Lib/utils';

export interface SimulatorFeedbackProps {
  scenario: AmanSimulatorScenario;
  answer: AmanSimulatorAnswerRecord;
  stats: AmanStats | null;
  index: number;
  total: number;
  comfortMode?: boolean;
  onNext: () => void;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}

export default function SimulatorFeedback({
  scenario,
  answer,
  stats,
  index,
  total,
  comfortMode = false,
  onNext,
  headingRef,
}: SimulatorFeedbackProps): React.ReactElement {
  const isSafe = answer.isSafe;
  const isLastEpisode = index + 1 >= total;

  const selectedChoice =
    scenario.mode === 'action' && answer.choiceId
      ? scenario.choices?.find((choice) => choice.id === answer.choiceId)
      : undefined;

  const redFlagElements =
    scenario.mode === 'red_flags'
      ? (scenario.mockData.mockElements ?? []).filter((el) => el.isRedFlag)
      : [];

  const trapPercentage = getItemTrapPercentage(stats, scenario.id);

  return (
    <div className="space-y-3.5">
      {/* Verdict Card */}
      <Card
        className={cn(
          'border-2',
          isSafe
            ? 'border-success/50 bg-success/5'
            : 'border-warning/60 bg-warning/5',
        )}
      >
        <CardContent className="space-y-3.5 p-4">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                isSafe
                  ? 'bg-success/15 text-success'
                  : 'bg-warning/20 text-warning',
              )}
            >
              {isSafe ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
            </span>

            <div className="min-w-0 space-y-1">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="font-display text-xl font-extrabold leading-snug text-foreground focus:outline-none md:text-2xl"
              >
                {isSafe
                  ? 'تصرّف آمن! حميت هاتفك'
                  : 'وقع الفخ — لكنك الآن تعرف كيف تكشفه'}
              </h2>
              <p className="text-sm font-semibold text-muted-foreground">
                {scenario.title}
              </p>
            </div>
          </div>

          {selectedChoice && (
            <div
              className={cn(
                'rounded-xl border border-border bg-card p-3.5 text-foreground',
                comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
              )}
            >
              <p className="mb-1 text-xs font-bold text-primary">
                نتيجة اختيارك:
              </p>
              <p>{selectedChoice.feedback}</p>
            </div>
          )}

          <p
            className={cn(
              'text-foreground',
              comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed md:text-[15px]',
            )}
          >
            {isSafe ? scenario.safeFeedback : scenario.trappedFeedback}
          </p>

          {/* Red-Flag Recap for Visual Inspection Episodes */}
          {redFlagElements.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <h3 className="text-sm font-bold text-foreground">
                علامات الخطر في هذا الموقف:
              </h3>
              <ul className="space-y-2">
                {redFlagElements.map((flag) => {
                  const spotted = Boolean(answer.foundFlags?.includes(flag.id));
                  return (
                    <li
                      key={flag.id}
                      className="rounded-xl border border-border bg-card p-3"
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground">
                          {flag.label}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-foreground',
                            spotted
                              ? 'border border-success/35 bg-success/15'
                              : 'border border-warning/35 bg-warning/20',
                          )}
                        >
                          {spotted ? (
                            <>
                              <CheckCircle2 className="h-3 w-3 text-success" aria-hidden="true" />
                              <span>اكتشفتها</span>
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-3 w-3 text-warning" aria-hidden="true" />
                              <span>للمراجعة</span>
                            </>
                          )}
                        </span>
                      </div>
                      {flag.flagExplanation && (
                        <p
                          className={cn(
                            'text-muted-foreground',
                            comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed',
                          )}
                        >
                          {flag.flagExplanation}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Golden Rule Takeaway */}
      <Card className="border-primary/35 bg-primary/5">
        <CardContent className="space-y-2 p-4 md:p-5">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-primary">
            <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>القاعدة الذهبية</span>
          </h3>
          <p
            className={cn(
              'font-semibold text-foreground',
              comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed md:text-[15px]',
            )}
          >
            {scenario.takeaway}
          </p>
        </CardContent>
      </Card>

      {/* Anonymous Community Trap Rate + Related Link */}
      {(trapPercentage !== null || scenario.relatedLink) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {trapPercentage !== null && (
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground">
              <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                انطلت هذه الحيلة على{' '}
                <bdi dir="ltr" className="font-extrabold text-primary tabular-nums">
                  {trapPercentage}%
                </bdi>{' '}
                من المشاركين
              </span>
            </div>
          )}

          {scenario.relatedLink && (
            <Link
              href={scenario.relatedLink.href}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span>{scenario.relatedLink.label}</span>
              <ArrowUpLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}

      {/* Next / Finish CTA */}
      <Button
        type="button"
        size="lg"
        onClick={onNext}
        className="min-h-12 w-full gap-2 text-base font-bold"
      >
        <span>{isLastEpisode ? 'عرض نتيجتك النهائية' : 'الموقف التالي'}</span>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
