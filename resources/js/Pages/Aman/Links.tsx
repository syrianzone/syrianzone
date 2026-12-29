import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
    CheckCircle2,
    ChevronLeft,
    Flag,
    Globe,
    Link2,
    Loader2,
    Lock,
    Search,
    ShieldCheck,
    X,
} from 'lucide-react';
import { AmanQrIcon } from '@/Components/Icons/ProjectIcons';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { PageBody, PageHeader } from '@/Components/layout';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import { checkAmanLink, reportAmanLink, type AmanLinkResult } from '@/Domain/aman/links';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import LinkResult from './_components/LinkResult';

const HOW_IT_WORKS_FAQ = [
    {
        id: 'how-it-works',
        question: 'كيف يفحص «أمان» الروابط دون فتحها؟',
        answer: 'عند إدخال الرابط، يقارن فاحص الروابط النطاق والمسار مباشرةً مع أدلة المساحة السورية الموثّقة وقوائم التحذير المعتمدة دون زيارة الموقع أو تحميل محتواه. يتيح ذلك التحقّق السريع والآمن من مصدر الرابط قبل أن تضغط عليه.',
    },
    {
        id: 'result-meanings',
        question: 'ماذا تعني حالات وألوان نتيجة الفحص؟',
        answer: 'اللون الأخضر يعني أن الرابط مطابق لمدخل مُدرج في أدلة المساحة السورية — لكن وجود الرابط ضمن دليل رسمي لا يعني بالضرورة أن كل محتوى الموقع الخارجي آمن. اللون الأزرق يشير إلى مطابقة جزئية للنطاق الرئيسي فقط أو انتمائه لنطاق حكومي سوري (.gov.sy) دون إدراج الصفحة المحددة. اللون الرمادي يعني أن الرابط غير مدرج في أدلتنا ولا يوجد عليه تحذير معروف حالياً، وعدم وجود تحذير لا يعني أن الرابط موثوق أو آمن. أما اللون الأصفر أو الأحمر فيدل على وجود تنبيه أو تحذير احتيال أو تصيّد معروف ويجب تجنّب فتح الرابط.',
    },
    {
        id: 'sources-checked',
        question: 'ما الأدلة والقوائم التي يعتمد عليها فاحص الروابط؟',
        answer: 'يراجع الفاحص تلقائياً مرصد المواقع الحكومية السورية، دليل الوزارات والحسابات الرسمية الموثّقة، دليل المواقع السورية، دليل التطبيقات الحكومية والمالية، المنافذ الحدودية، دليل السوريين في الخارج، مراجع دليل الأرقام والعملة السورية، فرص العمل، ودليل المشاريع المفتوحة المصدر، إضافةً إلى تحذيرات فريق أمان وبلاغات المستخدمين التي تمت مراجعتها.',
    },
    {
        id: 'privacy',
        question: 'هل يحفظ الموقع الروابط التي أفحصها؟',
        answer: 'لا. عمليات الفحص مجهولة بالكامل؛ لا نحتفظ بسجل الروابط التي تفحصها ولا نربطها بحساب أو عنوان IP. يُحفظ الرابط فقط إذا اخترت بنفسك الضغط على «بلّغ عن رابط مشبوه» لإرساله إلى فريق أمان للمراجعة اليدوية. ومع ذلك، تجنّب دائماً لصق روابط تسجيل الدخول أو استعادة كلمة المرور الخاصة بك.',
    },
    {
        id: 'spotting-scams',
        question: 'كيف أميّز الروابط الاحتيالية وانتحال المواقع المالية والرسمية؟',
        answer: 'دقّق في اسم النطاق الحقيقي قبل أول شرطة مائلة (/)، فالمحتالون يستخدمون أسماء شبيهة جداً بالمواقع الرسمية أو المحافظ المالية بدلاً من القنوات المعتمدة المدرجة في دليل التطبيقات الحكومية والمالية. لا تشارك رمز التحقق (OTP) أو بيانات المحفظة عبر أي رابط يصلك في رسالة، واستخدم أداة فحص رمز QR قبل مسح أي رمز مطبوع أو مرسل.',
    },
] as const;

function QrScannerCard({ compact = false }: { compact?: boolean }) {
    return (
        <a
            href="/aman/qr"
            className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
        >
            <div className="flex items-start gap-3.5">
                <span
                    aria-hidden="true"
                    className="grid size-12 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/40 transition-colors group-hover:border-primary/30 group-hover:bg-primary/10"
                >
                    <AmanQrIcon className="size-7" />
                </span>
                <div className="min-w-0 space-y-1">
                    <h2 className="font-display text-lg font-extrabold text-foreground transition-colors group-hover:text-primary sm:text-xl">
                        امسح رمز QR بالكاميرا
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                        {compact
                            ? 'لديك رمز مطبوع أو مرسل؟ افحص رابطه بالكاميرا قبل فتحه.'
                            : 'لديك رمز استجابة سريعة مطبوع أو في رسالة؟ وجّه الكاميرا نحوه لتفحص رابطه ومصدره قبل فتحه، مع بقاء الصورة على جهازك.'}
                    </p>
                </div>
            </div>

            <div className="flex items-center justify-between border-t border-border/70 pt-3.5 text-sm font-semibold text-primary">
                <span>فتح ماسح رموز QR</span>
                <ChevronLeft
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform group-hover:-translate-x-1"
                />
            </div>
        </a>
    );
}

export default function AmanLinks() {
    const [url, setUrl] = useState('');
    const [checkedUrl, setCheckedUrl] = useState('');
    const [result, setResult] = useState<AmanLinkResult | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [isReporting, setIsReporting] = useState(false);
    const [reportingBusy, setReportingBusy] = useState(false);
    const [reported, setReported] = useState(false);
    const [note, setNote] = useState('');

    const requestRef = useRef<AbortController | null>(null);
    const outcomeRef = useRef<HTMLDivElement>(null);

    useEffect(() => () => requestRef.current?.abort(), []);

    useEffect(() => {
        if (result) {
            outcomeRef.current?.focus({ preventScroll: true });
            outcomeRef.current?.scrollIntoView({ block: 'nearest' });
        }
    }, [result]);

    async function runCheck(rawInput: string) {
        const submitted = rawInput.trim();
        if (!submitted) return;

        requestRef.current?.abort();
        const controller = new AbortController();
        requestRef.current = controller;

        setBusy(true);
        setError('');
        setResult(null);
        setIsReporting(false);
        setReported(false);
        setNote('');

        try {
            const data = await checkAmanLink(submitted, controller.signal);
            if (controller.signal.aborted) return;
            setCheckedUrl(submitted);
            setResult(data);
        } catch (cause) {
            if (controller.signal.aborted) return;
            const field = apiFieldErrors(cause).url;
            const message = field || apiErrorMessage(cause, 'تعذّر فحص الرابط. حاول مجدداً.');
            setError(message);
            if (!field) notify.error(message);
        } finally {
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    function check(event: FormEvent) {
        event.preventDefault();
        void runCheck(url);
    }

    function clearInput() {
        requestRef.current?.abort();
        setBusy(false);
        setUrl('');
        setError('');
        setResult(null);
        setIsReporting(false);
        setReported(false);
        setNote('');
    }

    async function report(event: FormEvent) {
        event.preventDefault();
        setReportingBusy(true);
        try {
            await reportAmanLink(checkedUrl, note.trim());
            notify.success('وصل البلاغ إلى فريق أمان.');
            setReported(true);
            setIsReporting(false);
        } catch (cause) {
            notify.error(apiErrorMessage(cause, 'تعذّر إرسال البلاغ.'));
        } finally {
            setReportingBusy(false);
        }
    }

    return (
        <MainLayout>
            <PageHeader
                title="فحص الروابط"
                description="ألصق أي رابط وتحقّق من مصدره في أدلة المساحة السورية والتحذيرات المعروفة قبل فتحه."
                breadcrumbs={[{ label: 'أمان', href: '/aman' }, { label: 'فحص الروابط' }]}
            />
            <PageBody className="space-y-6">
                {/* Primary full-width link checker card */}
                <section
                    aria-labelledby="aman-link-form-heading"
                    className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
                >
                    <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6">
                        <h2 id="aman-link-form-heading" className="flex items-center gap-2 font-display text-xl font-extrabold">
                            <Link2 className="size-5 text-primary" aria-hidden="true" /> فاحص الروابط
                        </h2>
                        <p
                            role="status"
                            className="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                        >
                            {busy ? 'جارٍ الفحص…' : result ? 'اكتمل الفحص' : 'جاهز للفحص'}
                        </p>
                    </div>

                    <div className="mx-3 rounded-xl border border-border bg-muted/35 p-4 sm:mx-5 sm:p-5">
                        <form onSubmit={check} className="space-y-2.5">
                            <Label htmlFor="aman-link-url" className="text-sm font-semibold">
                                الرابط أو اسم النطاق
                            </Label>
                            <div className="flex flex-col gap-2.5 sm:flex-row">
                                <div dir="ltr" className="relative min-w-0 flex-1">
                                    <Globe
                                        aria-hidden="true"
                                        className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="aman-link-url"
                                        dir="ltr"
                                        type="text"
                                        inputMode="url"
                                        autoComplete="url"
                                        spellCheck={false}
                                        autoCapitalize="off"
                                        placeholder="https://example.com"
                                        value={url}
                                        onChange={event => {
                                            setUrl(event.target.value);
                                            setError('');
                                            setResult(null);
                                            setIsReporting(false);
                                            setReported(false);
                                        }}
                                        required
                                        maxLength={32768}
                                        readOnly={busy || reportingBusy}
                                        aria-invalid={Boolean(error)}
                                        aria-describedby={error ? 'aman-link-error' : 'aman-link-help'}
                                        className="h-12 min-w-0 bg-card pe-10 ps-10 text-start text-sm sm:text-base"
                                    />
                                    {url && !busy && !reportingBusy && (
                                        <button
                                            type="button"
                                            onClick={clearInput}
                                            aria-label="مسح الرابط"
                                            className="absolute end-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <X className="size-4" aria-hidden="true" />
                                        </button>
                                    )}
                                </div>
                                <Button
                                    type="submit"
                                    className="h-12 min-w-[9.5rem] sm:shrink-0"
                                    disabled={busy || reportingBusy || !url.trim()}
                                >
                                    {busy ? (
                                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                                    ) : (
                                        <Search aria-hidden="true" className="size-4" />
                                    )}
                                    {busy ? 'جارٍ الفحص…' : 'افحص الرابط'}
                                </Button>
                            </div>
                            {error && (
                                <p id="aman-link-error" role="alert" className="text-sm font-medium text-destructive">
                                    {error}
                                </p>
                            )}
                        </form>
                    </div>

                    <div className="flex items-start gap-2.5 px-4 py-3.5 sm:px-6">
                        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                        <p id="aman-link-help" className="text-sm leading-relaxed text-muted-foreground">
                            لا نفتح الرابط ولا نحفظ سجل فحصك. تجنّب لصق روابط تسجيل الدخول أو استعادة كلمة المرور الخاصة بك.
                        </p>
                    </div>
                </section>

                {/* Outcome / Guidance + QR Scanner Card */}
                <div
                    ref={outcomeRef}
                    tabIndex={-1}
                    className="scroll-mt-[calc(var(--sz-navbar-h)+1rem)] focus:outline-none"
                >
                    <div role="status" className="sr-only">
                        {busy ? 'جارٍ فحص الرابط.' : result ? 'ظهرت نتيجة الفحص.' : ''}
                    </div>

                    {busy ? (
                        <section
                            aria-busy="true"
                            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm"
                        >
                            <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                            <p className="text-sm font-medium text-muted-foreground">
                                جارٍ فحص الرابط في أدلة المساحة السورية وقوائم التحذير…
                            </p>
                        </section>
                    ) : result ? (
                        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                            <LinkResult result={result} />

                            <div className="min-w-0 space-y-4">
                                {reported ? (
                                    <Alert variant="success" role="status">
                                        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                                        <div className="space-y-1">
                                            <AlertTitle>تم إرسال البلاغ للمراجعة</AlertTitle>
                                            <AlertDescription className="text-foreground/90">
                                                شكراً لمساعدتك في حماية الآخرين. سيراجع فريق أمان الرابط يدوياً قبل نشر أي تحذير.
                                            </AlertDescription>
                                        </div>
                                    </Alert>
                                ) : isReporting ? (
                                    <form
                                        onSubmit={report}
                                        className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm"
                                    >
                                        <div className="space-y-1">
                                            <h3 className="font-display text-lg font-extrabold text-foreground">
                                                الإبلاغ عن رابط مشبوه
                                            </h3>
                                            <p className="text-xs leading-relaxed text-muted-foreground">
                                                سيُرسل الرابط الذي فحصته مع ملاحظتك إلى فريق أمان. تجنّب كتابة أي بيانات شخصية.
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="aman-report-note">سبب الاشتباه (اختياري)</Label>
                                            <Textarea
                                                id="aman-report-note"
                                                maxLength={600}
                                                value={note}
                                                disabled={reportingBusy}
                                                placeholder="مثال: رسالة تدّعي تحديث محفظة وتطلب رمز التحقق..."
                                                onChange={event => setNote(event.target.value)}
                                            />
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            <Button type="submit" className="min-h-11" disabled={reportingBusy}>
                                                {reportingBusy ? 'جارٍ الإرسال…' : 'إرسال البلاغ'}
                                            </Button>
                                            <Button
                                                type="button"
                                                className="min-h-11"
                                                variant="ghost"
                                                disabled={reportingBusy}
                                                onClick={() => setIsReporting(false)}
                                            >
                                                إلغاء
                                            </Button>
                                        </div>
                                    </form>
                                ) : (
                                    <section className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
                                        <div className="space-y-1">
                                            <h3 className="font-display text-lg font-extrabold text-foreground">
                                                هل تشكّ في أن هذا الرابط احتيالي؟
                                            </h3>
                                            <p className="text-sm leading-relaxed text-muted-foreground">
                                                أرسله لفريق أمان لمراجعته يدوياً وإضافة تحذير عام يحمي غيرك.
                                            </p>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="min-h-11 w-full sm:w-auto"
                                            onClick={() => setIsReporting(true)}
                                        >
                                            <Flag aria-hidden="true" className="size-4" /> بلّغ عن رابط مشبوه
                                        </Button>
                                    </section>
                                )}

                                <QrScannerCard compact />
                            </div>
                        </div>
                    ) : (
                        <div className="grid gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                            <section
                                className="flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-5 sm:p-6"
                                aria-labelledby="aman-links-start"
                            >
                                <div>
                                    <h2 id="aman-links-start" className="font-display text-xl font-extrabold">
                                        كيف تفحص رابطاً؟
                                    </h2>
                                    <ol className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
                                        <li className="flex items-start gap-3">
                                            <Link2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                                            انسخ الرابط أو اسم الموقع الذي وصلك دون أن تفتحه.
                                        </li>
                                        <li className="flex items-start gap-3">
                                            <Search className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                                            ألصقه في حقل الفحص أعلاه واضغط «افحص الرابط».
                                        </li>
                                        <li className="flex items-start gap-3">
                                            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                                            اقرأ نتيجة الفحص والتحذيرات ومصدر الرابط قبل زيارته.
                                        </li>
                                    </ol>
                                </div>
                                <p className="mt-4 border-t border-border/70 pt-3.5 text-sm leading-relaxed text-muted-foreground">
                                    تُطابق الأداة الرابط مع أدلة المساحة السورية وقوائم التحذير دون زيارته أو حفظه.
                                </p>
                            </section>

                            <QrScannerCard />
                        </div>
                    )}
                </div>

                <section aria-labelledby="aman-links-how-it-works" className="space-y-4 pt-2">
                    <SectionHeading
                        id="aman-links-how-it-works"
                        description="تفاصيل عن آلية التحقّق من الروابط، ومعاني النتائج، والخصوصية."
                    >
                        كيف يعمل فحص الروابط؟
                    </SectionHeading>

                    <Accordion type="multiple">
                        {HOW_IT_WORKS_FAQ.map(item => (
                            <AccordionItem key={item.id} value={item.id}>
                                <AccordionTrigger className="px-4 py-3.5 text-sm font-bold sm:px-5 sm:text-base">
                                    {item.question}
                                </AccordionTrigger>
                                <AccordionContent className="px-4 pb-4 pt-3 text-sm leading-relaxed text-muted-foreground sm:px-5">
                                    <p>{item.answer}</p>
                                </AccordionContent>
                            </AccordionItem>
                        ))}
                    </Accordion>
                </section>
            </PageBody>
        </MainLayout>
    );
}
