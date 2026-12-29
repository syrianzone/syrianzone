import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ChevronLeft,
    CircleHelp,
    Globe,
    Landmark,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { warningLabels, type AmanLinkResult } from '@/Domain/aman/links';
import { cn } from '@/Lib/utils';

const sourceNames: Record<string, string> = {
    syrian_zone: 'المساحة السورية',
    codex: 'دليل المشاريع المفتوحة المصدر',
    gov_web: 'مرصد المواقع الحكومية',
    syofficial: 'الحسابات الرسمية',
    ministries: 'دليل الوزارات',
    sites: 'دليل المواقع',
    govapps: 'دليل التطبيقات الحكومية والمالية',
    crossings: 'المنافذ الحدودية',
    abroad: 'دليل السوريين في الخارج',
    phonebook: 'دليل الأرقام',
    currency: 'صفحة العملة السورية',
    jobs: 'فرص العمل',
    syid: 'أرشيف الهوية البصرية',
};

const exactMatchLabels: Partial<Record<AmanLinkResult['matches'][number]['kind'], string>> = {
    account: 'رابط حساب مطابق',
    reference: 'مرجع مذكور في الصفحة',
    project_repo: 'مستودع المشروع المنشور',
    project_site: 'موقع المشروع المدرج',
    project_docs: 'توثيق المشروع المدرج',
};

type VerdictTone = 'destructive' | 'warning' | 'success' | 'info' | 'neutral';

interface Verdict {
    tone: VerdictTone;
    badge: string;
    title: string;
    summary: string;
    icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const toneStyles: Record<VerdictTone, {
    cardBorder: string;
    headerBg: string;
    iconBox: string;
    badgeVariant: 'destructive' | 'warning' | 'success' | 'info' | 'secondary';
}> = {
    destructive: {
        cardBorder: 'border-destructive/40',
        headerBg: 'bg-[color-mix(in_oklab,hsl(var(--destructive))_10%,hsl(var(--card)))]',
        iconBox: 'border-destructive/25 bg-destructive/15 text-destructive',
        badgeVariant: 'destructive',
    },
    warning: {
        cardBorder: 'border-warning/45',
        headerBg: 'bg-[color-mix(in_oklab,hsl(var(--warning))_10%,hsl(var(--card)))]',
        iconBox: 'border-warning/30 bg-warning/15 text-warning',
        badgeVariant: 'warning',
    },
    success: {
        cardBorder: 'border-success/40',
        headerBg: 'bg-[color-mix(in_oklab,hsl(var(--success))_10%,hsl(var(--card)))]',
        iconBox: 'border-success/25 bg-success/15 text-success',
        badgeVariant: 'success',
    },
    info: {
        cardBorder: 'border-info/40',
        headerBg: 'bg-[color-mix(in_oklab,hsl(var(--info))_10%,hsl(var(--card)))]',
        iconBox: 'border-info/25 bg-info/15 text-info',
        badgeVariant: 'info',
    },
    neutral: {
        cardBorder: 'border-border',
        headerBg: 'bg-muted/35',
        iconBox: 'border-border bg-card text-muted-foreground',
        badgeVariant: 'secondary',
    },
};

export function resolveVerdict(result: AmanLinkResult): Verdict {
    if (result.warning) {
        if (result.warning.category === 'suspicious') {
            return {
                tone: 'warning',
                badge: warningLabels.suspicious,
                title: 'انتبه — رابط مشبوه',
                summary: 'ورد تنبيه من فريق أمان حول هذا الرابط. تجنّب إدخال أي بيانات شخصية أو مالية قبل التحقّق من مصدره.',
                icon: AlertTriangle,
            };
        }

        const dangerTitles: Record<'phishing' | 'scam' | 'malware', string> = {
            phishing: 'تحذير خطير — رابط تصيّد معروف',
            scam: 'تحذير خطير — رابط احتيالي معروف',
            malware: 'تحذير خطير — رابط لبرمجيات ضارّة',
        };

        return {
            tone: 'destructive',
            badge: warningLabels[result.warning.category],
            title: dangerTitles[result.warning.category],
            summary: 'لا تفتح هذا الرابط ولا تُدخل فيه كلمات المرور أو رموز التحقق (OTP) أو بيانات المحفظة.',
            icon: ShieldAlert,
        };
    }

    const syrianZone = result.matches.find(match => match.source === 'syrian_zone');
    if (syrianZone) {
        return {
            tone: 'success',
            badge: 'المساحة السورية',
            title: syrianZone.match === 'exact' ? 'رابط رسمي للمساحة السورية' : 'نطاق تابع للمساحة السورية',
            summary: 'هذا العنوان يتبع مباشرةً لمنصة المساحة السورية ولم يظهر عليه أي تحذير.',
            icon: ShieldCheck,
        };
    }

    const project = result.matches.some(match => match.source === 'codex');
    if (project) {
        return {
            tone: 'success',
            badge: 'مشروع مفتوح المصدر',
            title: 'رابط مدرج في دليل المشاريع',
            summary: 'هذا الرابط مطابق لمدخل منشور في دليل المشاريع المفتوحة المصدر على المساحة السورية، دون أن يعني ذلك فحص كل محتوى الموقع الخارجي أو ضمان أمانه.',
            icon: ShieldCheck,
        };
    }

    const exact = result.matches.some(match => match.match === 'exact' && match.kind !== 'reference');
    if (exact) {
        return {
            tone: 'success',
            badge: 'مُدرج في الأدلة',
            title: 'رابط مطابق في أدلة المساحة السورية',
            summary: 'هذا الرابط مطابق لما هو منشور في أدلة المساحة السورية أدناه دون تحذير معروف حالياً. إدراجه في دليل رسمي يثبت تطابق العنوان فقط، ولا يعني بالضرورة أن كل محتوى الموقع الخارجي آمن.',
            icon: ShieldCheck,
        };
    }

    if (result.matches.some(match => match.match === 'host')) {
        return {
            tone: 'info',
            badge: 'مطابقة النطاق فقط',
            title: 'النطاق معروف — الصفحة غير مدرجة',
            summary: 'النطاق الرئيسي مُدرج في أدلتنا، لكن هذه الصفحة الفرعية غير مُدرجة بشكل مستقل، وإدراج النطاق لا يضمن أمان جميع صفحاته أو محتواه. راجع الرابط جيداً قبل المتابعة.',
            icon: result.government_namespace ? Landmark : Globe,
        };
    }

    if (result.matches.length > 0) {
        return {
            tone: 'info',
            badge: 'مذكور كمرجع',
            title: 'رابط مذكور كمرجع في إحدى الصفحات',
            summary: 'ورد هذا الرابط كمصدر أو مرجع داخل إحدى صفحات المساحة السورية، وليس كحساب أو بوابة رسمية معتمدة، ولا يعني ذكره ضمان أمان محتواه.',
            icon: Globe,
        };
    }

    if (result.government_namespace) {
        return {
            tone: 'info',
            badge: 'نطاق حكومي .gov.sy',
            title: 'نطاق حكومي سوري',
            summary: 'ينتهي هذا النطاق بـ .gov.sy المخصّص للجهات الحكومية السورية، غير أنه غير مدرج حالياً في أدلتنا، وعدم وجود تحذير لا يعني بالضرورة أن كل محتواه آمن.',
            icon: Landmark,
        };
    }

    return {
        tone: 'neutral',
        badge: 'غير مدرج في الأدلة',
        title: 'رابط غير معروف في أدلتنا',
        summary: 'لم نعثر على هذا الرابط في أدلة المساحة السورية، ولم يظهر عليه تحذير معروف حالياً. عدم وجود تحذير لا يعني أن الرابط موثوق أو آمن.',
        icon: CircleHelp,
    };
}

function formatSourceCount(count: number): string {
    if (count === 1) return 'مصدر واحد';
    if (count === 2) return 'مصدران';
    if (count >= 3 && count <= 10) return `${count} مصادر`;
    return `${count} مصدراً`;
}

export function hasPunycodeLabel(host: string): boolean {
    return host.toLowerCase().split('.').some(label => label.startsWith('xn--'));
}

export default function LinkResult({ result }: { result: AmanLinkResult }) {
    const verdict = resolveVerdict(result);
    const style = toneStyles[verdict.tone];
    const VerdictIcon = verdict.icon;
    const hasWarning = Boolean(result.warning);
    const isPunycodeHost = hasPunycodeLabel(result.host);

    return (
        <section
            aria-labelledby="aman-link-result"
            className={cn('overflow-hidden rounded-2xl border bg-card shadow-sm', style.cardBorder)}
        >
            <div className={cn('space-y-3 border-b border-border/60 p-4 sm:p-5', style.headerBg)}>
                <div className="flex items-start gap-3.5">
                    <span
                        aria-hidden="true"
                        className={cn('grid size-11 shrink-0 place-items-center rounded-xl border', style.iconBox)}
                    >
                        <VerdictIcon className="size-5" aria-hidden={true} />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                        <Badge variant={style.badgeVariant}>{verdict.badge}</Badge>
                        <h2 id="aman-link-result" className="font-display text-xl font-extrabold leading-snug text-foreground sm:text-2xl">
                            {verdict.title}
                        </h2>
                    </div>
                </div>

                <div className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-card/90 px-3 py-1.5">
                    <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <bdi dir="ltr" className="truncate font-mono text-xs font-semibold text-foreground sm:text-sm">
                        {result.host}
                    </bdi>
                </div>

                <p className="text-sm leading-relaxed text-foreground/90">{verdict.summary}</p>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
                {result.warning && (
                    <Alert variant={result.warning.category === 'suspicious' ? 'warning' : 'destructive'} role="status">
                        <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                        <div className="space-y-1.5">
                            <AlertTitle>{warningLabels[result.warning.category]}</AlertTitle>
                            <AlertDescription className="space-y-2 text-foreground/90">
                                {result.warning.note && <p>{result.warning.note}</p>}
                                <p className="text-xs text-muted-foreground">
                                    {result.warning.scope === 'host'
                                        ? 'يشمل هذا التحذير جميع صفحات النطاق المعروض.'
                                        : 'ينطبق هذا التحذير على الرابط الذي فحصته تحديداً.'}
                                    {' · '}المصدر: فريق أمان
                                    {result.warning.reviewed_at && <> · <bdi dir="ltr" className="whitespace-nowrap">{result.warning.reviewed_at}</bdi></>}
                                </p>
                            </AlertDescription>
                        </div>
                    </Alert>
                )}

                {isPunycodeHost && (
                    <Alert variant="warning">
                        <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                        <div className="space-y-1">
                            <AlertTitle>نطاق بأحرف دولية أو غير لاتينية (IDN / Punycode)</AlertTitle>
                            <AlertDescription className="text-foreground/90">
                                يحتوي هذا العنوان على أحرف غير لاتينية مُحوَّلة إلى الصيغة التقنية (<bdi dir="ltr" className="font-mono font-semibold">xn--</bdi>). قد يكون نطاقاً عربياً مشروعاً، لكنه يُستخدم أيضاً لانتحال المواقع الرسمية بأحرف متشابهة بصرياً — دقّق في اسم النطاق جيداً قبل فتحه.
                            </AlertDescription>
                        </div>
                    </Alert>
                )}

                {result.government_namespace && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-[color-mix(in_oklab,hsl(var(--info))_7%,hsl(var(--card)))] px-3.5 py-2.5 text-sm text-foreground">
                        <Landmark aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info" />
                        <p className="leading-relaxed">
                            ينتهي النطاق بـ <bdi dir="ltr" className="font-mono font-semibold">.gov.sy</bdi>، وهو النطاق الرسمي المخصّص للجهات الحكومية السورية.
                            {hasWarning
                                ? ' ومع ذلك، يسري التحذير النشط أعلاه — تجنّب فتح الرابط حتى يزول التحذير.'
                                : ' انتماؤه لهذا النطاق لا يضمن وحده أمان كل صفحة أو محتوى داخله.'}
                        </p>
                    </div>
                )}

                {result.matches.length > 0 ? (
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-foreground">
                                {hasWarning ? 'ورود سابق في الأدلة (يسري التحذير أعلاه)' : 'أين ورد الرابط في أدلتنا؟'}
                            </h3>
                            <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                {formatSourceCount(result.matches.length)}
                            </span>
                        </div>
                        {hasWarning && (
                            <p className="text-xs leading-relaxed text-destructive font-medium">
                                رغم ورود هذا الرابط أو نطاقه في الأدلة أدناه، يتغلب التحذير المنشور أعلاه — تجنّب فتحه أو إدخال أي بيانات فيه.
                            </p>
                        )}
                        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-background/40">
                            {result.matches.map(match => {
                                const matchLabel = match.match === 'host'
                                    ? match.source === 'syrian_zone' ? 'نطاق تابع للمساحة السورية' : 'مطابقة النطاق فقط'
                                    : exactMatchLabels[match.kind] ?? 'رابط مطابق تماماً';

                                return (
                                    <li key={`${match.source}:${match.href}:${match.name}`}>
                                        <Link
                                            href={match.href}
                                            className="group flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                                        >
                                            <span className="min-w-0 space-y-0.5">
                                                <span className="block break-words text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                                                    {match.name}
                                                </span>
                                                <span className="block text-xs text-muted-foreground">
                                                    {sourceNames[match.source] ?? match.source} · {matchLabel}
                                                </span>
                                            </span>
                                            <ChevronLeft
                                                aria-hidden="true"
                                                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                                            />
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                        {!hasWarning && (
                            <p className="text-xs leading-relaxed text-muted-foreground">
                                توضح هذه المراجع موضع إدراج الرابط في المساحة السورية فقط؛ وجود الرابط في دليل رسمي لا يعني بالضرورة أن كل محتوى الموقع الخارجي آمن، فمحتوى أي صفحة قد يتغير أو يتعرّض للاختراق.
                            </p>
                        )}
                    </div>
                ) : !hasWarning ? (
                    <div className="space-y-2 rounded-xl border border-border/80 bg-muted/30 p-3.5 text-xs leading-relaxed text-muted-foreground">
                        <p className="font-semibold text-foreground">نصيحة سريعة قبل فتح أي رابط غير معروف:</p>
                        <ul className="list-disc space-y-1 ps-4">
                            <li>دقّق في تهجئة اسم النطاق بحثاً عن أحرف مبدّلة أو امتداد مختلف.</li>
                            <li>لا تُدخل كلمات المرور أو رمز التحقق (OTP) أو بيانات شام كاش في رابط وصلك عبر رسالة.</li>
                        </ul>
                    </div>
                ) : null}
            </div>
        </section>
    );
}
