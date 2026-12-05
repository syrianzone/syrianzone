import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  CheckCircle2,
  ChevronLeft,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import BdiText from '@/Components/BdiText';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';

interface MiniChallenge {
  id: string;
  channel: 'whatsapp' | 'sms';
  sender: string;
  senderSub: string;
  time: string;
  message: string;
  highlightToken: string;
  isScam: boolean;
  clue: string;
  nextHref: string;
  nextLabel: string;
}

const MINI_CHALLENGES: readonly MiniChallenge[] = [
  {
    id: 'mini-shamcash',
    channel: 'whatsapp',
    sender: 'دعم شام كاش',
    senderSub: '+963 944 000 112',
    time: '09:42 ص',
    message:
      'تم تجميد راتبك مؤقتاً، افتح رابط shamcashpay.com وأرسل رمز OTP خلال 3 دقائق لإعادة التفعيل.',
    highlightToken: 'shamcashpay.com',
    isScam: true,
    clue: 'النطاق shamcashpay.com مزيّف (الرسمي shamcash.sy فقط) ولا يوجد دعم لشام كاش عبر واتساب يطلب رمز OTP.',
    nextHref: '/aman/reels?track=fintech',
    nextLabel: 'شاهد حيل شام كاش',
  },
  {
    id: 'mini-relative',
    channel: 'whatsapp',
    sender: 'طارق (ابن العم)',
    senderSub: 'واتساب',
    time: '11:15 ص',
    message:
      'أنا بالصيدلية ومحفظتي معلّقة، حوّل لي 250000 ليرة على حساب رفيقي فوراً، وما تتصل لأن المايك خربان.',
    highlightToken: 'وما تتصل لأن المايك خربان',
    isScam: true,
    clue: 'انتحال حساب قريب مسروق: المنع من المكالمة الصوتية والتحويل لحساب غريب هما أبرز علامتي الاحتيال.',
    nextHref: '/aman/simulator',
    nextLabel: 'عِش الموقف في المحاكي',
  },
  {
    id: 'mini-legit',
    channel: 'sms',
    sender: 'تنبيه توعوي',
    senderSub: 'رسالة نصية',
    time: '01:05 م',
    message:
      'لتحديث التطبيقات المالية نزّلها فقط من متجر Google Play أو App Store الرسمي، ولا تشارك رمز التحقق مع أي متصل.',
    highlightToken: 'لا تشارك رمز التحقق',
    isScam: false,
    clue: 'رسالة توعوية سليمة: لا تحتوي رابطاً خارجياً مشبوهاً ولا تطلب منك أي رمز أو كلمة مرور.',
    nextHref: '/aman/checklist',
    nextLabel: 'افحص أمان هاتفك',
  },
];

export interface HubLiveTestCardProps {
  comfortMode?: boolean;
}

export default function HubLiveTestCard({
  comfortMode = false,
}: HubLiveTestCardProps): React.ReactElement {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<'scam' | 'safe' | null>(null);

  const item = MINI_CHALLENGES[index] ?? MINI_CHALLENGES[0];
  const isRevealed = choice !== null;
  const isCorrect =
    choice !== null && ((choice === 'scam' && item.isScam) || (choice === 'safe' && !item.isScam));

  const handleNext = () => {
    setIndex((prev) => (prev + 1) % MINI_CHALLENGES.length);
    setChoice(null);
  };

  const parts = item.message.split(item.highlightToken);

  return (
    <div
      role="region"
      aria-label="اختبار سريع للأمان الرقمي"
      className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 sm:p-5"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-center lg:gap-6">
        {/* Quoted Message */}
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 font-bold text-foreground">
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                  item.channel === 'whatsapp'
                    ? 'bg-success/10 text-success'
                    : 'bg-info/10 text-info',
                )}
              >
                {item.channel === 'whatsapp' ? (
                  <MessageCircle className="h-4 w-4" />
                ) : (
                  <MessageSquareText className="h-4 w-4" />
                )}
              </span>
              <span>{item.sender}</span>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              {/^\+?\d/.test(item.senderSub) ? (
                <bdi dir="ltr" className="font-mono font-normal text-muted-foreground tabular-nums">
                  {item.senderSub}
                </bdi>
              ) : (
                <span className="font-normal text-muted-foreground">{item.senderSub}</span>
              )}
            </span>

            <span className="tabular-nums">{item.time}</span>
          </div>

          <blockquote
            key={item.id}
            className="rounded-xl border border-border/80 bg-muted/35 p-3.5"
          >
            <p
              className={cn(
                'font-medium text-foreground',
                comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
              )}
            >
              {isRevealed && parts.length === 2 ? (
                <>
                  <BdiText text={parts[0]} />
                  <span
                    className={cn(
                      'rounded px-1 py-0.5 font-bold transition-colors',
                      item.isScam
                        ? 'bg-destructive/15 text-foreground underline decoration-destructive decoration-2 underline-offset-4'
                        : 'bg-success/15 text-foreground underline decoration-success decoration-2 underline-offset-4',
                    )}
                  >
                    <BdiText text={item.highlightToken} />
                  </span>
                  <BdiText text={parts[1]} />
                </>
              ) : (
                <BdiText text={item.message} />
              )}
            </p>
          </blockquote>
        </div>

        {/* Action / Verdict Column */}
        {!isRevealed ? (
          <div
            className="grid grid-cols-2 gap-2 lg:grid-cols-1"
            role="group"
            aria-label="اختر حكمك على الرسالة"
          >
            <button
              type="button"
              onClick={() => setChoice('scam')}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-destructive/40 bg-destructive/[0.08] px-3.5 py-2 text-xs font-extrabold text-foreground transition-colors hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              <span>فخ احتيالي</span>
            </button>
            <button
              type="button"
              onClick={() => setChoice('safe')}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-success/40 bg-success/[0.08] px-3.5 py-2 text-xs font-extrabold text-foreground transition-colors hover:bg-success/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>رسالة سليمة</span>
            </button>
          </div>
        ) : (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              'space-y-2.5 rounded-xl border p-3.5',
              isCorrect
                ? 'border-success/40 bg-success/10'
                : 'border-warning/45 bg-warning/15',
            )}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground sm:text-sm">
              {isCorrect ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              )}
              <span>
                {isCorrect
                  ? item.isScam
                    ? 'عين صاحية! كشفتَ الفخ فوراً'
                    : 'إجابة دقيقة! رسالة سليمة'
                  : 'حيلة شائعة — انتبه لها'}
              </span>
            </span>

            <p className="text-xs leading-relaxed text-foreground/90">
              <BdiText text={item.clue} />
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleNext}
                className="h-9 gap-1.5 bg-card text-xs font-bold"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>رسالة أخرى</span>
              </Button>

              <Link
                href={item.nextHref}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
              >
                <span>{item.nextLabel}</span>
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
