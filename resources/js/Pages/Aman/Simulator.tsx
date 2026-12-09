import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  Type,
  XCircle,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  fetchAmanStats,
  recordAmanAnswer,
  recordAmanResult,
} from '@/Domain/aman/api';
import {
  AMAN_SIMULATOR_SCENARIOS,
  getAmanSimulatorScenarioById,
  isResumableSimulatorRun,
  readSimulatorRun,
  resolveSimulatorResumeTarget,
} from '@/Domain/aman/simulator';
import { clearSimulatorRun, saveSimulatorRun } from '@/Domain/aman/storage';
import type {
  AmanGaugeId,
  AmanSavedSimulatorRun,
  AmanSimulatorAnswerRecord,
  AmanSimulatorChoice,
  AmanStats,
} from '@/Domain/aman/types';
import MainLayout from '@/Layouts/MainLayout';
import { trackEvent } from '@/Lib/analyticsConsent';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import SimulatorResults from './_components/simulator/SimulatorResults';
import SmartphoneOS, { type RedFlagCompletion } from './_components/simulator/SmartphoneOS';
import { useComfortMode } from './_lib/useComfortMode';

type SimulatorPhase = 'homescreen' | 'app' | 'feedback' | 'results';

interface SimulatorPageProps {
  initialStats?: AmanStats | null;
}

function computeGauges(
  answers: readonly AmanSimulatorAnswerRecord[],
): Record<AmanGaugeId, number> {
  const totals: Record<AmanGaugeId, number> = {
    wallet: 100,
    accounts: 100,
    privacy: 100,
  };

  for (const answer of answers) {
    const scenario = getAmanSimulatorScenarioById(answer.scenarioId);
    if (!scenario) continue;
    totals[scenario.gauge] -= answer.riskImpact;
  }

  return {
    wallet: Math.max(10, Math.min(100, totals.wallet)),
    accounts: Math.max(10, Math.min(100, totals.accounts)),
    privacy: Math.max(10, Math.min(100, totals.privacy)),
  };
}

export default function Simulator({ initialStats = null }: SimulatorPageProps) {
  const { comfortMode, toggleComfortMode } = useComfortMode();
  const [stats, setStats] = useState<AmanStats | null>(initialStats);
  const [phase, setPhase] = useState<SimulatorPhase>('homescreen');
  const [hasStarted, setHasStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AmanSimulatorAnswerRecord[]>([]);
  const [savedRun, setSavedRun] = useState<AmanSavedSimulatorRun | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const submittedRef = useRef(false);
  const playHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const feedbackHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const scenarios = AMAN_SIMULATOR_SCENARIOS;
  const totalEpisodes = scenarios.length;
  const activeScenario = scenarios[currentIndex] ?? scenarios[0];

  useEffect(() => {
    const saved = readSimulatorRun();
    if (isResumableSimulatorRun(saved)) {
      setSavedRun(saved);
    }
  }, []);

  useEffect(() => {
    if (initialStats !== null) return;
    const controller = new AbortController();
    fetchAmanStats(controller.signal)
      .then((fresh) => setStats(fresh))
      .catch(() => {
        /* non-blocking: simulator remains fully usable offline */
      });
    return () => controller.abort();
  }, [initialStats]);

  const gauges = useMemo(() => computeGauges(answers), [answers]);
  const activeAnswer = useMemo(
    () => answers.find((entry) => entry.scenarioId === activeScenario.id),
    [answers, activeScenario.id],
  );

  const focusRefSoon = (ref: React.RefObject<HTMLHeadingElement | null>) => {
    requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll: false });
    });
  };

  const handleRestart = () => {
    clearSimulatorRun();
    submittedRef.current = false;
    setSavedRun(null);
    setAnswers([]);
    setCurrentIndex(0);
    setHasStarted(false);
    setPhase('homescreen');
    setAnnouncement('تمت إعادة الجولة إلى بداية اليوم.');
  };

  const handleRequestRestart = async () => {
    if ((answers.length > 0 || isResumableSimulatorRun(savedRun)) && phase !== 'results') {
      const confirmed = await confirmDialog({
        title: 'إعادة جولة «يوم بلا احتيال»؟',
        description: 'سيتم مسح تقدّمك الحالي في هذه الجولة والبدء من الموقف الأول.',
        confirmText: 'نعم، ابدأ من جديد',
        cancelText: 'إلغاء',
        destructive: true,
      });
      if (!confirmed) return;
      notify.info('تمت إعادة الجولة إلى بداية اليوم.');
    }
    handleRestart();
  };

  const handleOpenActiveApp = () => {
    if (!hasStarted) {
      clearSimulatorRun();
      submittedRef.current = false;
      setSavedRun(null);
      setAnswers([]);
      setCurrentIndex(0);
      setHasStarted(true);
      trackEvent('aman_activity_milestone', { section: 'simulator', step: 'start' });
      setPhase('app');
      setAnnouncement(
        `الموقف 1 من ${totalEpisodes}: ${scenarios[0].title}`,
      );
      focusRefSoon(playHeadingRef);
      return;
    }

    if (activeAnswer) {
      setPhase('feedback');
      setAnnouncement(
        `مراجعة الموقف ${currentIndex + 1} من ${totalEpisodes}: ${activeScenario.title}`,
      );
      focusRefSoon(feedbackHeadingRef);
      return;
    }

    setPhase('app');
    setAnnouncement(
      `الموقف ${currentIndex + 1} من ${totalEpisodes}: ${activeScenario.title}`,
    );
    focusRefSoon(playHeadingRef);
  };

  const handleResumeRun = () => {
    if (!savedRun) return;
    const { index: resumeIndex, phase: resumePhase } = resolveSimulatorResumeTarget(savedRun);

    submittedRef.current = Boolean(savedRun.resultSubmitted);
    setAnswers(savedRun.answers);
    setCurrentIndex(resumeIndex);
    setHasStarted(true);
    setPhase(resumePhase);
    setAnnouncement(
      `استكمال الجولة. الموقف ${resumeIndex + 1} من ${totalEpisodes}: ${scenarios[resumeIndex].title}`,
    );
    focusRefSoon(resumePhase === 'feedback' ? feedbackHeadingRef : playHeadingRef);
  };

  const completeEpisode = (record: AmanSimulatorAnswerRecord) => {
    const existingAnswer = answers.find((entry) => entry.scenarioId === record.scenarioId);
    if (existingAnswer) {
      setPhase('feedback');
      focusRefSoon(feedbackHeadingRef);
      return;
    }

    const nextAnswers = [...answers, record];

    setAnswers(nextAnswers);
    setPhase('feedback');
    saveSimulatorRun({
      currentIndex,
      answers: nextAnswers,
      phase: 'feedback',
      resultSubmitted: submittedRef.current,
    });

    setAnnouncement(
      record.isSafe
        ? 'تصرّف آمن! حميت هاتفك.'
        : 'وقع الفخ — لكنك الآن تعرف كيف تكشفه.',
    );

    trackEvent('aman_activity_milestone', { section: 'simulator', step: 'answer' });

    recordAmanAnswer(record.scenarioId, record.isSafe ? 'safe' : 'trapped')
      .then((fresh) => setStats(fresh))
      .catch(() => {
        /* ignore offline failure */
      });

    focusRefSoon(feedbackHeadingRef);
  };

  const handleSelectActionChoice = (choice: AmanSimulatorChoice) => {
    completeEpisode({
      scenarioId: activeScenario.id,
      isSafe: choice.isSafe,
      riskImpact: choice.riskImpact,
      choiceId: choice.id,
    });
  };

  const handleCompleteRedFlags = (result: RedFlagCompletion) => {
    completeEpisode({
      scenarioId: activeScenario.id,
      isSafe: result.isSafe,
      riskImpact: result.riskImpact,
      foundFlags: result.foundFlags,
    });
  };

  const handleNextEpisode = () => {
    if (currentIndex + 1 < totalEpisodes) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setPhase('homescreen');
      saveSimulatorRun({
        currentIndex: nextIndex,
        answers,
        phase: 'playing',
        resultSubmitted: submittedRef.current,
      });
      setAnnouncement(
        `وصل إشعار جديد (${scenarios[nextIndex].timeLabel}): ${scenarios[nextIndex].title}`,
      );
      return;
    }

    const finalScore = answers.filter((entry) => entry.isSafe).length;
    clearSimulatorRun();
    setSavedRun(null);
    setPhase('results');
    setAnnouncement(
      `اكتملت جولة يوم بلا احتيال! نتيجتك ${finalScore} من ${totalEpisodes}.`,
    );

    if (!submittedRef.current) {
      submittedRef.current = true;
      trackEvent('aman_activity_milestone', {
        section: 'simulator',
        step: 'complete',
        score: finalScore,
      });
      recordAmanResult(finalScore)
        .then((fresh) => setStats(fresh))
        .catch(() => {
          /* ignore offline failure */
        });
    }

    focusRefSoon(resultsHeadingRef);
  };

  const answerMap = useMemo(() => {
    const map = new Map<string, AmanSimulatorAnswerRecord>();
    for (const entry of answers) map.set(entry.scenarioId, entry);
    return map;
  }, [answers]);

  return (
    <MainLayout>
      {/* Full-Viewport Interactive Syrian Smartphone Studio */}
      <div
        className={cn(
          'relative flex h-full w-full items-center justify-center overflow-hidden bg-background text-foreground sm:px-6 sm:py-3',
          comfortMode && 'text-[17px] leading-8',
        )}
      >
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>
        <h1 className="sr-only">يوم بلا احتيال</h1>

        {/* Full-Screen Results View */}
        {phase === 'results' ? (
          <div className="relative z-10 h-full w-full overflow-y-auto px-4 py-6">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Link
                    href="/aman"
                    aria-label="العودة إلى مركز أمان"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-muted"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <p className="font-display text-2xl font-extrabold text-foreground">
                    يوم بلا احتيال
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={comfortMode ? 'secondary' : 'outline'}
                  aria-pressed={comfortMode}
                  onClick={toggleComfortMode}
                  className={cn(
                    'h-9 gap-1.5 bg-card',
                    comfortMode && 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15',
                  )}
                >
                  <Type className="h-4 w-4" aria-hidden="true" />
                  <span>{comfortMode ? 'الوضع المريح' : 'خط كبير'}</span>
                </Button>
              </div>

              <SimulatorResults
                answers={answers}
                gauges={gauges}
                stats={stats}
                comfortMode={comfortMode}
                onRestart={handleRestart}
                headingRef={resultsHeadingRef}
              />
            </div>
          </div>
        ) : (
          /* Full-Screen Phone OS + Minimalist Desktop Day Timeline */
          <div className="relative z-10 flex h-full w-full items-center justify-center gap-8 sm:max-h-[840px]">
            {/* Minimalist Desktop Day Timeline Sidebar (Zero Clutter) */}
            <div className="hidden h-full max-h-[780px] w-[340px] flex-col justify-between rounded-3xl border border-border bg-card/90 p-5 shadow-md backdrop-blur lg:flex">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Link
                      href="/aman"
                      aria-label="العودة إلى مركز أمان"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <p className="font-display text-2xl font-extrabold text-foreground">
                      يوم بلا احتيال
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant={comfortMode ? 'default' : 'outline'}
                      aria-pressed={comfortMode}
                      aria-label="تبديل خط كبير"
                      onClick={toggleComfortMode}
                      className="h-10 w-10 rounded-full"
                    >
                      <Type className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      aria-label="إعادة الجولة"
                      onClick={() => {
                        void handleRequestRestart();
                      }}
                      className="h-10 w-10 rounded-full"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  تفاعل مباشرة مع الهاتف: اضغط على التطبيق الذي يصله إشعار، وقرّر تصرّفك لتحمي
                  محفظتك وحساباتك.
                </p>

                {/* 8-Stop Interactive Day Schedule */}
                <ol className="space-y-1.5" aria-label="جدول مواقف اليوم">
                  {scenarios.map((item, idx) => {
                    const ans = answerMap.get(item.id);
                    const isCurrent = idx === currentIndex;

                    return (
                      <li
                        key={item.id}
                        className={cn(
                          'flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors',
                          isCurrent
                            ? 'border-primary/50 bg-primary/[0.08] font-extrabold text-foreground'
                            : ans
                              ? 'border-border/60 bg-background/60 text-foreground/85'
                              : 'border-transparent text-muted-foreground',
                        )}
                      >
                        <span className="w-16 shrink-0 whitespace-nowrap font-bold tabular-nums">
                          {item.timeLabel}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{item.title}</span>
                        {ans?.isSafe === true ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                        ) : ans?.isSafe === false ? (
                          <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                        ) : isCurrent ? (
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary motion-safe:animate-pulse"
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                الخطوة الحالية:{' '}
                <span className="font-extrabold text-foreground">{activeScenario.title}</span>
              </div>
            </div>

            {/* Center Stage: Full-Screen Interactive Syrian Smartphone OS */}
            <div className="relative h-full w-full sm:w-[430px]">

              <SmartphoneOS
                key={`${activeScenario.id}-${phase}`}
                mode={phase}
                isFirstOpening={!hasStarted && currentIndex === 0}
                scenario={activeScenario}
                index={currentIndex}
                total={totalEpisodes}
                gauges={gauges}
                activeAnswer={activeAnswer}
                stats={stats}
                comfortMode={comfortMode}
                resumableCount={savedRun?.answers.length ?? 0}
                onToggleComfortMode={toggleComfortMode}
                onRequestRestart={() => {
                  void handleRequestRestart();
                }}
                onStartOrOpenActiveApp={handleOpenActiveApp}
                onResumeRun={handleResumeRun}
                onBackToHomescreen={() => setPhase('homescreen')}
                onSelectChoice={handleSelectActionChoice}
                onCompleteRedFlags={handleCompleteRedFlags}
                onNextEpisode={handleNextEpisode}
                onAnnounce={setAnnouncement}
                headingRef={playHeadingRef}
                feedbackHeadingRef={feedbackHeadingRef}
              />
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
