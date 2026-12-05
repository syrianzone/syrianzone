import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ArrowUpLeft,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HeartHandshake,
  Mail,
  Phone,
  Share2,
} from 'lucide-react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { AMAN_SHARE_URLS } from '@/Domain/aman/tracks';
import type { AmanFirstAidContact, AmanFirstAidScenario } from '@/Domain/aman/types';
import { copyText } from '@/Lib/copy';
import { cn } from '@/Lib/utils';
import AmanShareCard from '../AmanShareCard';

interface FirstAidDetailProps {
  scenario: AmanFirstAidScenario;
  comfortMode?: boolean;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}

function ContactAction({ contact }: { contact: AmanFirstAidContact }) {
  if (contact.kind === 'phone') {
    const href = contact.href ?? `tel:${contact.value}`;
    return (
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <a
          href={href}
          dir="ltr"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground tabular-nums transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{contact.value}</span>
        </a>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 gap-1.5 rounded-xl"
          onClick={() => void copyText(contact.value, { successMessage: 'تم نسخ الرقم' })}
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          <span>نسخ</span>
        </Button>
      </div>
    );
  }

  if (contact.kind === 'email') {
    const href = contact.href ?? `mailto:${contact.value}`;
    return (
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <a
          href={href}
          dir="ltr"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{contact.value}</span>
        </a>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 gap-1.5 rounded-xl"
          onClick={() => void copyText(contact.value, { successMessage: 'تم نسخ البريد الإلكتروني' })}
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          <span>نسخ</span>
        </Button>
      </div>
    );
  }

  const href = contact.href ?? '#';
  const isInternal = href.startsWith('/');

  if (isInternal) {
    return (
      <div className="pt-1">
        <Link
          href={href}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-bold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span>{contact.value}</span>
          <ArrowUpLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="pt-1">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-bold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <span dir="ltr">{contact.value}</span>
        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
      </a>
    </div>
  );
}

export default function FirstAidDetail({
  scenario,
  comfortMode = false,
  headingRef,
}: FirstAidDetailProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({});

  const completedCount = scenario.immediateSteps.filter((_, i) => Boolean(doneSteps[i])).length;
  const totalSteps = scenario.immediateSteps.length;
  const pct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

  const toggleStep = (index: number) => {
    setDoneSteps((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const shareUrl = `${AMAN_SHARE_URLS.firstAid}?case=${scenario.id}`;
  const shareText = [
    `طوارئ الحساب — ${scenario.title}`,
    scenario.calmReassurance,
    ...scenario.immediateSteps.map((step, i) => `${i + 1}. ${step.title}`),
    shareUrl,
  ].join('\n');

  return (
    <section aria-labelledby="first-aid-active-title" className="space-y-5">
      <Card className="overflow-hidden rounded-3xl border-border bg-card shadow-xs">
        <div className="border-b border-border bg-muted/25 p-5 md:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5" aria-live="polite">
              <h2
                id="first-aid-active-title"
                ref={headingRef}
                tabIndex={-1}
                className="font-display text-2xl font-extrabold leading-snug text-foreground focus:outline-none md:text-[28px]"
              >
                {scenario.title}
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {scenario.subtitle}
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setShareOpen(true)}
              className="min-h-11 shrink-0 gap-2 self-start rounded-xl bg-card font-bold"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>مشاركة الخطوات</span>
            </Button>
          </div>

          <div className="mt-4 space-y-3">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3"
            >
              <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <p
                className={cn(
                  'font-semibold text-foreground',
                  comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                )}
              >
                {scenario.calmReassurance}
              </p>
            </div>

            <div
              role="progressbar"
              aria-label="تقدّم خطوات الإنقاذ الفوري"
              aria-valuemin={0}
              aria-valuemax={totalSteps}
              aria-valuenow={completedCount}
              className="h-2 w-full overflow-hidden rounded-full bg-border/80"
            >
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  pct >= 100 ? 'bg-success' : 'bg-primary',
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        <CardContent className="space-y-3 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <h3 id="first-aid-steps-heading" className="text-base font-extrabold text-foreground">
              اضغط على كل خطوة بعد تنفيذها
            </h3>
            {completedCount === totalSteps && (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                <span>أكملتَ خطوات الإنقاذ</span>
              </span>
            )}
          </div>

          <ol className="space-y-2.5">
            {scenario.immediateSteps.map((step, index) => {
              const isDone = Boolean(doneSteps[index]);

              return (
                <li key={`${scenario.id}-step-${index}`}>
                  <button
                    type="button"
                    aria-pressed={isDone}
                    onClick={() => toggleStep(index)}
                    className={cn(
                      'group flex w-full items-start gap-3.5 rounded-2xl border-2 p-4 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                      isDone
                        ? 'border-success/45 bg-success/[0.07]'
                        : 'border-border bg-background/60 hover:border-primary/45 hover:bg-card',
                    )}
                  >
                    <span
                      dir="ltr"
                      aria-hidden="true"
                      className={cn(
                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold tabular-nums transition-colors',
                        isDone
                          ? 'bg-success text-success-foreground'
                          : 'bg-primary text-primary-foreground',
                      )}
                    >
                      {isDone ? <Check className="h-4 w-4" /> : index + 1}
                    </span>

                    <span className="min-w-0 flex-1 space-y-1">
                      <span
                        className={cn(
                          'block font-extrabold text-foreground',
                          isDone && 'line-through decoration-muted-foreground/60',
                          comfortMode ? 'text-lg leading-snug' : 'text-base leading-snug',
                        )}
                      >
                        {step.title}
                      </span>
                      <span
                        className={cn(
                          'block text-muted-foreground',
                          comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                        )}
                      >
                        {step.detail}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      {/* Do Not Do Warning Panel */}
      <section aria-labelledby="first-aid-donot-heading">
        <div className="space-y-3 rounded-3xl border border-destructive/30 bg-destructive/[0.05] p-5 md:p-6">
          <h3
            id="first-aid-donot-heading"
            className="flex items-center gap-2 font-display text-lg font-extrabold text-foreground"
          >
            <Ban className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <span>تجنّب فعل هذا الآن</span>
          </h3>
          <ul className="space-y-2">
            {scenario.doNotDo.map((warning, index) => (
              <li
                key={`${scenario.id}-avoid-${index}`}
                className={cn(
                  'flex items-start gap-2.5 text-foreground',
                  comfortMode ? 'text-base leading-8' : 'text-sm leading-relaxed',
                )}
              >
                <span
                  aria-hidden="true"
                  className="mt-2 h-2 w-2 shrink-0 rounded-full bg-destructive"
                />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Verified Reporting Contacts */}
      <section aria-labelledby="first-aid-contacts-heading" className="space-y-3">
        <h3
          id="first-aid-contacts-heading"
          className="font-display text-lg font-extrabold text-foreground"
        >
          قنوات التبليغ والمساعدة الموثوقة
        </h3>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {scenario.contacts.map((contact, index) => (
            <Card key={`${scenario.id}-contact-${index}`} className="rounded-2xl border-border bg-card">
              <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-foreground sm:text-base">
                    {contact.label}
                  </p>
                  {contact.note && (
                    <p className="text-xs leading-relaxed text-muted-foreground">{contact.note}</p>
                  )}
                </div>
                <ContactAction contact={contact} />
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <ShareImageDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        title="مشاركة بطاقة طوارئ الحساب"
        description="احفظ خطوات الطوارئ كصورة واضحة أو شاركها مع العائلة عبر واتساب."
        filename={`syrianzone-aman-first-aid-${scenario.id}.png`}
        shareTitle={scenario.title}
        shareText={shareText}
        allowFormatToggle
        defaultFormat="story"
        analyticsModule="aman-first-aid"
        renderCard={({ themeId, format, cardRef }) => (
          <AmanShareCard
            ref={cardRef}
            themeKey={themeId}
            format={format}
            moduleLabel="طوارئ الحساب"
            shareUrl="syrian.zone/aman/first-aid"
            eyebrow="خطوات الإنقاذ الفوري"
            headline={scenario.title}
            body={scenario.calmReassurance}
            highlightLabel="الخطوة الأولى الآن"
            highlightValue={scenario.immediateSteps[0]?.title}
            footerLabel="خطة إنقاذ فورية"
            badgeTone="destructive"
          />
        )}
      />
    </section>
  );
}
