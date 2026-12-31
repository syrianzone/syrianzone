import { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowRight,
    ChevronDown,
    Clock,
    Compass,
    ExternalLink,
    Globe2,
    HelpCircle,
    MapPin,
    Phone,
    Share2,
    Ship,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { cn } from '@/Lib/utils';
import { StatusDot, StatusPill } from './_components/StatusPill';
import { WhatsAppIcon } from '@/Components/Icons/WhatsAppIcon';
import {
    DIRECTION_LABELS,
    SOURCE_PAGE_URL,
    crossingGroup,
    formatIntl,
    hoursLines,
    windowOpen,
    shareCrossing,
    statusOf,
    syriaMinutes,
    syriaOffsetLabel,
    windowLabel,
    type Crossing,
    type CrossingsMeta,
} from '@/Domain/crossings/crossings';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';

interface CrossingShowProps {
    crossing: Crossing;
    crossingsMeta: CrossingsMeta;
    /** Other crossings, those on the same border first. */
    related: Crossing[];
    governorate?: {
        id: string;
        nameAr: string;
    } | null;
}

function buildCrossingFaqs(crossing: Crossing): Array<{ q: string; a: string }> {
    const isPort = crossing.category === 'port';
    const kind = isPort ? 'المرفأ البحري' : 'المنفذ الحدودي';
    const hours = hoursLines(crossing);
    const hoursAnswer = crossing.openingSoon
        ? `${crossing.name} حالياً قيد الافتتاح، وسيتم تحديث ساعات العمل فور بدء التشغيل الرسمي.`
        : hours.length > 0
            ? `${hours.join(' — ')} (بتوقيت دمشق).`
            : crossing.intl
                ? 'يُرجى التواصل عبر رقم الواتساب الرسمي للتحقق من ساعات الدوام المحدّثة.'
                : 'لم تُنشر ساعات العمل لهذا المنفذ بعد.';

    const faqs: Array<{ q: string; a: string }> = [
        {
            q: `ما هي ساعات عمل ${crossing.name}؟`,
            a: hoursAnswer,
        },
        ...(crossing.intl ? [{
            q: `ما هو رقم التواصل والواتساب الرسمي لـ ${crossing.name}؟`,
            a: `رقم الواتساب الرسمي المعتمد لدى الهيئة العامة للمنافذ البرية والبحرية هو ${formatIntl(crossing.intl)}، ويمكنك مراسلته مباشرة من زر واتساب في هذه الصفحة.`,
        }] : []),
        {
            q: `ما نوع الحركة المسموحة عبر ${crossing.name}؟`,
            a: crossing.opType
                ? `نوع الحركة المعتمد حالياً في ${kind}: ${crossing.opType}.`
                : crossing.openingSoon
                    ? `${crossing.name} حالياً قيد الافتتاح ولم يُعلن بعد عن تفاصيل الحركة التشغيلية.`
                    : 'لم يُنشر نوع الحركة لهذا المنفذ بعد.',
        },
    ];

    if (crossing.country) {
        faqs.push({
            q: `مع أي دولة يربط ${crossing.name} سوريا؟`,
            a: `يربط ${crossing.name} الجمهورية العربية السورية مع ${crossing.country}${crossing.direction ? ` ضمن ${DIRECTION_LABELS[crossing.direction]}` : ''}.`,
        });
    }

    return faqs;
}

export default function CrossingShow({ crossing, crossingsMeta: meta, related, governorate = null }: CrossingShowProps) {
    const [nowMin, setNowMin] = useState<number | null>(null);
    const [tzOffset, setTzOffset] = useState<string>('GMT+3');

    useEffect(() => {
        const update = () => {
            setNowMin(syriaMinutes());
            setTzOffset(syriaOffsetLabel());
        };
        // A hidden tab skips the refresh and catches up the moment it is shown.
        const updateIfVisible = () => {
            if (!document.hidden) update();
        };
        update();
        const id = window.setInterval(updateIfVisible, 30_000);
        document.addEventListener('visibilitychange', updateIfVisible);
        return () => {
            window.clearInterval(id);
            document.removeEventListener('visibilitychange', updateIfVisible);
        };
    }, []);

    const status = statusOf(crossing, nowMin);
    const isPort = crossing.category === 'port';
    const faqs = useMemo(() => buildCrossingFaqs(crossing), [crossing]);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'المنافذ الحدودية', href: '/crossings' },
                        { label: crossing.name },
                    ]}
                    title={crossing.name}
                    meta={
                        <>
                            <StatusPill status={status} />
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                {isPort ? (
                                    <Ship className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                    <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                {DIRECTION_LABELS[crossingGroup(crossing)]}
                            </span>
                            {crossing.country && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                    <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    مع {crossing.country}
                                </span>
                            )}
                        </>
                    }
                    description={
                        <>
                            {isPort ? 'مرفأ بحري سوري رسمي' : `منفذ حدودي برّي سوري${crossing.country ? ` مع ${crossing.country}` : ''}`}
                            {crossing.opType ? ` — نوع الحركة: ${crossing.opType}.` : '.'}{' '}
                            تُحسب حالة التشغيل الآنية تلقائياً وفق توقيت دمشق ({tzOffset}).
                        </>
                    }
                    footer={
                        <div className="flex flex-wrap items-center gap-2.5">
                            {crossing.intl && (
                                <Button asChild className="gap-2 bg-success font-bold text-success-foreground hover:bg-success/90">
                                    <a href={`https://wa.me/${crossing.intl}`} target="_blank" rel="noopener noreferrer">
                                        <WhatsAppIcon className="h-4 w-4" />
                                        <span>تواصل عبر واتساب</span>
                                    </a>
                                </Button>
                            )}
                            {crossing.mapsUrl && (
                                <Button variant="outline" asChild className="gap-2">
                                    <a href={crossing.mapsUrl} target="_blank" rel="noopener noreferrer">
                                        <MapPin className="h-4 w-4" aria-hidden="true" />
                                        <span>الموقع على خرائط Google</span>
                                        <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                                    </a>
                                </Button>
                            )}
                            <Button variant="outline" asChild className="gap-2">
                                <Link href={`/crossings?c=${crossing.n}`}>
                                    <Compass className="h-4 w-4" aria-hidden="true" />
                                    <span>عرض على الخريطة</span>
                                </Link>
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => void shareCrossing(crossing)} className="gap-1.5 text-muted-foreground">
                                <Share2 className="h-4 w-4" aria-hidden="true" />
                                <span>مشاركة</span>
                            </Button>
                        </div>
                    }
                    divider
                />

                {/* Main Content */}
                <PageBody className="pt-6">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                        {/* Primary Column */}
                        <div className="space-y-6 lg:col-span-2">
                            {/* Operating Hours */}
                            <Card className="border-border/70">
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-lg font-bold">
                                        <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
                                        <span>ساعات العمل وحالة التشغيل</span>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    {crossing.override?.message && (
                                        <div className="rounded-xl bg-warning/10 p-3.5 text-sm text-warning">
                                            {crossing.override.message}
                                        </div>
                                    )}

                                    {crossing.openingSoon ? (
                                        <p className="rounded-xl bg-warning/10 p-4 text-sm text-warning">
                                            هذا المنفذ حالياً قيد الافتتاح، ولم تُحدَّد ساعات عمل رسمية بعد. يُنصح بمتابعة الإعلانات الرسمية أو التواصل عبر رقم الواتساب المعتمد.
                                        </p>
                                    ) : crossing.windows.length === 0 ? (
                                        <p className="text-sm font-semibold text-foreground">
                                            {crossing.hours_ar ?? 'ساعات العمل غير محددة.'}
                                        </p>
                                    ) : (
                                        <div className="divide-y divide-border">
                                            {crossing.windows.map((win, idx) => {
                                                const open = windowOpen(crossing, win, nowMin);
                                                return (
                                                    <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0 text-sm">
                                                        <div className="flex items-center gap-2.5">
                                                            <span
                                                                aria-hidden="true"
                                                                className={cn(
                                                                    'h-2 w-2 shrink-0 rounded-full',
                                                                    open === null
                                                                        ? 'bg-muted-foreground/40'
                                                                        : open
                                                                            ? 'bg-success'
                                                                            : 'bg-destructive',
                                                                )}
                                                            />
                                                            {open !== null && <span className="sr-only">{open ? 'مفتوح الآن' : 'مغلق الآن'}، </span>}
                                                            <span className="font-semibold text-foreground">
                                                                {win.label ? `حركة ${win.label}` : 'ساعات العمل اليومية'}
                                                            </span>
                                                        </div>
                                                        <span className="font-bold text-foreground">
                                                            {windowLabel(win)}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {crossing.opType && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/35 px-4 py-3 text-sm">
                                            <span className="text-muted-foreground">نوع الحركة المعتمدة</span>
                                            <span className="font-semibold text-foreground">{crossing.opType}</span>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            {/* FAQs */}
                            <Card className="border-border/70">
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-lg font-bold">
                                        <HelpCircle className="h-5 w-5 text-primary" aria-hidden="true" />
                                        <span>أسئلة شائعة حول {crossing.name}</span>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="divide-y divide-border">
                                    {faqs.map((faq, idx) => (
                                        <details
                                            key={idx}
                                            open={idx === 0}
                                            className="group py-3 first:pt-0 last:pb-0"
                                        >
                                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-foreground transition-colors hover:text-primary">
                                                <span>{faq.q}</span>
                                                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                                            </summary>
                                            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground pe-6">
                                                {faq.a}
                                            </p>
                                        </details>
                                    ))}
                                </CardContent>
                            </Card>
                        </div>

                        {/* Sidebar */}
                        <aside className="space-y-6">
                            {/* Contact & Technical Card */}
                            <Card className="border-border/70">
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-base font-bold">
                                        <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                                        <span>بيانات التواصل والموقع</span>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-3 text-xs">
                                    <dl className="space-y-2.5">
                                        {crossing.intl && (
                                            <div className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5">
                                                <dt className="text-muted-foreground">رقم الواتساب</dt>
                                                <dd className="font-mono font-semibold text-foreground" dir="ltr">
                                                    <a href={`https://wa.me/${crossing.intl}`} target="_blank" rel="noopener noreferrer" className="hover:text-primary">
                                                        {formatIntl(crossing.intl)}
                                                    </a>
                                                </dd>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5">
                                            <dt className="text-muted-foreground">التصنيف</dt>
                                            <dd className="font-semibold text-foreground">{isPort ? 'مرفأ بحري' : 'منفذ حدودي برّي'}</dd>
                                        </div>
                                        {crossing.country && (
                                            <div className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5">
                                                <dt className="text-muted-foreground">الدولة المقابلة</dt>
                                                <dd className="font-semibold text-foreground">{crossing.country}</dd>
                                            </div>
                                        )}
                                        {governorate && (
                                            <div className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5">
                                                <dt className="text-muted-foreground">المحافظة</dt>
                                                <dd className="font-semibold text-foreground">
                                                    <Link href={`/governorates/${governorate.id}`} className="text-primary underline decoration-dotted hover:underline">
                                                        عن محافظة {governorate.nameAr}
                                                    </Link>
                                                </dd>
                                            </div>
                                        )}
                                        {crossing.lat !== null && crossing.lon !== null && (
                                            <div className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5">
                                                <dt className="text-muted-foreground">الإحداثيات</dt>
                                                <dd className="font-mono text-foreground" dir="ltr">
                                                    {crossing.lat.toFixed(4)}, {crossing.lon.toFixed(4)}
                                                </dd>
                                            </div>
                                        )}
                                        {crossing.asOf && (
                                            <div className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5">
                                                <dt className="text-muted-foreground">آخر تحديث للبيانات</dt>
                                                <dd className="font-semibold text-foreground">{formatGregorianSyrianShort(crossing.asOf)}</dd>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between gap-2 pt-1">
                                            <dt className="text-muted-foreground">المصدر</dt>
                                            <dd className="text-end font-medium text-foreground">
                                                <a href={SOURCE_PAGE_URL} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted hover:text-primary">
                                                    {meta.source}
                                                </a>
                                            </dd>
                                        </div>
                                    </dl>
                                </CardContent>
                            </Card>

                            {/* Related Crossings */}
                            <Card className="border-border/70">
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base font-bold">منافذ ومرافئ أخرى</CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                    <div className="divide-y divide-border/60">
                                        {related.map((other) => (
                                            <Link
                                                key={other.n}
                                                href={`/crossings/${other.slug}`}
                                                className="flex items-center justify-between gap-2 rounded-lg py-2.5 first:pt-0 last:pb-0 text-sm transition-colors hover:bg-muted/40"
                                            >
                                                <div className="flex min-w-0 items-center gap-2">
                                                    <StatusDot status={statusOf(other, nowMin)} />
                                                    <span className="truncate font-semibold text-foreground">{other.name}</span>
                                                </div>
                                                {other.country && (
                                                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                                                        {other.country}
                                                    </span>
                                                )}
                                            </Link>
                                        ))}
                                    </div>
                                    <div>
                                        <Button asChild variant="outline" size="sm" className="w-full gap-1.5">
                                            <Link href="/crossings">
                                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                                <span>عرض جميع المنافذ والخريطة</span>
                                            </Link>
                                        </Button>
                                    </div>
                                </CardContent>
                            </Card>
                        </aside>
                    </div>
                </PageBody>
            </div>
        </MainLayout>
    );
}
