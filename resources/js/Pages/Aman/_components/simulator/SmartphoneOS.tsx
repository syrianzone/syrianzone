import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  Battery,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  Eye,
  FileDown,
  FileText,
  Globe,
  Info,
  KeyRound,
  Link2,
  Lock,
  Megaphone,
  MessageCircle,
  MonitorUp,
  MousePointerClick,
  Newspaper,
  PhoneIncoming,
  Play,
  RotateCcw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Type,
  Video,
  Wallet,
  Wifi,
} from 'lucide-react';
import BdiText from '@/Components/BdiText';
import { Button } from '@/Components/ui/button';
import type {
  AmanGaugeId,
  AmanMockElementKind,
  AmanSimulatorAnswerRecord,
  AmanSimulatorApp,
  AmanSimulatorChoice,
  AmanSimulatorMockElement,
  AmanSimulatorScenario,
  AmanStats,
} from '@/Domain/aman/types';
import { cn } from '@/Lib/utils';
import SimulatorFeedback from './SimulatorFeedback';

export interface RedFlagCompletion {
  isSafe: boolean;
  riskImpact: number;
  foundFlags: string[];
}

interface OsAppTile {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  toneClass: string;
  matchesApps: readonly AmanSimulatorApp[];
  idleHint: string;
}

const OS_APPS: readonly OsAppTile[] = [
  {
    id: 'whatsapp',
    label: 'واتساب',
    icon: MessageCircle,
    toneClass: 'bg-success text-success-foreground',
    matchesApps: ['whatsapp'],
    idleHint: 'لا توجد رسائل جديدة في واتساب في هذه اللحظة.',
  },
  {
    id: 'shamcash',
    label: 'شام كاش',
    icon: Wallet,
    toneClass: 'bg-primary text-primary-foreground',
    matchesApps: [],
    idleHint: 'محفظتك الرسمية في شام كاش آمنة — لا توجد إشعارات مشبوهة هنا.',
  },
  {
    id: 'calls',
    label: 'مكالمات',
    icon: Video,
    toneClass: 'bg-destructive text-destructive-foreground',
    matchesApps: ['video_call'],
    idleHint: 'لا توجد مكالمات واردة الآن.',
  },
  {
    id: 'browser',
    label: 'المتصفح',
    icon: Globe,
    toneClass: 'bg-warning text-warning-foreground',
    matchesApps: ['browser_sms'],
    idleHint: 'المتصفح خالٍ من النوافذ المشبوهة الآن.',
  },
  {
    id: 'telegram',
    label: 'تيليجرام',
    icon: Send,
    toneClass: 'bg-info text-info-foreground',
    matchesApps: ['telegram_apk'],
    idleHint: 'لا توجد ملفات أو رسائل جديدة في تيليجرام حالياً.',
  },
  {
    id: 'cards',
    label: 'بطاقتي',
    icon: CreditCard,
    toneClass: 'bg-primary/85 text-primary-foreground',
    matchesApps: ['card_checkout'],
    idleHint: 'بطاقتك البنكية محمية — لا توجد عمليات دفع معلّقة الآن.',
  },
  {
    id: 'facebook',
    label: 'فيسبوك',
    icon: Newspaper,
    toneClass: 'bg-info/90 text-info-foreground',
    matchesApps: ['facebook_post'],
    idleHint: 'لا توجد منشورات جديدة بحاجة للفحص حالياً.',
  },
  {
    id: 'shield',
    label: 'حماية الهاتف',
    icon: ShieldCheck,
    toneClass: 'bg-success/90 text-success-foreground',
    matchesApps: [],
    idleHint: 'جميع دروع الحماية تعمل وتراقب قراراتك خلال اليوم.',
  },
];

const CHOICE_LETTERS = ['أ', 'ب', 'ج', 'د'] as const;

const ELEMENT_ICONS: Record<AmanMockElementKind, React.ComponentType<{ className?: string }>> = {
  sender: AtSign,
  url_bar: Link2,
  banner: Megaphone,
  message: FileText,
  input_field: KeyRound,
  attachment: FileDown,
  cta_button: MousePointerClick,
};

function gaugeBarColor(value: number): string {
  if (value >= 75) return 'bg-success';
  if (value >= 45) return 'bg-warning';
  return 'bg-destructive';
}

function appMetaFor(app: AmanSimulatorApp): {
  label: string;
  headerTint: string;
  iconBg: string;
  icon: React.ComponentType<{ className?: string }>;
} {
  switch (app) {
    case 'whatsapp':
      return {
        label: 'واتساب',
        headerTint: 'bg-success/[0.14]',
        iconBg: 'bg-success text-success-foreground',
        icon: MessageCircle,
      };
    case 'video_call':
      return {
        label: 'مكالمة فيديو',
        headerTint: 'bg-destructive/[0.12]',
        iconBg: 'bg-destructive text-destructive-foreground',
        icon: Video,
      };
    case 'browser_sms':
      return {
        label: 'المتصفح',
        headerTint: 'bg-warning/[0.14]',
        iconBg: 'bg-warning text-warning-foreground',
        icon: Globe,
      };
    case 'telegram_apk':
      return {
        label: 'تيليجرام',
        headerTint: 'bg-info/[0.14]',
        iconBg: 'bg-info text-info-foreground',
        icon: Send,
      };
    case 'card_checkout':
      return {
        label: 'بطاقتي',
        headerTint: 'bg-primary/[0.12]',
        iconBg: 'bg-primary text-primary-foreground',
        icon: CreditCard,
      };
    case 'facebook_post':
      return {
        label: 'فيسبوك',
        headerTint: 'bg-info/[0.12]',
        iconBg: 'bg-info text-info-foreground',
        icon: Newspaper,
      };
  }
}

export interface SmartphoneOSProps {
  mode: 'homescreen' | 'app' | 'feedback';
  isFirstOpening: boolean;
  scenario: AmanSimulatorScenario;
  index: number;
  total: number;
  gauges: Record<AmanGaugeId, number>;
  activeAnswer?: AmanSimulatorAnswerRecord;
  stats: AmanStats | null;
  comfortMode?: boolean;
  resumableCount: number;
  onToggleComfortMode?: () => void;
  onRequestRestart?: () => void;
  onStartOrOpenActiveApp: () => void;
  onResumeRun?: () => void;
  onBackToHomescreen: () => void;
  onSelectChoice: (choice: AmanSimulatorChoice) => void;
  onCompleteRedFlags: (result: RedFlagCompletion) => void;
  onNextEpisode: () => void;
  onAnnounce: (message: string) => void;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  feedbackHeadingRef?: React.RefObject<HTMLHeadingElement | null>;
}

/** Interactive full-screen Syrian Smartphone OS with homescreen apps, push notifications, and in-app play. */
export default function SmartphoneOS({
  mode,
  isFirstOpening,
  scenario,
  index,
  total,
  gauges,
  activeAnswer,
  stats,
  comfortMode = false,
  resumableCount,
  onToggleComfortMode,
  onRequestRestart,
  onStartOrOpenActiveApp,
  onResumeRun,
  onBackToHomescreen,
  onSelectChoice,
  onCompleteRedFlags,
  onNextEpisode,
  onAnnounce,
  headingRef,
  feedbackHeadingRef,
}: SmartphoneOSProps): React.ReactElement {
  const [idleMessage, setIdleMessage] = useState<string | null>(null);
  const [foundIds, setFoundIds] = useState<string[]>([]);
  const [benignIds, setBenignIds] = useState<string[]>([]);
  const [revealedAll, setRevealedAll] = useState(false);

  const meta = appMetaFor(scenario.app);
  const ActiveAppIcon = meta.icon;
  const elements = scenario.mockData.mockElements ?? [];
  const totalFlags = elements.filter((el) => el.isRedFlag).length;
  const requiredFlags = scenario.redFlagsRequired ?? totalFlags;
  const allFlagsFound = foundIds.length >= requiredFlags;
  const redFlagsReady = allFlagsFound || revealedAll;

  const handleTapAppTile = (appTile: OsAppTile) => {
    if (appTile.matchesApps.includes(scenario.app)) {
      setIdleMessage(null);
      onStartOrOpenActiveApp();
      return;
    }
    setIdleMessage(appTile.idleHint);
    onAnnounce(appTile.idleHint);
  };

  const handleTapRedFlagElement = (element: AmanSimulatorMockElement) => {
    if (redFlagsReady) return;
    if (foundIds.includes(element.id) || benignIds.includes(element.id)) return;

    if (element.isRedFlag) {
      const nextFound = [...foundIds, element.id];
      setFoundIds(nextFound);
      onAnnounce(
        nextFound.length >= requiredFlags
          ? `أحسنت! اكتشفت جميع علامات الخطر (${nextFound.length} من ${requiredFlags}).`
          : `علامة خطر مكتشفة: ${element.label} (${nextFound.length} من ${requiredFlags}).`,
      );
      return;
    }

    const nextBenign = [...benignIds, element.id];
    setBenignIds(nextBenign);
    if (nextBenign.length >= 3) {
      setRevealedAll(true);
      onAnnounce('تم إظهار جميع علامات الخطر في الشاشة.');
    } else {
      onAnnounce(element.benignNote ?? `${element.label}: ليست الدليل الحاسم وحدها.`);
    }
  };

  const handleContinueRedFlags = () => {
    onCompleteRedFlags({
      isSafe: allFlagsFound && !revealedAll,
      riskImpact: allFlagsFound && !revealedAll ? 0 : 20,
      foundFlags: foundIds,
    });
  };

  const clockNumbers = scenario.timeLabel.replace(/\s*[صم]$/, '');

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-card shadow-2xl sm:rounded-[2.5rem] sm:border-[3px] sm:border-foreground/20">
      {/* Persistent Phone OS Status Bar + Dynamic Island */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-muted/80 px-5 py-2 text-[11px]">
        <span className="font-extrabold text-foreground tabular-nums">{scenario.timeLabel}</span>

        {/* Dynamic Island Pill (Pulses when active threat awaits) */}
        <div
          aria-hidden="true"
          className="flex h-5 items-center gap-1.5 rounded-full bg-foreground/90 px-3 text-[10px] font-bold text-background"
        >
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              mode === 'homescreen' ? 'bg-destructive motion-safe:animate-pulse' : 'bg-success',
            )}
          />
          <span className="tabular-nums">
            {index + 1}/{total}
          </span>
        </div>

        <span dir="ltr" aria-hidden="true" className="inline-flex items-center gap-1.5 text-foreground/75">
          <Signal className="h-3.5 w-3.5" />
          <Wifi className="h-3.5 w-3.5" />
          <Battery className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* VIEW A: SYRIAN SMARTPHONE HOMESCREEN WITH LIVE APPS & PUSH NOTIFICATION */}
      {mode === 'homescreen' && (
        <div className="aman-app-open relative flex min-h-0 flex-1 flex-col justify-between overflow-y-auto bg-gradient-to-b from-primary/[0.09] via-background to-secondary/40 p-4">
          {/* Top Incoming Push Notification Banner (Tappable!) */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={onStartOrOpenActiveApp}
              className="aman-notif-drop group flex w-full items-start gap-3 rounded-2xl border-2 border-primary/40 bg-card/95 p-3.5 text-start shadow-lg backdrop-blur transition-all hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs',
                  meta.iconBg,
                )}
              >
                <ActiveAppIcon className="h-5 w-5" />
                <span className="absolute -top-1 -end-1 h-3 w-3 rounded-full border-2 border-card bg-destructive motion-safe:animate-ping" />
                <span className="absolute -top-1 -end-1 h-3 w-3 rounded-full border-2 border-card bg-destructive" />
              </span>

              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-extrabold text-foreground sm:text-sm">
                    {scenario.mockData.headerTitle}
                  </span>
                  <span className="shrink-0 text-[11px] font-bold text-primary">
                    {activeAnswer ? 'عرض النتيجة ←' : 'افتح الآن ←'}
                  </span>
                </span>
                <span className="line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                  {scenario.mockData.messageText ?? scenario.prompt}
                </span>
              </span>
            </button>

            {/* Homescreen Clock + Live 3-Shield OS Widget */}
            <div className="rounded-3xl border border-border/80 bg-card/85 p-3.5 shadow-xs backdrop-blur">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Link
                    href="/aman"
                    aria-label="العودة إلى مركز أمان"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <span dir="ltr" className="font-display text-3xl font-extrabold text-foreground tabular-nums">
                    {clockNumbers}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-muted-foreground">
                    دمشق ·{' '}
                    <bdi dir="ltr" className="text-foreground tabular-nums">
                      {index + 1}/{total}
                    </bdi>
                  </span>
                  {onToggleComfortMode && (
                    <button
                      type="button"
                      aria-pressed={comfortMode}
                      aria-label="تبديل خط كبير"
                      onClick={onToggleComfortMode}
                      className={cn(
                        'inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden',
                        comfortMode
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )}
                    >
                      <Type className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {onRequestRestart && (
                    <button
                      type="button"
                      aria-label="إعادة الجولة"
                      onClick={onRequestRestart}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2" aria-label="دروع الهاتف">
                {(
                  [
                    { id: 'wallet', label: 'محفظتك', icon: Wallet },
                    { id: 'accounts', label: 'حساباتك', icon: Lock },
                    { id: 'privacy', label: 'خصوصيتك', icon: Shield },
                  ] as const
                ).map((g) => {
                  const Icon = g.icon;
                  const val = gauges[g.id];
                  return (
                    <div key={g.id} className="rounded-xl border border-border/70 bg-background/80 p-2">
                      <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Icon className="h-3 w-3 text-primary" aria-hidden="true" />
                          <span>{g.label}</span>
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <div
                          role="progressbar"
                          aria-label={`درع ${g.label}`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={val}
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                        >
                          <div
                            className={cn('h-full rounded-full transition-all duration-300', gaugeBarColor(val))}
                            style={{ width: `${val}%` }}
                          />
                        </div>
                        <span dir="ltr" className="text-[10px] font-extrabold text-foreground tabular-nums">
                          {val}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Interactive 4×2 Syrian App Icon Grid */}
          <div className="my-3 space-y-2.5">
            {idleMessage && (
              <div
                role="status"
                className="aman-notif-drop rounded-xl border border-border bg-card px-3 py-2 text-center text-xs font-semibold text-foreground shadow-xs"
              >
                {idleMessage}
              </div>
            )}

            <div className="grid grid-cols-4 gap-3" role="group" aria-label="تطبيقات الهاتف">
              {OS_APPS.map((appTile) => {
                const Icon = appTile.icon;
                const isTargetApp = appTile.matchesApps.includes(scenario.app);

                return (
                  <button
                    key={appTile.id}
                    type="button"
                    onClick={() => handleTapAppTile(appTile)}
                    className="group flex flex-col items-center gap-1.5 rounded-2xl p-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className={cn(
                        'relative flex h-14 w-14 items-center justify-center rounded-[1.15rem] shadow-md transition-transform group-hover:scale-105 group-active:scale-95',
                        appTile.toneClass,
                        isTargetApp && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                      )}
                    >
                      <Icon className="h-6 w-6" aria-hidden="true" />
                      {isTargetApp && (
                        <span
                          aria-label="إشعار جديد"
                          className="absolute -top-1.5 -end-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-card bg-destructive px-1 text-[10px] font-extrabold text-destructive-foreground shadow-sm"
                        >
                          1
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-bold leading-tight text-foreground">
                      {appTile.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Launch Dock */}
          <div className="space-y-2 pt-1">
            <Button
              type="button"
              size="lg"
              onClick={onStartOrOpenActiveApp}
              className="min-h-12 w-full gap-2 rounded-2xl text-sm font-extrabold shadow-md sm:text-base"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>
                {isFirstOpening
                  ? 'ابدأ يوم بلا احتيال'
                  : activeAnswer
                    ? `عرض نتيجة الموقف (${scenario.timeLabel})`
                    : `افتح ${meta.label} (${scenario.timeLabel})`}
              </span>
            </Button>

            {isFirstOpening && resumableCount > 0 && onResumeRun && (
              <Button
                type="button"
                variant="outline"
                onClick={onResumeRun}
                className="min-h-11 w-full rounded-2xl bg-card text-xs font-bold"
              >
                {resumableCount >= total
                  ? `عرض نتيجة جولتك السابقة (${resumableCount}/${total})`
                  : `أكمل جولتك السابقة (${resumableCount}/${total})`}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* VIEW B: FULL-SCREEN ACTIVE APP INSIDE THE PHONE OS */}
      {mode === 'app' && (
        <div key={scenario.id} className="aman-app-open flex min-h-0 flex-1 flex-col">
          {/* App Navigation Bar */}
          <div
            className={cn(
              'flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5',
              meta.headerTint,
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                aria-label="العودة لشاشة الهاتف الرئيسية"
                onClick={onBackToHomescreen}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card/90 text-foreground shadow-2xs transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <span
                aria-hidden="true"
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-2xs',
                  meta.iconBg,
                )}
              >
                <ActiveAppIcon className="h-4 w-4" />
              </span>

              <div className="min-w-0">
                <h2
                  ref={headingRef}
                  tabIndex={-1}
                  className="truncate text-sm font-extrabold text-foreground focus:outline-none"
                >
                  {scenario.mockData.headerTitle}
                </h2>
                <p className="truncate text-[11px] text-muted-foreground">
                  <BdiText text={scenario.mockData.headerSubtitle} />
                </p>
              </div>
            </div>
          </div>

          {/* Scrollable Interactive App Content */}
          <div className="flex min-h-0 flex-1 flex-col justify-between gap-3.5 overflow-y-auto bg-background/70 p-4">
            {/* ACTION MODE APPS (WhatsApp, Video Call, Bank Card Checkout) */}
            {scenario.mode === 'action' && (
              <>
                <div className="space-y-3">
                  {scenario.app === 'video_call' && (
                    <div className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/[0.08] p-4 text-center">
                      <div className="relative mx-auto flex h-16 w-16 items-center justify-center" aria-hidden="true">
                        <span className="aman-sonar absolute inset-0 rounded-full border-2 border-destructive/50" />
                        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
                          <PhoneIncoming className="h-6 w-6" />
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-foreground">
                        مكالمة فيديو جارية · <bdi dir="ltr">00:18</bdi>
                      </p>
                      {scenario.mockData.messageText && (
                        <p
                          className={cn(
                            'aman-bubble-pop rounded-xl border border-border bg-card p-3 text-start font-medium text-foreground',
                            comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                          )}
                        >
                          «<BdiText text={scenario.mockData.messageText} />»
                        </p>
                      )}
                      {scenario.mockData.secondaryText && (
                        <div className="flex items-center gap-2 rounded-xl border border-destructive/35 bg-destructive/15 px-3 py-2 text-start text-xs font-extrabold text-foreground">
                          <MonitorUp className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                          <span>
                            <BdiText text={scenario.mockData.secondaryText} />
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {scenario.app === 'card_checkout' && (
                    <div className="space-y-3">
                      <div
                        aria-hidden="true"
                        className="rounded-2xl bg-primary p-4 text-primary-foreground shadow-sm"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold opacity-90">بطاقة بنكية سورية</span>
                          <CreditCard className="h-5 w-5 opacity-90" />
                        </div>
                        <p dir="ltr" className="mt-3 font-mono text-sm font-bold tracking-widest tabular-nums">
                          •••• •••• •••• 4821
                        </p>
                      </div>
                      {scenario.mockData.messageText && (
                        <div className="aman-bubble-pop rounded-2xl border border-border bg-card p-3.5 shadow-2xs">
                          <p
                            className={cn(
                              'font-medium text-foreground',
                              comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                            )}
                          >
                            <BdiText text={scenario.mockData.messageText} />
                          </p>
                        </div>
                      )}
                      {scenario.mockData.secondaryText && (
                        <p className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                          <BdiText text={scenario.mockData.secondaryText} />
                        </p>
                      )}
                    </div>
                  )}

                  {scenario.app !== 'video_call' && scenario.app !== 'card_checkout' && (
                    <div className="space-y-2.5">
                      {scenario.mockData.messageText && (
                        <div className="aman-bubble-pop rounded-2xl rounded-ss-sm border border-success/35 bg-success/[0.10] p-3.5 shadow-2xs space-y-2">
                          <p
                            className={cn(
                              'whitespace-pre-line font-medium text-foreground',
                              comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                            )}
                          >
                            <BdiText text={scenario.mockData.messageText} />
                          </p>
                          <div className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                            <span className="tabular-nums">{scenario.timeLabel}</span>
                            <CheckCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          </div>
                        </div>
                      )}

                      {scenario.mockData.secondaryText && (
                        <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-foreground/85">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                          <span>
                            <BdiText text={scenario.mockData.secondaryText} />
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* In-App Tactile Decision Composer */}
                <section aria-labelledby="simulator-choices-heading" className="space-y-2 border-t border-border pt-3">
                  <h3 id="simulator-choices-heading" className="text-xs font-extrabold text-muted-foreground">
                    كيف تتصرّف؟
                  </h3>
                  <div className="space-y-2">
                    {(scenario.choices ?? []).map((choice, choiceIdx) => (
                      <button
                        key={choice.id}
                        type="button"
                        onClick={() => onSelectChoice(choice)}
                        className="group flex min-h-11 w-full items-start gap-2.5 rounded-2xl border-2 border-border bg-card p-3 text-start transition-all hover:border-primary hover:bg-primary/[0.06] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-extrabold text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
                        >
                          {CHOICE_LETTERS[choiceIdx] ?? String(choiceIdx + 1)}
                        </span>
                        <span
                          className={cn(
                            'flex-1 font-bold text-foreground',
                            comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm',
                          )}
                        >
                          {choice.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* RED-FLAG INSPECTOR APPS (Browser, Telegram APK, Facebook Post) */}
            {scenario.mode === 'red_flags' && (
              <>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/[0.06] px-3 py-2 text-xs font-extrabold text-foreground">
                    <span>
                      اضغط على العناصر المشبوهة (
                      <bdi dir="ltr" className="tabular-nums">
                        {foundIds.length}/{requiredFlags}
                      </bdi>
                      )
                    </span>
                    <div aria-hidden="true" className="flex items-center gap-1">
                      {Array.from({ length: requiredFlags }, (_, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            'h-2.5 w-5 rounded-full transition-colors',
                            idx < foundIds.length
                              ? 'bg-destructive'
                              : revealedAll
                                ? 'bg-warning'
                                : 'bg-border',
                          )}
                        />
                      ))}
                    </div>
                  </div>

                  {elements.map((element) => {
                    const Icon = ELEMENT_ICONS[element.kind] ?? Info;
                    const isFound = foundIds.includes(element.id);
                    const isBenign = benignIds.includes(element.id);
                    const isAutoRevealed = element.isRedFlag && !isFound && revealedAll;
                    const showExplanation = isFound || isAutoRevealed;

                    return (
                      <div key={element.id} className="space-y-1">
                        <button
                          type="button"
                          aria-pressed={isFound || isBenign}
                          disabled={redFlagsReady && !isFound && !isAutoRevealed && !isBenign}
                          onClick={() => handleTapRedFlagElement(element)}
                          className={cn(
                            'w-full min-h-11 rounded-xl border-2 p-2.5 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isFound
                              ? 'border-destructive bg-destructive/10'
                              : isAutoRevealed
                                ? 'border-warning bg-warning/15'
                                : isBenign
                                  ? 'border-border bg-muted/60'
                                  : 'border-border bg-card hover:border-primary',
                          )}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                              <Icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                              <span>{element.label}</span>
                            </span>
                            {isFound && (
                              <span className="aman-stamp inline-flex items-center gap-1 rounded-full bg-destructive px-2 py-0.5 text-[10px] font-extrabold text-destructive-foreground">
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                <span>علامة خطر</span>
                              </span>
                            )}
                            {isAutoRevealed && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-[10px] font-extrabold text-warning-foreground">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>علامة خطر</span>
                              </span>
                            )}
                          </div>

                          {element.kind === 'url_bar' ? (
                            <span className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1 font-mono text-xs font-bold text-foreground">
                              <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                              <bdi dir="ltr" className="break-all">
                                {element.value}
                              </bdi>
                            </span>
                          ) : element.kind === 'attachment' ? (
                            <span className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/[0.06] px-2.5 py-1.5 font-mono text-xs font-bold text-foreground">
                              <FileDown className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                              <bdi dir="auto" className="break-all">
                                {element.value}
                              </bdi>
                            </span>
                          ) : (
                            <span
                              className={cn(
                                'block font-semibold text-foreground',
                                comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed sm:text-sm',
                              )}
                            >
                              <BdiText text={element.value} />
                            </span>
                          )}
                        </button>

                        {showExplanation && element.flagExplanation && (
                          <div
                            className={cn(
                              'aman-sheet-up rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-foreground',
                              comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed',
                            )}
                          >
                            <span className="font-extrabold text-destructive">السبب: </span>
                            <BdiText text={element.flagExplanation} />
                          </div>
                        )}
                        {isBenign && element.benignNote && (
                          <div
                            className={cn(
                              'rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-muted-foreground',
                              comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed',
                            )}
                          >
                            <BdiText text={element.benignNote} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-1">
                  {!redFlagsReady ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setRevealedAll(true);
                        onAnnounce('تم إظهار علامات الخطر.');
                      }}
                      className="min-h-11 w-full gap-2 bg-card text-xs font-bold"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      <span>أظهر لي علامات الخطر</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="lg"
                      onClick={handleContinueRedFlags}
                      className="min-h-12 w-full gap-2 font-bold"
                    >
                      <span>{allFlagsFound ? 'رائع! متابعة الشرح' : 'متابعة للشرح'}</span>
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* VIEW C: IN-PHONE FORENSIC FEEDBACK OVERLAY */}
      {mode === 'feedback' && activeAnswer && (
        <div className="aman-sheet-up flex min-h-0 flex-1 flex-col overflow-y-auto bg-background p-4">
          <SimulatorFeedback
            scenario={scenario}
            answer={activeAnswer}
            stats={stats}
            index={index}
            total={total}
            comfortMode={comfortMode}
            onNext={onNextEpisode}
            headingRef={feedbackHeadingRef}
          />
        </div>
      )}

      {/* Bottom Interactive Home Gesture Bar */}
      <div className="flex shrink-0 items-center justify-center border-t border-border/60 bg-card py-1">
        <button
          type="button"
          aria-label="الشاشة الرئيسية للهاتف"
          onClick={onBackToHomescreen}
          className="flex min-h-9 w-32 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="h-1.5 w-24 rounded-full bg-foreground/25 transition-colors hover:bg-foreground/45" />
        </button>
      </div>
    </div>
  );
}
