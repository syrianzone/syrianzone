import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  ExternalLink,
  History,
  Image as ImageIcon,
  Link2,
  Mail,
  MapPin,
  PhoneCall,
  Share2,
  Users,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import ErrorBoundary from '@/Components/ErrorBoundary';
import { PageBody, PageHeader } from '@/Components/layout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import type {
  AlertGovernorateOption,
  AlertSyncStatus,
  AlertTimelineEntry,
  EmergencyAlertDetail,
} from '@/Domain/alerts/types';
import {
  categoryLabel,
  certaintyLabel,
  lifecycleMeta,
  msgTypeLabel,
  parseOfficialLines,
  safeExternalUrl,
  severityMeta,
  urgencyLabel,
} from '@/Domain/alerts/vocabulary';
import { useAlertDetail } from '@/Domain/alerts/useAlertDetail';
import { alertShareSnapshot } from '@/Domain/alerts/shareSnapshot';
import { notify } from '@/Lib/notify';
import { formatSyrianDateTime } from '@/Lib/syrian-date';
import { isShareCancelled, useCanShare } from '@/Lib/webShare';
import { cn } from '@/Lib/utils';
import { SyncStatusNotice } from './_components/SyncStatusNotice';

const AlertsMap = lazy(() =>
  import('./_components/AlertsMap').then((mod) => ({ default: mod.AlertsMap })),
);
const AlertShareCard = lazy(() => import('./_components/AlertShareCard'));
const ShareImageDialog = lazy(() => import('@/Components/share/ShareImageDialog'));

interface AlertShowProps {
  alert: EmergencyAlertDetail;
  timeline: AlertTimelineEntry[];
  sync: AlertSyncStatus;
  governorates: AlertGovernorateOption[];
}

export default function AlertShow({ alert: initialAlert, timeline: initialTimeline, sync: initialSync, governorates }: AlertShowProps) {
  const initialDetail = useMemo(() => ({
    alert: initialAlert, timeline: initialTimeline, sync: initialSync,
  }), [initialAlert, initialTimeline, initialSync]);
  const detail = useAlertDetail(initialDetail);
  const { alert, timeline, sync, refreshFailed } = detail;
  const { seo } = usePage().props as { seo?: { canonical?: string } };
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const shareSnapshot = useMemo(() => {
    if (!shareDialogOpen) return null;
    const shareAlert = alertShareSnapshot(detail.alert, Date.now());
    return { alert: shareAlert, revision: JSON.stringify(shareAlert) };
  }, [detail, shareDialogOpen]);
  const canWebShare = useCanShare(() => ({ url: 'https://syrian.zone/alerts' }));

  const sev = severityMeta(alert.severity);
  const life = lifecycleMeta(alert.lifecycle_status);
  const regionalInfo = alert.info_blocks ?? [];
  const descriptionLines = useMemo(() => parseOfficialLines(alert.description), [alert.description]);
  const instructionLines = useMemo(() => parseOfficialLines(alert.instruction), [alert.instruction]);
  const { instructionIntro, instructionSteps } = useMemo(() => {
    if (instructionLines.length > 1 && /[:：]\s*$/.test(instructionLines[0])) {
      return {
        instructionIntro: instructionLines[0],
        instructionSteps: instructionLines.slice(1),
      };
    }
    return { instructionIntro: null, instructionSteps: instructionLines };
  }, [instructionLines]);
  const hasGeometry = Boolean(alert.geojson && alert.geojson.features.length > 0);
  const sourceWebUrl = safeExternalUrl(alert.source_web_url);

  const governorateNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const gov of governorates) map.set(gov.id, gov.name_ar);
    return map;
  }, [governorates]);

  const canonicalUrl =
    seo?.canonical ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}/alerts/${alert.slug}`
      : `https://syrian.zone/alerts/${alert.slug}`);
  const shareCardUrl = useMemo(() => {
    try {
      const host = new URL(canonicalUrl).host;
      if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
        return 'syrian.zone/alerts';
      }
      return `${host}/alerts`;
    } catch {
      return 'syrian.zone/alerts';
    }
  }, [canonicalUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      notify.success('تم نسخ رابط التحذير المباشر');
    } catch {
      notify.error('تعذّر نسخ الرابط، يرجى نسخه يدوياً من شريط العنوان');
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: alert.headline,
        text: `${sev.shortLabel} — ${alert.headline}`,
        url: canonicalUrl,
      });
    } catch (err) {
      if (!isShareCancelled(err)) {
        notify.error('تعذّرت مشاركة الرابط');
      }
    }
  };

  return (
    <MainLayout>
      <PageHeader
        dir="rtl"
        breadcrumbs={[
          { label: 'الرئيسية', href: '/' },
          { label: 'الإنذار المبكر', href: '/alerts' },
          { label: alert.event },
        ]}
        title={alert.headline}
        subtitle={`جهة الإصدار: ${alert.sender_name}`}
        divider
        meta={
          <>
            <StatusBadge tone={sev.tone}>{sev.label}</StatusBadge>
            <StatusBadge tone={life.tone}>{life.label}</StatusBadge>
            <Badge variant="outline">{categoryLabel(alert.category)}</Badge>
            <Badge variant="secondary" className="font-normal">
              {msgTypeLabel(alert.msg_type)}
            </Badge>
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setShareDialogOpen(true)}
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>صورة للمشاركة</span>
            </Button>

            {canWebShare && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleNativeShare}
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>مشاركة</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={handleCopyLink}
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>نسخ الرابط</span>
            </Button>
          </div>
        }
      />

      <PageBody className="space-y-6 pt-5">
        <div dir="rtl" className="space-y-6">
          {/* Superseded or Cancelled chain banners */}
          {alert.latest_version_slug && alert.lifecycle_status === 'superseded' && (
            <Alert className="border-info/50 bg-info/15">
              <History className="h-4 w-4 text-info" aria-hidden="true" />
              <AlertTitle className="font-bold">توجد نسخة أحدث لهذا التحذير</AlertTitle>
              <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>تم استبدال هذا الإصدار بتحديث رسمي أحدث ضمن سلسلة التحذير نفسها.</span>
                <Button size="sm" variant="default" asChild>
                  <Link href={`/alerts/${alert.latest_version_slug}`}>
                    عرض أحدث إصدار
                  </Link>
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {alert.lifecycle_status === 'cancelled' && (
            <Alert className="border-border bg-muted/40">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <AlertTitle className="font-bold">هذا التحذير ملغى رسمياً</AlertTitle>
              <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {alert.msg_type === 'Cancel'
                    ? 'يمثّل هذا الإشعار قرار إلغاء رسمي لتحذير سابق.'
                    : 'أصدرت الجهة المختصة إشعار إلغاء لهذا التحذير، ويُحتفظ به هنا كسجل تاريخي.'}
                </span>
                {alert.cancelled_by_slug && (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/alerts/${alert.cancelled_by_slug}`}>
                      عرض إشعار الإلغاء
                    </Link>
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}

          {/* Outage warning when sync is degraded/down */}
          {sync.is_stale && <SyncStatusNotice sync={sync} />}
          {refreshFailed && (
            <Alert role="status">
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>
                تعذّر التحقق من تحديثات هذا التحذير. تُعرض آخر نسخة متاحة.
              </AlertDescription>
            </Alert>
          )}

          {/* Main two-column grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Main content column */}
            <div className="space-y-6 lg:col-span-8">
              {/* Safety Instructions — clean editorial numbered checklist */}
              {regionalInfo.length > 1 && (
                <section
                  aria-labelledby="alert-regions-heading"
                  className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6"
                >
                  <SectionHeading id="alert-regions-heading">تفاصيل التحذير حسب المنطقة</SectionHeading>
                  {regionalInfo.map((block, index) => (
                    <div key={index} className="space-y-2 border-t border-border/60 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-foreground">{block.area_summary || block.headline}</h3>
                        <StatusBadge tone={severityMeta(block.severity).tone}>
                          {severityMeta(block.severity).label}
                        </StatusBadge>
                      </div>
                      {block.effective_at && (
                        <p className="text-sm text-muted-foreground">يسري من {formatSyrianDateTime(block.effective_at)}</p>
                      )}
                      {block.onset_at && block.onset_at !== block.effective_at && (
                        <p className="text-sm text-muted-foreground">بداية التأثير {formatSyrianDateTime(block.onset_at)}</p>
                      )}
                      {block.expires_at && <p className="text-sm text-muted-foreground">ينتهي {formatSyrianDateTime(block.expires_at)}</p>}
                      {block.description && <p className="whitespace-pre-line text-sm leading-7">{block.description}</p>}
                      {block.instruction && (
                        <div className="space-y-1 text-sm leading-7">
                          <h4 className="font-semibold">تعليمات السلامة</h4>
                          <p className="whitespace-pre-line">{block.instruction}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}
              {regionalInfo.length <= 1 && instructionLines.length > 0 && (
                <section
                  aria-labelledby="alert-instructions-heading"
                  className="rounded-xl border border-border bg-card p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b border-border/60 pb-3.5">
                    <SectionHeading id="alert-instructions-heading" className="mb-0">
                      تعليمات السلامة
                    </SectionHeading>
                    <Link
                      href="/phonebook"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
                    >
                      <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>أرقام الطوارئ:</span>
                      <span dir="ltr" className="font-mono tabular-nums text-foreground">
                        110 · 112 · 113
                      </span>
                    </Link>
                  </div>

                  {instructionIntro && (
                    <p className="mt-3.5 text-sm leading-relaxed text-muted-foreground">
                      {instructionIntro}
                    </p>
                  )}

                  <ol className="mt-3 divide-y divide-border/50">
                    {instructionSteps.map((step, idx) => (
                      <li key={idx} className="flex items-baseline gap-3.5 py-2.5 first:pt-1 last:pb-0">
                        <span
                          dir="ltr"
                          className="w-5 shrink-0 font-mono text-xs font-semibold tabular-nums text-muted-foreground"
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-sm sm:text-[15px] leading-7 text-foreground">
                          {step}
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Official Description */}
              {regionalInfo.length <= 1 && descriptionLines.length > 0 && (
                <section
                  aria-labelledby="alert-description-heading"
                  className="rounded-xl border border-border bg-card p-4 sm:p-5"
                >
                  <SectionHeading id="alert-description-heading">
                    الوصف الرسمي للتحذير
                  </SectionHeading>
                  <div className="space-y-2.5 text-sm leading-7 text-foreground">
                    {descriptionLines.map((line, idx) => (
                      <p key={idx}>{line}</p>
                    ))}
                  </div>
                </section>
              )}

              {/* Target audience */}
              {alert.audience && (
                <section
                  aria-labelledby="alert-audience-heading"
                  className="rounded-xl border border-border bg-card p-4 sm:p-5"
                >
                  <h2
                    id="alert-audience-heading"
                    className="flex items-center gap-2 font-display text-base font-bold text-foreground"
                  >
                    <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>الفئات والمناطق المعنية</span>
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {alert.audience}
                  </p>
                </section>
              )}

              {/* Affected Areas & Interactive Map */}
              <section aria-labelledby="alert-areas-heading" className="space-y-3">
                <SectionHeading id="alert-areas-heading">
                  النطاق الجغرافي المتأثر
                </SectionHeading>

                <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                  <div className="flex flex-wrap items-start gap-2 text-sm">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <p className="font-medium text-foreground">
                        {alert.area_summary || (alert.is_nationwide ? 'عموم المناطق السورية' : 'غير محدد')}
                      </p>
                      {alert.governorates.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {alert.governorates.map((govId) => (
                            <Badge key={govId} variant="secondary" className="font-normal">
                              {governorateNames.get(govId) ?? govId}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {hasGeometry && (
                  <ErrorBoundary
                    fallback={
                      <div className="flex h-[220px] items-center justify-center rounded-xl border border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
                        تعذّر عرض الخريطة التفاعلية مؤقتاً.
                      </div>
                    }
                  >
                    <Suspense
                      fallback={
                        <div className="flex h-[320px] sm:h-[400px] items-center justify-center rounded-xl border border-border bg-muted/20 text-sm text-muted-foreground">
                          جارٍ تحميل خريطة النطاق الجغرافي…
                        </div>
                      }
                    >
                      <AlertsMap alerts={[alert]} selectedSlug={alert.slug} singleAlertMode />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </section>
            </div>

            {/* Sidebar metadata & version history */}
            <aside aria-label="البيانات الزمنية والرسمية وسجل التحديثات" className="space-y-5 lg:col-span-4">
              {/* Time Window Card */}
              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-foreground">
                  <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>الفترة الزمنية (توقيت دمشق)</span>
                </h2>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">تاريخ الإصدار</dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {formatSyrianDateTime(alert.sent_at)}
                    </dd>
                  </div>
                  {alert.effective_at && (
                    <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                      <dt className="text-muted-foreground">بدء السريان</dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatSyrianDateTime(alert.effective_at)}
                      </dd>
                    </div>
                  )}
                  {alert.onset_at && (
                    <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                      <dt className="text-muted-foreground">بداية التأثير المتوقع</dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatSyrianDateTime(alert.onset_at)}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">انتهاء الصلاحية</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {alert.expires_at ? formatSyrianDateTime(alert.expires_at) : 'غير محدد'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Official Alert Details Card */}
              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                <h2 className="font-display text-base font-bold text-foreground">
                  تفاصيل التحذير
                </h2>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">مستوى الخطورة</dt>
                    <dd className="font-semibold text-foreground">
                      {sev.label} ({sev.capLevelHint})
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">الاستعجال</dt>
                    <dd className="font-medium text-foreground">{urgencyLabel(alert.urgency)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">درجة التأكّد</dt>
                    <dd className="font-medium text-foreground">{certaintyLabel(alert.certainty)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">التصنيف</dt>
                    <dd className="font-medium text-foreground">{categoryLabel(alert.category)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">نوع الحدث</dt>
                    <dd className="font-medium text-foreground text-end">{alert.event}</dd>
                  </div>
                  {alert.contact && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="inline-flex items-center gap-1 text-muted-foreground">
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>التواصل الرسمي</span>
                      </dt>
                      <dd dir="ltr" className="font-mono text-[11px] text-foreground">
                        {alert.contact}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Official source link + share image */}
                <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full justify-start gap-2 text-xs"
                    onClick={() => setShareDialogOpen(true)}
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>صورة للمشاركة</span>
                  </Button>
                  {sourceWebUrl && (
                    <Button variant="outline" size="sm" asChild className="w-full justify-between text-xs">
                      <a href={sourceWebUrl} target="_blank" rel="noopener noreferrer">
                        <span>عرض التحذير على الموقع الرسمي</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </Button>
                  )}
                </div>
              </div>

              {/* Chronological Update History Timeline */}
              <section
                aria-labelledby="alert-timeline-heading"
                className="rounded-xl border border-border bg-card p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="alert-timeline-heading"
                    className="flex items-center gap-2 font-display text-base font-bold text-foreground"
                  >
                    <History className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>سجل تحديثات التحذير</span>
                  </h2>
                  <Badge variant="secondary" className="tabular-nums">
                    {timeline.length}
                  </Badge>
                </div>

                <ol className="space-y-0">
                  {timeline.map((entry, idx) => {
                    const entrySev = severityMeta(entry.severity);
                    const isFirst = idx === 0;
                    const isLast = idx === timeline.length - 1;
                    return (
                      <li key={entry.slug} className="flex items-stretch gap-2.5">
                        <div className="flex w-3 shrink-0 flex-col items-center" aria-hidden="true">
                          <span className={cn('w-px h-3.5 shrink-0', isFirst ? 'bg-transparent' : 'bg-border')} />
                          <span
                            className={cn(
                              'h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-card',
                              entry.is_current_view ? 'bg-primary' : 'bg-muted-foreground/70',
                            )}
                          />
                          {!isLast && <span className="w-px flex-1 bg-border" />}
                        </div>
                        <div className={cn('min-w-0 flex-1', !isLast && 'pb-3')}>
                          <div
                            className={cn(
                              'rounded-lg border p-2.5 text-xs transition-colors',
                              entry.is_current_view
                                ? 'border-primary/50 bg-primary/5'
                                : 'border-border/70 bg-muted/20 hover:border-border',
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="font-semibold text-foreground">
                                {msgTypeLabel(entry.msg_type)}
                              </span>
                              <div className="flex items-center gap-1">
                                {entry.is_latest && (
                                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                    الأحدث
                                  </Badge>
                                )}
                                {entry.is_current_view && (
                                  <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                                    الحالي
                                  </Badge>
                                )}
                              </div>
                            </div>

                            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                              {formatSyrianDateTime(entry.sent_at)} · {entrySev.shortLabel}
                            </p>

                            {entry.is_current_view ? (
                              <p className="mt-1 font-medium text-foreground line-clamp-2">
                                {entry.headline}
                              </p>
                            ) : (
                              <Link
                                href={`/alerts/${entry.slug}`}
                                className="mt-1 block font-medium text-primary hover:underline line-clamp-2"
                              >
                                {entry.headline}
                              </Link>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </aside>
          </div>

          {/* Footer sync notice + back link */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/alerts">
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>العودة إلى مركز الإنذار المبكر</span>
              </Link>
            </Button>
            {!sync.is_stale && <SyncStatusNotice sync={sync} compact />}
          </div>
        </div>
      </PageBody>

      {shareSnapshot && (
        <Suspense fallback={null}>
          <ShareImageDialog
            open={shareDialogOpen}
            onOpenChange={setShareDialogOpen}
            title="صورة للمشاركة"
            description="بطاقة مختصرة بخريطة النطاق المتأثر لتوجيه المتابعين إلى تعليمات السلامة."
            filename={`syrianzone-alert-${alert.slug}.png`}
            cardRevision={shareSnapshot.revision}
            shareTitle={alert.headline}
            allowThemeToggle
            allowFormatToggle
            defaultFormat="square"
            previewMaxWidth={440}
            analyticsModule="alerts"
            renderCard={({ themeId, format, cardRef }) => (
              <AlertShareCard
                alert={shareSnapshot.alert}
                governorates={governorates}
                shareUrl={shareCardUrl}
                themeId={themeId}
                format={format}
                cardRef={cardRef}
              />
            )}
          />
        </Suspense>
      )}
    </MainLayout>
  );
}
