import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Flag,
  Globe2,
  HelpCircle,
  Home,
  Lightbulb,
  Link2,
  MapPin,
  Play,
  RefreshCw,
  Share2,
  SkipForward,
  Sparkles,
  Trophy,
  Unlink2,
  Waves,
  XCircle,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import { Label } from '@/Components/ui/label';
import { Switch } from '@/Components/ui/switch';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import GameMenu from '../GameMenu';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';
import {
  DIFFICULTY_CONFIG,
  DIFFICULTY_LIST,
  applyGiveUp,
  applyGuess,
  applyHint,
  createRound,
  isHintAvailable,
} from '../../_lib/jisr/engine';
import {
  ENTITY_BY_ID,
  START_ID,
  TARGETS,
  computeConnectivity,
  getSampleOptimalPath,
} from '../../_lib/jisr/graph';
import {
  createDefaultPrefs,
  createEmptyStats,
  readActiveView,
  readPrefs,
  readSavedRound,
  readStats,
  recordCompletedRound,
  rememberTargetSeen,
  writeActiveView,
  writePrefs,
  writeSavedRound,
} from '../../_lib/jisr/storage';
import type {
  Classification,
  Difficulty,
  JisrPrefs,
  JisrStats,
  MapMode,
  RouteTour,
  RoundState,
} from '../../_lib/jisr/types';
import CountryFlag from './CountryFlag';
import CountrySearchBox from './CountrySearchBox';
import JisrLobby from './JisrLobby';
import JisrMapPanel from './JisrMapPanel';
import { useJisrMapPalette } from './mapPalette';

const TOTAL_TARGETS = Object.keys(TARGETS).length;

function classificationMeta(cls: Classification): {
  label: string;
  chipClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  if (cls === 'optimal') {
    return {
      label: 'مسار مثالي',
      chipClass: 'border-success/40 bg-success/15 text-foreground',
      Icon: CheckCircle2,
    };
  }
  if (cls === 'alternative') {
    return {
      label: 'مسار بديل',
      chipClass: 'border-warning/40 bg-warning/15 text-foreground',
      Icon: Link2,
    };
  }
  return {
    label: 'بعيد عن المسار',
    chipClass: 'border-destructive/40 bg-destructive/15 text-foreground',
    Icon: XCircle,
  };
}

export function JisrRules() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-3.5">
        <div className="mb-2 flex items-center gap-2 text-xs font-extrabold text-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1">
            <CountryFlag code={START_ID} size="sm" />
            <span>سوريا</span>
          </span>
          <svg
            aria-hidden="true"
            width="28"
            height="12"
            viewBox="0 0 28 12"
            fill="none"
            className="shrink-0 text-primary"
          >
            <path
              d="M26 6H2M7 2L2 6L7 10"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-primary">
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>الوجهة المستهدفة</span>
          </span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          في <strong className="text-foreground">جسر</strong>، تنطلق دائماً من{' '}
          <strong className="text-foreground">سوريا</strong> لبناء مسار جغرافي متصل إلى الدولة
          المستهدفة عبر الحدود البرية والجسور البحرية المعتمدة.
        </p>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-extrabold text-foreground">طريقة اللعب</h3>
        <div className="space-y-2">
          <div className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              1
            </span>
            <p className="text-xs text-muted-foreground">
              اختر مستوى الصعوبة ثم اكتب أسماء الدول بالعربية أو الإنجليزية في مربع البحث واختر من الاقتراحات.
            </p>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              2
            </span>
            <p className="text-xs text-muted-foreground">
              لا يُشترط التخمين بالترتيب؛ يمكنك بناء أجزاء متفرقة من المسار ثم وصلها ببعضها لاحقاً.
            </p>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              3
            </span>
            <p className="text-xs text-muted-foreground">
              تنتهي الجولة فور تشكّل اتصال كامل من سوريا إلى الوجهة، دون وقت محدد أو خسارة إجبارية.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-xs font-extrabold text-foreground">الألوان وحالة الاتصال</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-success/40 bg-success/10 p-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
              <span>مسار مثالي</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">ضمن أقصر مسار · دون خصم</p>
          </div>
          <div className="rounded-xl border border-warning/40 bg-warning/10 p-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span>مسار بديل</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">مفيد لكنه أطول · خصم بسيط</p>
          </div>
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
              <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
              <span>غير ذي صلة</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">بعيد أو طريق مسدود · خصم أكبر</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5 text-xs">
            <span className="h-4 w-6 shrink-0 rounded-xs border border-success bg-success/80" aria-hidden="true" />
            <div>
              <div className="font-bold text-foreground">تعبئة صلبة</div>
              <div className="text-[11px] text-muted-foreground">مرتبطة بسوريا الآن</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5 text-xs">
            <span
              className="h-4 w-6 shrink-0 rounded-xs border border-dashed border-warning bg-warning/20"
              aria-hidden="true"
            />
            <div>
              <div className="font-bold text-foreground">تخطيط متقطع</div>
              <div className="text-[11px] text-muted-foreground">غير مرتبطة بسوريا بعد</div>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border/70 bg-muted/25 p-3">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
          <Waves className="h-4 w-4 text-info" aria-hidden="true" />
          <span>الجسور البحرية</span>
        </div>
        <p className="text-xs text-muted-foreground">
          تربط الجزر والقارات المنعزلة وتظهر منذ بداية الجولة في كل المستويات:
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-muted-foreground">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-info" aria-hidden="true" />
            <span>متاح للعبور</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning/10 px-2 py-1 text-foreground">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-warning" aria-hidden="true" />
            <span>اكتُشف أحد طرفيه</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-success/40 bg-success/10 px-2 py-1 text-foreground">
            <span className="h-0.5 w-4 rounded-full bg-success" aria-hidden="true" />
            <span>جسر مكتمل</span>
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
          <Trophy className="h-4 w-4 text-warning" aria-hidden="true" />
          <span>النقاط والمستويات</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {DIFFICULTY_LIST.map((d) => {
            const cfg = DIFFICULTY_CONFIG[d];
            return (
              <div key={d} className="rounded-xl border border-border bg-card p-2.5">
                <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-foreground">
                  <span>{cfg.labelAr}</span>
                  <span dir="ltr" className="text-[11px] text-primary">
                    ×{cfg.multiplier}
                  </span>
                </div>
                <div dir="ltr" className="mt-1 text-base font-extrabold tabular-nums text-foreground">
                  {cfg.baseScore}
                </div>
                <div className="text-[10px] text-success font-semibold">
                  مثالي <span dir="ltr">+{cfg.perfectBonus}</span>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">
          تُمنح مكافأة <strong className="text-foreground">الجسر المثالي</strong> عند الوصول بأقل عدد
          ممكن من التخمينات دون أخطاء أو مساعدات.
        </p>
      </div>

      <div className="space-y-2 border-t border-border/70 pt-3">
        <div className="flex items-start gap-2 text-xs text-muted-foreground">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p>
            <strong className="text-foreground">التلميح:</strong> متاح طوال الجولة ويكشف دولة من المسار المثالي.
            كل تلميح يخصم {DIFFICULTY_CONFIG.easy.hintPenalty} نقطة في السهل،
            و{DIFFICULTY_CONFIG.medium.hintPenalty} نقطة في المتوسط،
            و{DIFFICULTY_CONFIG.hard.hintPenalty} نقطة في الصعب.
          </p>
        </div>
        <div className="flex items-start gap-2 text-xs text-muted-foreground">
          <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>
            <strong className="text-foreground">الأقاليم التابعة:</strong> مثل غرينلاند وهونغ كونغ وماكاو
            وغويانا الفرنسية قابلة للبحث والاستخدام، لكنها لا تُختار كوجهات مستهدفة.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          بيانات الخريطة من{' '}
          <a
            href="https://www.naturalearthdata.com/about/terms-of-use/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground underline underline-offset-2"
          >
            Natural Earth
          </a>
          {' '}في الملك العام، ومعدّلة لأغراض اللعبة.{' '}
          <Link href="/about" className="text-foreground underline underline-offset-2">
            حقوق الموارد والتراخيص
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function JisrGame() {
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<'lobby' | 'play'>('lobby');
  const [prefs, setPrefs] = useState<JisrPrefs>(createDefaultPrefs);
  const mapPalette = useJisrMapPalette(prefs.colorBlindMode);
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty>('easy');
  const [stats, setStats] = useState<JisrStats>(createEmptyStats);
  const [round, setRound] = useState<RoundState | null>(null);

  const [newRoundOpen, setNewRoundOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [ShareDialog, setShareDialog] = useState<typeof import('./JisrShareCard').default | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [showOptimalSample, setShowOptimalSample] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [routeTour, setRouteTour] = useState<RouteTour | null>(null);
  const openSummaryAfterTourRef = useRef(false);
  const summaryTimerRef = useRef<number | null>(null);
  const shareRequestSeqRef = useRef(0);

  const cancelPendingSummary = useCallback(() => {
    if (summaryTimerRef.current !== null) {
      window.clearTimeout(summaryTimerRef.current);
      summaryTimerRef.current = null;
    }
  }, []);

  const scheduleSummaryOpen = useCallback(
    (delayMs: number) => {
      cancelPendingSummary();
      summaryTimerRef.current = window.setTimeout(() => {
        summaryTimerRef.current = null;
        setSummaryOpen(true);
      }, delayMs);
    },
    [cancelPendingSummary],
  );

  useEffect(() => {
    return () => {
      cancelPendingSummary();
      shareRequestSeqRef.current += 1;
    };
  }, [cancelPendingSummary]);

  const [lastFocusedEntityId, setLastFocusedEntityId] = useState<string | null>(null);
  const [justConnectedIds, setJustConnectedIds] = useState<string[]>([]);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    key: number;
    text: string;
    tone: 'optimal' | 'alternative' | 'unrelated' | 'merged' | 'win';
  } | null>(null);
  const feedbackSeq = useRef(0);

  const pushFeedback = useCallback(
    (text: string, tone: 'optimal' | 'alternative' | 'unrelated' | 'merged' | 'win') => {
      feedbackSeq.current += 1;
      setFeedbackBanner({ key: feedbackSeq.current, text, tone });
    },
    [],
  );

  // Read saved progress after mount so the server and first client render match.
  useEffect(() => {
    const loadedPrefs = readPrefs();
    const loadedStats = readStats();
    const saved = readSavedRound();
    const savedView = readActiveView();
    setPrefs(loadedPrefs);
    setSelectedDifficulty(loadedPrefs.difficulty);
    setStats(loadedStats);
    setRound(saved);

    if (saved && !saved.won && !saved.gaveUp && savedView === 'play') {
      setView('play');
    } else {
      setView('lobby');
      if (savedView === 'play') writeActiveView('lobby');
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!feedbackBanner) return;
    const timer = window.setTimeout(() => setFeedbackBanner(null), 2600);
    return () => window.clearTimeout(timer);
  }, [feedbackBanner]);

  const startRouteTour = useCallback(
    (path: readonly string[], mode: 'win' | 'surrender', openSummaryWhenDone: boolean) => {
      if (path.length === 0) return;
      cancelPendingSummary();
      setSummaryOpen(false);
      setTrayOpen(false);
      setLegendOpen(false);

      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (reducedMotion) {
        openSummaryAfterTourRef.current = false;
        setRouteTour({ path, stepIndex: path.length - 1, mode, active: false });
        if (openSummaryWhenDone) setSummaryOpen(true);
        return;
      }

      openSummaryAfterTourRef.current = openSummaryWhenDone;
      setRouteTour({ path, stepIndex: 0, mode, active: true });
    },
    [cancelPendingSummary],
  );

  const skipRouteTour = useCallback(() => {
    setRouteTour((prev) =>
      prev ? { ...prev, stepIndex: prev.path.length - 1, active: false } : null,
    );
    if (openSummaryAfterTourRef.current) {
      openSummaryAfterTourRef.current = false;
      scheduleSummaryOpen(250);
    }
  }, [scheduleSummaryOpen]);

  useEffect(() => {
    if (!routeTour || !routeTour.active) return;

    const isLast = routeTour.stepIndex >= routeTour.path.length - 1;
    const stepMs =
      routeTour.stepIndex === 0
        ? 720
        : isLast
          ? 850
          : routeTour.path.length >= 8
            ? 460
            : 600;

    const timer = window.setTimeout(() => {
      if (!isLast) {
        setRouteTour((prev) =>
          prev && prev.active ? { ...prev, stepIndex: prev.stepIndex + 1 } : prev,
        );
      } else {
        setRouteTour((prev) => (prev ? { ...prev, active: false } : null));
        if (openSummaryAfterTourRef.current) {
          openSummaryAfterTourRef.current = false;
          scheduleSummaryOpen(700);
        }
      }
    }, stepMs);

    return () => window.clearTimeout(timer);
  }, [routeTour, scheduleSummaryOpen]);

  const startNewRound = useCallback((difficulty: Difficulty) => {
    cancelPendingSummary();
    shareRequestSeqRef.current += 1;
    const nextPrefs = writePrefs({ difficulty });
    setPrefs(nextPrefs);
    setSelectedDifficulty(difficulty);
    const currentStats = readStats();
    const fresh = createRound(
      difficulty,
      undefined,
      currentStats.recentTargets[difficulty],
    );
    setRound(fresh);
    writeSavedRound(fresh);
    setStats(rememberTargetSeen(difficulty, fresh.targetId));
    setLastFocusedEntityId(null);
    setJustConnectedIds([]);
    setShowOptimalSample(false);
    setSummaryOpen(false);
    setShareDialog(null);
    setShareLoading(false);
    setNewRoundOpen(false);
    setFeedbackBanner(null);
    setRouteTour(null);
    openSummaryAfterTourRef.current = false;
    writeActiveView('play');
    setView('play');
  }, [cancelPendingSummary]);

  const requestNewRound = useCallback(async (difficulty: Difficulty) => {
    setNewRoundOpen(false);
    if (round && !round.won && !round.gaveUp) {
      const confirmed = await confirmDialog({
        title: 'استبدال الجولة الحالية؟',
        description: 'سيُحذف تقدم الجولة الحالية عند بدء جولة جديدة.',
        confirmText: 'ابدأ جولة جديدة',
        cancelText: 'احتفظ بالجولة',
        destructive: true,
      });
      if (!confirmed) return;
    }
    startNewRound(difficulty);
  }, [round, startNewRound]);

  const handleResumeRound = useCallback(() => {
    if (!round || round.won || round.gaveUp) return;
    cancelPendingSummary();
    shareRequestSeqRef.current += 1;
    setShareDialog(null);
    setShareLoading(false);
    setLastFocusedEntityId(null);
    setJustConnectedIds([]);
    setFeedbackBanner(null);
    setRouteTour(null);
    openSummaryAfterTourRef.current = false;
    writeActiveView('play');
    setView('play');
  }, [round, cancelPendingSummary]);

  const handleReturnToLobby = useCallback(() => {
    cancelPendingSummary();
    shareRequestSeqRef.current += 1;
    setSummaryOpen(false);
    setShareDialog(null);
    setShareLoading(false);
    setNewRoundOpen(false);
    setTrayOpen(false);
    setLegendOpen(false);
    setRouteTour(null);
    openSummaryAfterTourRef.current = false;
    writeActiveView('lobby');
    setView('lobby');
  }, [cancelPendingSummary]);

  const handleMapModeChange = useCallback((mode: MapMode) => {
    setPrefs(writePrefs({ mapMode: mode }));
  }, []);

  const handleColorBlindChange = useCallback((enabled: boolean) => {
    setPrefs(writePrefs({ colorBlindMode: enabled }));
  }, []);

  const handleGuessSubmit = useCallback(
    (entityId: string) => {
      if (!round) return;
      const outcome = applyGuess(round, entityId, false);
      if (!outcome.accepted) {
        if (outcome.reason === 'duplicate') {
          const ent = ENTITY_BY_ID.get(entityId);
          if (ent) {
            setLastFocusedEntityId(entityId);
            notify.info(`«${ent.nameAr}» مكتشفة مسبقاً`);
          }
        }
        return;
      }

      const nextRound = outcome.round;
      setRound(nextRound);
      writeSavedRound(nextRound);
      setLastFocusedEntityId(entityId);
      setJustConnectedIds(outcome.newlyConnected);

      const ent = ENTITY_BY_ID.get(entityId);
      const entName = ent?.nameAr ?? entityId;

      if (nextRound.won) {
        const updatedStats = recordCompletedRound(nextRound);
        setStats(updatedStats);
        pushFeedback(
          nextRound.perfectBridge ? 'جسر مثالي! اكتمل المسار بأعلى كفاءة' : 'اكتمل الجسر بنجاح!',
          'win',
        );
        if (nextRound.winningPath) {
          startRouteTour(nextRound.winningPath, 'win', true);
        } else {
          scheduleSummaryOpen(650);
        }
        return;
      }

      if (outcome.mergedCluster) {
        pushFeedback(`تم وصل «${entName}» ودمج المسارات المتفرقة بسوريا!`, 'merged');
      } else if (outcome.guess?.classification === 'optimal') {
        pushFeedback(`✓ «${entName}» ضمن المسار المثالي`, 'optimal');
      } else if (outcome.guess?.classification === 'alternative') {
        pushFeedback(`«${entName}» مسار بديل (−${outcome.guess.penalty})`, 'alternative');
      } else if (outcome.guess) {
        pushFeedback(`«${entName}» بعيدة عن المسار (−${outcome.guess.penalty})`, 'unrelated');
      }
    },
    [round, pushFeedback, startRouteTour, scheduleSummaryOpen],
  );

  const handleUseHint = useCallback(() => {
    if (!round || !isHintAvailable(round)) return;
    const outcome = applyHint(round);
    if (!outcome.accepted || !outcome.guess) return;

    const nextRound = outcome.round;
    setRound(nextRound);
    writeSavedRound(nextRound);
    setLastFocusedEntityId(outcome.guess.id);
    setJustConnectedIds(outcome.newlyConnected);

    const ent = ENTITY_BY_ID.get(outcome.guess.id);
    const entName = ent?.nameAr ?? outcome.guess.id;

    if (nextRound.won) {
      const updatedStats = recordCompletedRound(nextRound);
      setStats(updatedStats);
      pushFeedback(`كشفت المساعدة «${entName}» واكتمل الجسر!`, 'win');
      if (nextRound.winningPath) {
        startRouteTour(nextRound.winningPath, 'win', true);
      } else {
        scheduleSummaryOpen(650);
      }
    } else {
      pushFeedback(`مساعدة: تم كشف «${entName}» ضمن المسار المثالي`, 'optimal');
    }
  }, [round, pushFeedback, startRouteTour, scheduleSummaryOpen]);

  const handleGiveUp = useCallback(async () => {
    if (!round || round.won || round.gaveUp) return;
    const ok = await confirmDialog({
      title: 'الاستسلام وكشف المسار؟',
      description:
        'سيتم إنهاء الجولة الحالية دون نقاط، وسيكشف النظام موقع الدولة المستهدفة وأقصر مسار إليها بدءاً من سوريا.',
      confirmText: 'استسلام وكشف المسار',
      cancelText: 'متابعة اللعب',
      destructive: true,
    });
    if (!ok) return;

    const nextRound = applyGiveUp(round);
    setRound(nextRound);
    writeSavedRound(nextRound);
    setLastFocusedEntityId(null);
    setJustConnectedIds([]);
    pushFeedback('جارٍ كشف المسار من سوريا إلى الوجهة…', 'alternative');
    if (nextRound.revealedPath) {
      startRouteTour(nextRound.revealedPath, 'surrender', true);
    } else {
      setSummaryOpen(true);
    }
  }, [round, pushFeedback, startRouteTour]);

  const handleReplayRoute = useCallback(() => {
    if (!round) return;
    const path = round.won ? round.winningPath : round.revealedPath;
    if (!path || path.length === 0) return;
    startRouteTour(path, round.won ? 'win' : 'surrender', false);
  }, [round, startRouteTour]);

  const guessedIds = useMemo(
    () => new Set(round?.guesses.map((g) => g.id) ?? []),
    [round],
  );

  const connectivity = useMemo(
    () =>
      round
        ? computeConnectivity(
            round.guesses.map((g) => g.id),
            round.targetId,
          )
        : null,
    [round],
  );

  const optimalSamplePath = useMemo(
    () => (round?.won ? getSampleOptimalPath(round.targetId) : []),
    [round?.won, round?.targetId],
  );

  if (!hydrated || view === 'lobby' || !round || !connectivity) {
    return (
      <JisrLobby
        selectedDifficulty={selectedDifficulty}
        onStartRound={requestNewRound}
        savedActiveRound={round && !round.won && !round.gaveUp ? round : null}
        onResumeRound={handleResumeRound}
        stats={stats}
        prefs={prefs}
        onMapModeChange={handleMapModeChange}
        onColorBlindChange={handleColorBlindChange}
      />
    );
  }

  const targetEntity = ENTITY_BY_ID.get(round.targetId);
  if (!targetEntity) return null;

  const targetMeta = TARGETS[round.targetId];
  const diffCfg = DIFFICULTY_CONFIG[round.difficulty];
  const roundEnded = round.won || round.gaveUp;
  const hintCost = Math.min(round.score, diffCfg.hintPenalty);
  const optimalMinGuesses = targetMeta ? Math.max(1, targetMeta.optimalAll - 1) : 1;
  const activeRoutePath = round.won ? round.winningPath : round.revealedPath;

  return (
    <div className="jisr-stage flex flex-col gap-3 pb-6">
      <HeaderPortal>
        <HeaderButton icon={Home} onClick={handleReturnToLobby}>
          القائمة
        </HeaderButton>
        <HeaderButton icon={RefreshCw} onClick={() => setNewRoundOpen(true)}>
          جولة جديدة
        </HeaderButton>
      </HeaderPortal>

      <GameMenu
        stats={
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="text-xs text-muted-foreground">الرصيد التراكمي</div>
                <div dir="ltr" className="mt-1 text-xl font-extrabold tabular-nums text-primary">
                  {stats.totalPoints.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="text-xs text-muted-foreground">الجولات المكتملة</div>
                <div dir="ltr" className="mt-1 text-xl font-extrabold tabular-nums text-foreground">
                  {stats.roundsCompleted}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="text-xs text-muted-foreground">جسور مثالية</div>
                <div dir="ltr" className="mt-1 text-xl font-extrabold tabular-nums text-success">
                  {stats.perfectBridges}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>الدول التي وصلت إليها</span>
                <span dir="ltr" className="tabular-nums text-primary">
                  {stats.reachedTargets.length} / {TOTAL_TARGETS}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((stats.reachedTargets.length / TOTAL_TARGETS) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-muted-foreground">التقدّم حسب مستوى الصعوبة</h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                {DIFFICULTY_LIST.map((d) => {
                  const cfg = DIFFICULTY_CONFIG[d];
                  return (
                    <div key={d} className="rounded-xl border border-border bg-card p-2.5">
                      <div className="text-xs font-bold text-foreground">{cfg.labelAr}</div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        أفضل نتيجة:{' '}
                        <span dir="ltr" className="font-bold tabular-nums text-foreground">
                          {stats.bestScoreByDifficulty[d]}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        جولات:{' '}
                        <span dir="ltr" className="font-bold tabular-nums text-foreground">
                          {stats.completedByDifficulty[d]}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        }
        options={
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-muted-foreground">
                تغيير مستوى الصعوبة (يبدأ جولة جديدة)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY_LIST.map((d) => {
                  const cfg = DIFFICULTY_CONFIG[d];
                  const active = round.difficulty === d;
                  return (
                    <Button
                      key={d}
                      type="button"
                      variant={active ? 'default' : 'outline'}
                      className="h-auto flex-col gap-0.5 py-2.5"
                      onClick={() => void requestNewRound(d)}
                    >
                      <span className="text-xs font-bold">{cfg.labelAr}</span>
                      <span dir="ltr" className="text-[11px] opacity-80">
                        ×{cfg.multiplier}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="space-y-0.5">
                <Label htmlFor="jisr-colorblind" className="text-sm font-bold">
                  ألوان مهيأة لعمى الألوان
                </Label>
                <p className="text-xs text-muted-foreground">
                  يستبدل الأخضر والأحمر بلوحة أزرق وكهرماني ووردي عالية التباين.
                </p>
              </div>
              <Switch
                id="jisr-colorblind"
                checked={prefs.colorBlindMode}
                onCheckedChange={handleColorBlindChange}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="space-y-0.5">
                <Label htmlFor="jisr-globe-pref" className="text-sm font-bold">
                  العرض الكروي ثلاثي الأبعاد (<span dir="ltr">3D</span>)
                </Label>
                <p className="text-xs text-muted-foreground">
                  الوضع المسطّح أسرع على الأجهزة المتواضعة، ويمكنك التبديل في أي وقت.
                </p>
              </div>
              <Switch
                id="jisr-globe-pref"
                checked={prefs.mapMode === '3d'}
                onCheckedChange={(checked) => handleMapModeChange(checked ? '3d' : '2d')}
              />
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 gap-2"
                onClick={() => void requestNewRound(round.difficulty)}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                جولة جديدة
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="gap-2"
                onClick={handleReturnToLobby}
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                القائمة
              </Button>
            </div>
          </div>
        }
      />

      <section
        aria-label="شريط الجولة والبحث"
        className="flex flex-col gap-2 rounded-2xl border border-border/80 bg-card p-2.5 shadow-xs lg:flex-row lg:items-center lg:gap-2.5"
      >
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <div className="flex h-11 min-w-0 items-center justify-center gap-2.5 rounded-xl border border-border/80 bg-background/80 px-3.5 max-sm:w-full">
            <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-foreground">
              <CountryFlag code={START_ID} size="sm" />
              <span>سوريا</span>
            </span>
            <svg
              aria-hidden="true"
              width="24"
              height="12"
              viewBox="0 0 24 12"
              fill="none"
              className="shrink-0 text-primary"
            >
              <path
                d="M22 6H2M7 2L2 6L7 10"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-extrabold text-primary">
              <CountryFlag code={targetEntity.id} size="sm" />
              <span className="truncate">{targetEntity.nameAr}</span>
            </span>
          </div>

          <div
            className="flex h-11 items-center overflow-hidden rounded-xl border border-border/80 bg-background/80 max-sm:w-full"
            aria-label={`المستوى ${diffCfg.labelAr}، نقاط الجولة ${round.score}، وعدد التخمينات ${round.guesses.length}`}
          >
            <button
              type="button"
              onClick={() => setNewRoundOpen(true)}
              className="inline-flex h-full items-center gap-1.5 px-3 text-xs font-bold text-foreground transition-colors hover:bg-accent/70"
              title="تغيير مستوى الصعوبة"
            >
              <span>{diffCfg.labelAr}</span>
              <span
                dir="ltr"
                className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums text-primary"
              >
                ×{diffCfg.multiplier}
              </span>
            </button>

            <span className="h-5 w-px shrink-0 bg-border/80" aria-hidden="true" />

            <div className="flex h-full flex-1 items-center justify-center gap-1.5 px-3 text-xs sm:flex-initial">
              <span className="text-muted-foreground">النقاط</span>
              <span
                dir="ltr"
                className={cn(
                  'text-sm font-extrabold tabular-nums',
                  round.score > 0 ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {round.score}
              </span>
            </div>

            <span className="h-5 w-px shrink-0 bg-border/80" aria-hidden="true" />

            <div className="flex h-full flex-1 items-center justify-center gap-1.5 px-3 text-xs sm:flex-initial">
              <span className="text-muted-foreground">التخمينات</span>
              <span dir="ltr" className="text-sm font-extrabold tabular-nums text-foreground">
                {round.guesses.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <CountrySearchBox
            targetId={round.targetId}
            guessedIds={guessedIds}
            disabled={roundEnded}
            disabledPlaceholder={round.gaveUp ? 'انتهت الجولة بالاستسلام' : 'اكتمل الجسر!'}
            onSelect={handleGuessSubmit}
            className="min-w-0 flex-1"
          />

          {!roundEnded && (
            <Button
              type="button"
              variant="secondary"
              onClick={handleUseHint}
              className="h-11 shrink-0 gap-1.5 rounded-xl border border-warning/40 bg-warning/15 px-3 text-xs font-bold text-foreground hover:bg-warning/25"
              aria-label={`تلميح، خصم ${hintCost} نقطة`}
              title={`كشف دولة من المسار المثالي (خصم ${hintCost} نقطة)`}
            >
              <Lightbulb className="h-4 w-4 text-warning" aria-hidden="true" />
              <span>تلميح</span>
              <span dir="ltr" className="hidden text-[11px] text-muted-foreground sm:inline">
                {hintCost > 0 ? `−${hintCost}` : '0'}
              </span>
            </Button>
          )}

          {!roundEnded && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleGiveUp()}
              className="h-11 shrink-0 gap-1.5 rounded-xl border-destructive/35 px-3 text-xs font-bold text-destructive hover:bg-destructive/10 hover:text-destructive"
              title="الاستسلام وكشف المسار دون نقاط"
            >
              <Flag className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">استسلام</span>
            </Button>
          )}

          {roundEnded && (
            <div className="flex shrink-0 items-center gap-1.5">
              {activeRoutePath && !routeTour?.active && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReplayRoute}
                  className="h-11 gap-1.5 rounded-xl px-3 text-xs font-bold"
                  title="إعادة عرض أنميشن المسار من سوريا"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="hidden sm:inline">إعادة العرض</span>
                </Button>
              )}
              <Button
                type="button"
                onClick={() => setSummaryOpen(true)}
                className="h-11 gap-1.5 rounded-xl px-3.5 text-xs font-bold"
              >
                {round.won ? (
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Flag className="h-4 w-4" aria-hidden="true" />
                )}
                <span>النتيجة</span>
              </Button>
            </div>
          )}
        </div>
      </section>

      <div className="relative h-[calc(100svh-16.5rem)] min-h-[430px] max-h-[700px] w-full overflow-hidden rounded-3xl border border-border/80 bg-card shadow-md">
        <JisrMapPanel
          round={round}
          connectivity={connectivity}
          mapMode={prefs.mapMode}
          onMapModeChange={handleMapModeChange}
          colorBlindMode={prefs.colorBlindMode}
          lastFocusedEntityId={lastFocusedEntityId}
          justConnectedIds={justConnectedIds}
          routeTour={routeTour}
        />

        {round.difficulty === 'hard' && !roundEnded && (
          <div className="pointer-events-none absolute top-3 start-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] font-bold text-muted-foreground shadow-xs backdrop-blur-sm">
            <Eye className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>الحدود والوجهة مخفية · الجسور البحرية ظاهرة</span>
          </div>
        )}

        {routeTour?.active && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto absolute inset-x-0 top-3 z-20 mx-auto flex w-fit max-w-[92%] items-center gap-2 rounded-full border border-primary/40 bg-card/95 px-3.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md"
          >
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <CountryFlag code={routeTour.path[routeTour.stepIndex] ?? START_ID} size="sm" />
              <span className="truncate">
                {ENTITY_BY_ID.get(routeTour.path[routeTour.stepIndex] ?? START_ID)?.nameAr ?? ''}
              </span>
            </span>
            <span dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              {routeTour.stepIndex + 1} / {routeTour.path.length}
            </span>
            <button
              type="button"
              onClick={skipRouteTour}
              className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary transition-colors hover:bg-primary/20"
            >
              <SkipForward className="h-3 w-3" aria-hidden="true" />
              <span>تخطي</span>
            </button>
          </div>
        )}

        {feedbackBanner && !routeTour?.active && (
          <div
            key={feedbackBanner.key}
            role="status"
            aria-live="polite"
            className={cn(
              'jisr-toast-pop pointer-events-none absolute inset-x-0 top-3 z-20 mx-auto w-fit max-w-[92%] rounded-full border px-4 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md',
              feedbackBanner.tone === 'optimal' && 'border-success/50 bg-card/95 text-success',
              feedbackBanner.tone === 'alternative' && 'border-warning/50 bg-card/95 text-warning',
              feedbackBanner.tone === 'unrelated' && 'border-destructive/50 bg-card/95 text-destructive',
              feedbackBanner.tone === 'merged' && 'border-primary/60 bg-primary text-primary-foreground',
              feedbackBanner.tone === 'win' && 'border-success bg-success text-success-foreground',
            )}
          >
            {feedbackBanner.text}
          </div>
        )}

        <div className="pointer-events-auto absolute bottom-3 start-3 z-10 flex max-w-[calc(100%-9.5rem)] flex-col items-start gap-2">
          {legendOpen && (
            <div className="w-64 rounded-xl border border-border/80 bg-card/95 p-3 text-xs shadow-lg backdrop-blur-sm">
              <div className="mb-2 font-bold text-foreground">دليل الخريطة</div>
              <div className="space-y-1.5 text-[11px] text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-xs"
                    style={{ backgroundColor: mapPalette.optimalFill }}
                    aria-hidden="true"
                  />
                  <span>مسار مثالي (0 خصم)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-xs"
                    style={{ backgroundColor: mapPalette.alternativeFill }}
                    aria-hidden="true"
                  />
                  <span>مسار بديل (−{diffCfg.yellowPenalty})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-xs"
                    style={{ backgroundColor: mapPalette.unrelatedFill }}
                    aria-hidden="true"
                  />
                  <span>غير ذي صلة (−{diffCfg.redPenalty})</span>
                </div>
                <div className="mt-1.5 border-t border-border/60 pt-1.5">
                  <span className="font-semibold text-foreground">تعبئة صلبة</span> = متصلة بسوريا ·{' '}
                  <span className="font-semibold text-foreground">تخطيط متقطع</span> = غير متصلة بعد
                </div>
                <div>
                  <span className="font-semibold text-foreground">الأقواس المضيئة فوق البحر</span> = جسور بحرية (تتوقد عند اكتشاف طرفيها)
                </div>
              </div>
            </div>
          )}

          {trayOpen && round.guesses.length > 0 && (
            <div className="max-h-52 w-72 overflow-y-auto rounded-xl border border-border/80 bg-card/95 p-2 shadow-lg backdrop-blur-sm sm:w-80">
              <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-bold text-muted-foreground">
                <span>الدول المكتشفة ({round.guesses.length})</span>
                <span>متصلة: {connectivity.connectedToSyria.size - 1}</span>
              </div>
              <div className="space-y-1">
                {[...round.guesses].reverse().map((g) => {
                  const ent = ENTITY_BY_ID.get(g.id);
                  const meta = classificationMeta(g.classification);
                  const isConnected = connectivity.connectedToSyria.has(g.id);
                  const ClsIcon = meta.Icon;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setLastFocusedEntityId(g.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-start text-xs transition-colors hover:bg-accent/60',
                        meta.chipClass,
                        !isConnected && 'border-dashed opacity-85',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <CountryFlag code={g.id} size="sm" />
                        <span className="truncate font-bold">{ent?.nameAr ?? g.id}</span>
                        {g.viaHint && (
                          <Lightbulb className="h-3 w-3 shrink-0 text-warning" aria-label="كُشفت بمساعدة" />
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[11px]">
                        <ClsIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {isConnected ? (
                          <span className="font-semibold" title="مرتبطة بسوريا">
                            متصلة
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-0.5 text-muted-foreground"
                            title="غير مرتبطة بسوريا بعد"
                          >
                            <Unlink2 className="h-3 w-3" aria-hidden="true" />
                            منفصلة
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {round.guesses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTrayOpen((v) => !v);
                  setLegendOpen(false);
                }}
                aria-expanded={trayOpen}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card/90 px-3 py-1.5 text-xs font-bold text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent"
              >
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>المكتشفة</span>
                <span dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] tabular-nums">
                  {round.guesses.length}
                </span>
                {trayOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setLegendOpen((v) => !v);
                setTrayOpen(false);
              }}
              aria-expanded={legendOpen}
              aria-label="دليل الألوان والاتصال"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border/80 bg-card/90 text-muted-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent hover:text-foreground"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <Dialog open={newRoundOpen} onOpenChange={setNewRoundOpen}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>ابدأ جولة جديدة</DialogTitle>
            <DialogDescription>
              اختر مستوى الصعوبة للانتقال إلى وجهة جديدة عشوائية من سوريا.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5">
            {DIFFICULTY_LIST.map((d) => {
              const cfg = DIFFICULTY_CONFIG[d];
              const isCurrent = round.difficulty === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => void requestNewRound(d)}
                  className={cn(
                    'flex w-full flex-col gap-1 rounded-xl border p-3.5 text-start transition-colors hover:border-primary/60 hover:bg-accent/50',
                    isCurrent ? 'border-primary bg-primary/5' : 'border-border bg-card',
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-sm font-extrabold text-foreground">{cfg.labelAr}</span>
                    <span
                      dir="ltr"
                      className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums text-primary"
                    >
                      {cfg.baseScore} · ×{cfg.multiplier}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {cfg.descriptionAr}
                  </p>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* The result opens by itself after a win, so it waits while the level choice is open. */}
      <Dialog open={summaryOpen && !newRoundOpen} onOpenChange={setSummaryOpen}>
        <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle className="flex items-center gap-2 text-xl">
              {round.won ? (
                <>
                  <Trophy className="h-5 w-5 text-warning" aria-hidden="true" />
                  <span>{round.perfectBridge ? 'جسر مثالي!' : 'اكتمل الجسر!'}</span>
                </>
              ) : (
                <>
                  <Flag className="h-5 w-5 text-destructive" aria-hidden="true" />
                  <span>تم كشف المسار</span>
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {round.won
                ? `نجحت في مد جسر جغرافي متصل من سوريا إلى ${targetEntity.nameAr}.`
                : `انتهت الجولة بالاستسلام دون نقاط — هذا أقصر مسار من سوريا إلى ${targetEntity.nameAr}.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 p-3">
              <div className="flex items-center gap-2 text-base font-extrabold">
                <CountryFlag code={START_ID} size="md" />
                <span>سوريا</span>
                <ArrowLeft className="h-4 w-4 text-primary" aria-hidden="true" />
                <CountryFlag code={targetEntity.id} size="md" />
                <span>{targetEntity.nameAr}</span>
              </div>
              <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-bold">
                {diffCfg.labelAr} <span dir="ltr">×{diffCfg.multiplier}</span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-border bg-card p-3">
                <div className="text-xs text-muted-foreground">النقاط</div>
                <div
                  dir="ltr"
                  className={cn(
                    'mt-1 text-2xl font-extrabold tabular-nums',
                    round.won && round.score > 0 ? 'text-success' : 'text-muted-foreground',
                  )}
                >
                  {round.won ? round.score : 0}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card p-3">
                <div className="text-xs text-muted-foreground">تخميناتك</div>
                <div dir="ltr" className="mt-1 text-2xl font-extrabold tabular-nums text-foreground">
                  {round.guesses.length}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card p-3">
                <div className="text-xs text-muted-foreground">أقصر جسر</div>
                <div dir="ltr" className="mt-1 text-2xl font-extrabold tabular-nums text-primary">
                  {optimalMinGuesses}
                </div>
              </div>
            </div>

            {round.won && round.perfectBridge && (
              <div className="flex items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-xs font-bold text-success">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  حصلت على مكافأة الجسر المثالي (+{diffCfg.perfectBonus} نقطة) لوصولك بأقل عدد من الدول دون أخطاء أو مساعدات!
                </span>
              </div>
            )}

            {round.won && round.score === 0 && (
              <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                أكملت الجولة بنجاح! وبما أن رصيد الجولة وصل إلى 0، لم تُضف نقاط إلى رصيدك التراكمي.
              </p>
            )}

            {round.gaveUp && (
              <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                لم تُحتسب نقاط لهذه الجولة بسبب الاستسلام. يمكنك إعادة عرض المسار على الخريطة أو بدء جولة جديدة.
              </p>
            )}

            {activeRoutePath && (
              <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
                <div className="text-xs font-bold text-muted-foreground">
                  {round.won
                    ? `الجسر الذي أنشأته (${Math.max(0, activeRoutePath.length - 2)} دول وسطية)`
                    : `أقصر مسار مثالي (${Math.max(0, activeRoutePath.length - 2)} دول وسطية)`}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {activeRoutePath.map((code, idx) => {
                    const ent = ENTITY_BY_ID.get(code);
                    return (
                      <React.Fragment key={code}>
                        {idx > 0 && <ArrowLeft className="h-3 w-3 text-muted-foreground" aria-hidden="true" />}
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold',
                            idx === 0 || idx === activeRoutePath.length - 1
                              ? 'border-primary/40 bg-primary/10 text-foreground'
                              : round.gaveUp
                                ? 'border-info/40 bg-info/10 text-foreground'
                                : 'border-border bg-muted/40 text-foreground',
                          )}
                        >
                          <CountryFlag code={code} size="sm" />
                          <span>{ent?.nameAr ?? code}</span>
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            )}

            {round.won && !round.perfectBridge && optimalSamplePath.length > 0 && (
              <div className="rounded-xl border border-border bg-muted/25 p-3">
                <button
                  type="button"
                  onClick={() => setShowOptimalSample((v) => !v)}
                  aria-expanded={showOptimalSample}
                  className="flex w-full items-center justify-between text-xs font-bold text-foreground"
                >
                  <span>مثال على أقصر مسار مثالي ({optimalMinGuesses} دول وسطية)</span>
                  {showOptimalSample ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  )}
                </button>
                {showOptimalSample && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    {optimalSamplePath.map((code, idx) => {
                      const ent = ENTITY_BY_ID.get(code);
                      return (
                        <React.Fragment key={code}>
                          {idx > 0 && <ArrowLeft className="h-3 w-3 text-muted-foreground" aria-hidden="true" />}
                          <span className="inline-flex items-center gap-1 rounded-md border border-success/40 bg-success/10 px-2 py-0.5 font-semibold">
                            <CountryFlag code={code} size="sm" />
                            <span>{ent?.nameAr ?? code}</span>
                          </span>
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-start">
            <Button
              type="button"
              variant={round.won ? 'default' : 'outline'}
              disabled={shareLoading}
              onClick={async () => {
                const reqId = shareRequestSeqRef.current + 1;
                shareRequestSeqRef.current = reqId;
                setShareLoading(true);
                try {
                  const { default: DialogComponent } = await import('./JisrShareCard');
                  if (shareRequestSeqRef.current !== reqId) return;
                  setShareDialog(() => DialogComponent);
                  setSummaryOpen(false);
                } catch {
                  if (shareRequestSeqRef.current === reqId) {
                    notify.error('تعذّر تحميل بطاقة المشاركة. أعد المحاولة.');
                  }
                } finally {
                  if (shareRequestSeqRef.current === reqId) {
                    setShareLoading(false);
                  }
                }
              }}
              className="gap-2"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              مشاركة النتيجة
            </Button>
            <Button
              type="button"
              variant={round.won ? 'secondary' : 'default'}
              onClick={() => startNewRound(round.difficulty)}
              className="gap-2"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              جولة جديدة
            </Button>
            {activeRoutePath && (
              <Button
                type="button"
                variant="outline"
                onClick={handleReplayRoute}
                className="gap-2"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                إعادة عرض المسار
              </Button>
            )}
            <Button type="button" variant="outline" onClick={handleReturnToLobby}>
              العودة للقائمة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {ShareDialog && <ShareDialog round={round} onClose={() => setShareDialog(null)} />}
    </div>
  );
}
