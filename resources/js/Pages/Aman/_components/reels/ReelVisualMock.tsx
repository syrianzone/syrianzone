import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCheck,
  CreditCard,
  Download,
  FileWarning,
  Globe,
  KeyRound,
  Lock,
  MessageCircle,
  MessageSquareText,
  MonitorUp,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Send,
  Share2,
  ShieldAlert,
  Smartphone,
  ThumbsUp,
  UserCog,
  Video,
  Wrench,
} from 'lucide-react';
import type { AmanReel } from '@/Domain/aman/types';
import { cn } from '@/Lib/utils';

export interface ReelVisualMockProps {
  reel: AmanReel;
  revealed: boolean;
  comfortMode?: boolean;
}

const LTR_TOKEN_RE = /(?:\+\d[\d\s()-]{5,}\d|[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+)/g;

/** Wrap phone numbers, domains, and APK filenames in `<bdi dir="ltr">` inside Arabic prose. */
function renderBidiText(text: string): React.ReactNode {
  const matches = [...text.matchAll(LTR_TOKEN_RE)];
  if (matches.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const index = match.index ?? 0;
    if (index > cursor) {
      nodes.push(text.slice(cursor, index));
    }
    const token = match[0];
    nodes.push(
      <bdi
        key={`${index}-${token}`}
        dir="ltr"
        className="inline-block rounded bg-primary/[0.11] px-1.5 py-0.5 font-mono text-[0.9em] font-bold text-foreground tabular-nums"
      >
        {token}
      </bdi>,
    );
    cursor = index + token.length;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

function isPureLtrMeta(meta: string): boolean {
  return /^(?:\+?\d[\d\s().-]+|[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/\S*)?|@\S+)$/.test(meta.trim());
}

/** Live ticking seconds counter for realistic incoming call scenes (SSR starts at 00:14). */
function useLiveCallClock(active: boolean): string {
  const [seconds, setSeconds] = useState(14);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const id = window.setInterval(() => {
      if (document.hidden) return;
      setSeconds((s) => (s >= 59 ? 14 : s + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  return `00:${String(seconds).padStart(2, '0')}`;
}

export default function ReelVisualMock({
  reel,
  revealed,
  comfortMode = false,
}: ReelVisualMockProps): React.ReactElement {
  const isRepairShop =
    reel.channel === 'call' &&
    (reel.senderMeta.includes('صيانة') || reel.sender.includes('صيانة'));
  const callClock = useLiveCallClock(reel.channel === 'call' && !isRepairShop);
  const senderInitial = reel.sender.trim().charAt(0) || 'أ';
  const bodySize = comfortMode
    ? 'text-base leading-8'
    : 'text-sm leading-relaxed sm:text-[15px]';
  const mentionsScreenShare =
    reel.scenarioText.includes('مشاركة الشاشة') || reel.hookTitle.includes('مشاركة شاشتك');
  const apkMatch =
    reel.scenarioText.match(/[A-Za-z0-9_.-]+\.apk/i)?.[0] ??
    reel.senderMeta.match(/[A-Za-z0-9_.-]+\.apk/i)?.[0] ??
    null;
  const mentionsApk = apkMatch !== null || /\bAPK\b/i.test(reel.scenarioText);
  const apkFilename = apkMatch ?? 'Update_App.apk';

  const revealFlagChip =
    revealed && reel.suspiciousBadge ? (
      <div className="aman-stamp flex justify-start pt-1">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/45 bg-warning/20 px-3 py-1 text-xs font-extrabold text-foreground shadow-2xs">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>{reel.suspiciousBadge}</span>
        </span>
      </div>
    ) : null;

  // 1a. IN-PERSON DEVICE REPAIR / HANDOFF SCENE (e.g. r14 — repair shop asking for PIN)
  if (isRepairShop) {
    return (
      <div
        role="group"
        aria-label={`محاكاة تسليم جهاز لدى ${reel.sender}`}
        className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-warning/35 bg-card shadow-xs"
      >
        <div className="flex items-center gap-3 border-b border-border bg-warning/[0.12] px-4 py-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-warning/40 bg-card text-warning"
          >
            <Wrench className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-foreground">{reel.sender}</p>
            <p className="truncate text-xs text-muted-foreground">{reel.senderMeta}</p>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center space-y-3 bg-muted/30 p-4">
          <div
            aria-hidden="true"
            className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Smartphone className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-extrabold text-foreground">طلب رمز القفل وكلمة مرور البريد</p>
                <p className="text-[11px] font-medium text-muted-foreground">
                  إيصال استلام صيانة · الشاشة والبطارية
                </p>
              </div>
            </div>
            <Lock className="h-4 w-4 shrink-0 text-warning" />
          </div>

          <div className="aman-bubble-pop rounded-2xl border border-border bg-card p-3.5 shadow-2xs">
            <p className={cn('font-medium text-foreground', bodySize)}>
              {renderBidiText(reel.scenarioText)}
            </p>
          </div>

          {revealFlagChip}
        </div>
      </div>
    );
  }

  // 1b. INCOMING CALL SCENE — Full sonar radar rings + equalizer + live timer
  if (reel.channel === 'call') {
    return (
      <div
        role="group"
        aria-label={`محاكاة مكالمة واردة من ${reel.sender}`}
        className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-3xl border border-destructive/30 bg-gradient-to-b from-destructive/[0.12] via-card to-card p-5"
      >
        <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-destructive motion-safe:animate-pulse"
            />
            <span>مكالمة جارية</span>
          </span>
          <bdi
            dir="ltr"
            translate="no"
            className="font-mono font-extrabold text-foreground tabular-nums"
          >
            {callClock}
          </bdi>
        </div>

        {/* Center Sonar Avatar + Audio Equalizer */}
        <div className="my-3 flex flex-col items-center text-center">
          <div className="relative mb-3 flex h-20 w-20 items-center justify-center" aria-hidden="true">
            <span className="aman-sonar absolute inset-0 rounded-full border-2 border-destructive/50" />
            <span
              className="aman-sonar absolute inset-0 rounded-full border-2 border-destructive/35"
              style={{ animationDelay: '0.65s' }}
            />
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-destructive/40 bg-destructive/15 text-destructive shadow-sm">
              <PhoneIncoming className="h-7 w-7" />
            </span>
          </div>

          <p className="font-display text-lg font-extrabold text-foreground">{reel.sender}</p>
          <p className="text-xs font-medium text-muted-foreground">
            {isPureLtrMeta(reel.senderMeta) ? (
              <bdi dir="ltr" className="tabular-nums">
                {reel.senderMeta}
              </bdi>
            ) : (
              renderBidiText(reel.senderMeta)
            )}
          </p>

          {/* Animated Audio Equalizer */}
          <div aria-hidden="true" className="mt-2.5 flex h-5 items-end justify-center gap-1">
            {[0, 0.15, 0.3, 0.1, 0.25].map((delay, i) => (
              <span
                key={i}
                className="aman-eq-bar w-1 rounded-full bg-destructive/70"
                style={{
                  height: `${12 + (i % 3) * 4}px`,
                  animationDelay: `${delay}s`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Incoming Spoken Transcript Bubble */}
        <div className="space-y-2">
          <div className="aman-bubble-pop rounded-2xl border border-border bg-background/95 p-3.5 shadow-xs">
            <p className={cn('font-medium text-foreground', bodySize)}>
              {renderBidiText(reel.scenarioText)}
            </p>
          </div>
          {revealFlagChip}

          {/* Call Visual Indicators */}
          <div aria-hidden="true" className="flex items-center justify-center gap-8 pt-1">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-sm">
              <PhoneOff className="h-5 w-5" />
            </span>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-success text-success-foreground shadow-sm">
              <Phone className="h-5 w-5" />
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 2. SMS LOCKSCREEN SCENE — Giant clock + animated sliding SMS notification
  if (reel.channel === 'sms') {
    return (
      <div
        role="group"
        aria-label={`محاكاة رسالة نصية من ${reel.sender}`}
        className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-3xl border border-info/30 bg-gradient-to-b from-info/[0.11] via-muted/45 to-card p-5"
      >
        <div aria-hidden="true" className="py-2 text-center">
          <p dir="ltr" className="font-display text-5xl font-extrabold tracking-tight text-foreground tabular-nums">
            09:42
          </p>
          <p className="mt-0.5 text-xs font-semibold text-muted-foreground">إشعار رسالة نصية SMS</p>
        </div>

        <div className="aman-notif-drop space-y-2.5 rounded-2xl border border-border bg-card p-4 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-info/15 text-info"
              >
                <MessageSquareText className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-foreground">{reel.sender}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {isPureLtrMeta(reel.senderMeta) ? (
                    <bdi dir="ltr" className="font-mono">
                      {reel.senderMeta}
                    </bdi>
                  ) : (
                    renderBidiText(reel.senderMeta)
                  )}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-muted-foreground">الآن</span>
          </div>

          <p className={cn('font-medium text-foreground', bodySize)}>
            {renderBidiText(reel.scenarioText)}
          </p>

          {revealFlagChip}
        </div>
      </div>
    );
  }

  // 3. BROWSER PHISHING OR ACCOUNT PASSWORD SCENE
  if (reel.channel === 'browser') {
    const isUrlBar = isPureLtrMeta(reel.senderMeta);
    const isPasswordCard =
      !isUrlBar || reel.sender.includes('كلمة مرور') || reel.hookTitle.includes('كلمة مرور');
    return (
      <div
        role="group"
        aria-label={`محاكاة ${isPasswordCard ? 'إعدادات الحساب' : 'صفحة ويب'} من ${reel.sender}`}
        className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-warning/35 bg-card shadow-xs"
      >
        {/* Realistic Browser Address Bar or Account Settings Header */}
        <div className="flex items-center gap-2 border-b border-border bg-muted/75 px-3.5 py-2.5">
          {isPasswordCard ? (
            <KeyRound className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <Globe className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          )}
          <div
            className={cn(
              'flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold transition-colors',
              revealed ? 'border-destructive ring-2 ring-destructive/20' : 'border-border',
            )}
          >
            <Lock
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                revealed ? 'text-destructive' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            {isUrlBar ? (
              <span className="truncate font-mono text-foreground">
                <bdi dir="ltr">{reel.senderMeta}</bdi>
              </span>
            ) : (
              <span className="truncate text-foreground">{reel.senderMeta}</span>
            )}
          </div>
        </div>

        {/* Page / Settings Viewport */}
        <div className="flex flex-1 flex-col justify-center space-y-3 bg-gradient-to-b from-warning/[0.08] to-background p-4">
          <div
            aria-hidden="true"
            className="flex items-center justify-between rounded-2xl bg-primary p-3.5 text-primary-foreground shadow-xs"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold">{reel.sender}</p>
              <p className="text-[11px] opacity-85">
                {isPasswordCard ? 'إعدادات أمان الحساب وكلمة المرور' : 'صفحة متصفح خارجية'}
              </p>
            </div>
            {isPasswordCard ? (
              <KeyRound className="h-7 w-7 opacity-90" />
            ) : (
              <CreditCard className="h-7 w-7 opacity-90" />
            )}
          </div>

          <div className="aman-bubble-pop rounded-2xl border border-border bg-card p-3.5 shadow-2xs">
            <p className={cn('font-medium text-foreground', bodySize)}>
              {renderBidiText(reel.scenarioText)}
            </p>
          </div>
          {revealFlagChip}
        </div>
      </div>
    );
  }

  // 4. ANDROID INSTALL / APK SCENE — Realistic system install sheet + permission glyphs
  if (reel.channel === 'store' || reel.channel === 'telegram') {
    const isStore = reel.channel === 'store';
    return (
      <div
        role="group"
        aria-label={`محاكاة ${isStore ? 'تثبيت تطبيق' : 'تيليجرام'} من ${reel.sender}`}
        className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-xs"
      >
        <div
          className={cn(
            'flex items-center gap-3 border-b border-border px-4 py-3',
            isStore ? 'bg-warning/[0.14]' : 'bg-info/[0.12]',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border bg-card',
              isStore ? 'border-warning/40 text-warning' : 'border-info/40 text-info',
            )}
          >
            {isStore ? (
              mentionsApk ? (
                <FileWarning className="h-5 w-5" />
              ) : (
                <UserCog className="h-5 w-5" />
              )
            ) : (
              <Send className="h-5 w-5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-foreground">{reel.sender}</p>
            <p className="truncate text-xs text-muted-foreground">
              {isPureLtrMeta(reel.senderMeta) ? (
                <bdi dir="ltr">{reel.senderMeta}</bdi>
              ) : (
                renderBidiText(reel.senderMeta)
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center space-y-3 bg-muted/30 p-4">
          <div className="aman-bubble-pop rounded-2xl border border-border bg-card p-3.5 shadow-2xs">
            <p className={cn('font-medium text-foreground', bodySize)}>
              {renderBidiText(reel.scenarioText)}
            </p>
          </div>

          {mentionsApk ? (
            <div
              aria-hidden="true"
              className="flex items-center justify-between gap-3 rounded-2xl border border-warning/35 bg-warning/[0.10] px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-card text-warning shadow-2xs">
                  <Download className="h-4 w-4" />
                </span>
                <div>
                  <p dir="ltr" className="font-mono text-xs font-extrabold text-foreground">
                    {apkFilename}
                  </p>
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    مصدر خارجي · صلاحيات حسّاسة
                  </p>
                </div>
              </div>
              <ShieldAlert className="h-5 w-5 text-warning" />
            </div>
          ) : isStore ? (
            <div
              aria-hidden="true"
              className="flex items-center justify-between gap-3 rounded-2xl border border-warning/35 bg-warning/[0.10] px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-card text-warning shadow-2xs">
                  <UserCog className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-foreground">
                    حساب المتجر المشترك · <bdi dir="ltr">Apple ID / Google</bdi>
                  </p>
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    تنبيه أمان · بريد الاسترداد لا يعود لك
                  </p>
                </div>
              </div>
              <ShieldAlert className="h-5 w-5 shrink-0 text-warning" />
            </div>
          ) : null}

          {revealFlagChip}
        </div>
      </div>
    );
  }

  // 5. FACEBOOK POST SCENE
  if (reel.channel === 'facebook') {
    return (
      <div
        role="group"
        aria-label={`محاكاة منشور فيسبوك من ${reel.sender}`}
        className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-xs"
      >
        <div className="flex items-center gap-3 border-b border-border bg-primary/[0.08] px-4 py-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-card font-extrabold text-primary"
          >
            {senderInitial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-foreground">{reel.sender}</p>
            <p className="truncate text-xs text-muted-foreground">{reel.senderMeta}</p>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between space-y-3 bg-muted/25 p-4">
          <div className="aman-bubble-pop rounded-2xl border border-border bg-card p-4 shadow-2xs">
            <p className={cn('font-medium text-foreground', bodySize)}>
              {renderBidiText(reel.scenarioText)}
            </p>
          </div>

          {revealFlagChip}

          <div
            aria-hidden="true"
            className="flex items-center justify-around border-t border-border/70 pt-2.5 text-xs font-bold text-muted-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <ThumbsUp className="h-3.5 w-3.5" />
              <span>أعجبني</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" />
              <span>تعليق</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Share2 className="h-3.5 w-3.5" />
              <span>مشاركة</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 6. WHATSAPP LIVE CHAT SCENE (Default) — Textured chat canvas + animated bubble + screen-share callout
  return (
    <div
      role="group"
      aria-label={`محاكاة واتساب من ${reel.sender}`}
      className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-success/30 bg-card shadow-xs"
    >
      {/* Authentic WhatsApp Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-success/[0.14] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative shrink-0" aria-hidden="true">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-success/40 bg-card text-sm font-extrabold text-foreground">
              {senderInitial}
            </span>
            <span className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-card bg-success" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-foreground">{reel.sender}</p>
            <p className="truncate text-xs text-muted-foreground">
              {isPureLtrMeta(reel.senderMeta) ? (
                <bdi dir="ltr" className="tabular-nums">
                  {reel.senderMeta}
                </bdi>
              ) : (
                renderBidiText(reel.senderMeta)
              )}
            </p>
          </div>
        </div>

        <div aria-hidden="true" className="flex items-center gap-3 text-foreground/75">
          <Video className="h-4 w-4" />
          <Phone className="h-4 w-4" />
        </div>
      </div>

      {/* Chat Wallpaper Canvas */}
      <div className="flex flex-1 flex-col justify-center space-y-3 bg-gradient-to-b from-success/[0.05] via-muted/35 to-muted/45 p-4">
        <div className="aman-bubble-pop rounded-2xl rounded-ss-sm border border-border bg-card p-4 shadow-xs">
          <p className={cn('font-medium text-foreground', bodySize)}>
            {renderBidiText(reel.scenarioText)}
          </p>
          <div
            aria-hidden="true"
            className="mt-2 flex items-center justify-end gap-1 text-[11px] text-muted-foreground"
          >
            <span className="tabular-nums">الآن</span>
            <CheckCheck className="h-3.5 w-3.5 text-primary" />
          </div>
        </div>

        {mentionsScreenShare && (
          <div
            aria-hidden="true"
            className="aman-notif-drop flex items-center gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/[0.10] px-3.5 py-2.5 text-xs font-extrabold text-foreground"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-destructive text-destructive-foreground">
              <MonitorUp className="h-4 w-4" />
            </span>
            <span>اتصال فيديو وارد يطلب تفعيل «مشاركة الشاشة»</span>
          </div>
        )}

        {revealFlagChip}
      </div>
    </div>
  );
}
