import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronLeft, Link2, QrCode, RotateCcw, ScanLine, ShieldCheck, Square } from 'lucide-react';
import { AmanLinksIcon } from '@/Components/Icons/ProjectIcons';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { PageBody, PageHeader } from '@/Components/layout';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { checkAmanLink, type AmanLinkResult } from '@/Domain/aman/links';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import LinkResult from './_components/LinkResult';
import { qrWebLink } from './_lib/qrWebLink';
import { useQrCamera } from './_lib/useQrCamera';

type Scan = { phase: 'checking'; url: string }
    | { phase: 'result'; url: string; result: AmanLinkResult }
    | { phase: 'error'; url: string; message: string }
    | { phase: 'non-web' };

const cameraMessages = {
    stopped: 'توقفت الكاميرا. يمكنك فتحها من جديد لمتابعة المسح.',
    insecure: 'يحتاج تشغيل الكاميرا إلى اتصال HTTPS. افتح الصفحة عبر عنوان آمن.',
    unsupported: 'الكاميرا غير متاحة هنا. افتح الصفحة في متصفّح جهازك مباشرةً.',
    denied: 'لم يُمنح إذن الكاميرا. اسمح باستخدامها من إعدادات الموقع في المتصفّح، ثم حاول مجدداً.',
    missing: 'لم يعثر المتصفّح على كاميرا متاحة.',
    busy: 'تعذّر تشغيل الكاميرا. أغلق التطبيقات الأخرى التي تستخدمها ثم حاول مجدداً.',
    failed: 'تعذّر بدء المسح بالكاميرا. حاول مجدداً.',
} as const;

const corners = [
    'start-0 top-0 rounded-ss-2xl border-s-[3px] border-t-[3px]',
    'end-0 top-0 rounded-se-2xl border-e-[3px] border-t-[3px]',
    'start-0 bottom-0 rounded-es-2xl border-s-[3px] border-b-[3px]',
    'end-0 bottom-0 rounded-ee-2xl border-e-[3px] border-b-[3px]',
];

const HOW_IT_WORKS_FAQ = [
    {
        id: 'how-qr-works',
        question: 'كيف يعمل فاحص رمز QR في «أمان»؟',
        answer: 'يقرأ المتصفّح رمز QR محلياً من الكاميرا دون فتح الرابط تلقائياً. إذا احتوى الرمز على عنوان موقع ويب، يُرسَل الرابط وحده للفحص ومقارنته مع أدلة المساحة السورية الموثّقة وقوائم التحذير من الاحتيال والتصيّد لتقرأ النتيجة قبل زيارته.',
    },
    {
        id: 'camera-privacy',
        question: 'هل تُرسل صور الكاميرا أو الفيديو إلى الخادم؟',
        answer: 'لا. تبقى صورة الكاميرا داخل جهازك بالكامل ولا يُرفع أي إطار أو فيديو إلى خوادمنا. تتوقف الكاميرا تلقائياً فور التقاط الرمز أو عند إخفاء الصفحة أو مغادرتها، كما لا نحتفظ بسجل الروابط التي تفحصها.',
    },
    {
        id: 'non-web-qr',
        question: 'ماذا يحدث عند مسح رمز QR لا يحتوي على رابط موقع (مثل Wi-Fi أو رمز دفع)؟',
        answer: 'تتجاهل الأداة الرموز التي لا تحمل رابط موقع ويب — مثل شبكات Wi-Fi أو بيانات الدفع أو النصوص الخاصة — وتبقي محتواها على جهازك دون إرساله إلى أي جهة.',
    },
    {
        id: 'result-meanings',
        question: 'ماذا تعني حالات وألوان نتيجة الفحص؟',
        answer: 'اللون الأخضر يعني أن الرابط مطابق لمدخل مُدرج في أدلة المساحة السورية — لكن وجود الرابط ضمن دليل رسمي لا يعني بالضرورة أن كل محتوى الموقع الخارجي آمن. اللون الأزرق يشير إلى مطابقة النطاق الرئيسي فقط أو انتمائه لنطاق حكومي سوري (.gov.sy) دون إدراج الصفحة المحددة. اللون الرمادي يعني أن الرابط غير مدرج ولا يوجد عليه تحذير معروف حالياً، وعدم وجود تحذير لا يعني أن الرابط موثوق أو آمن. أما اللون الأصفر أو الأحمر فيدل على وجود تنبيه أو تحذير احتيال أو تصيّد معروف ويجب تجنّب فتحه.',
    },
    {
        id: 'qr-scams',
        question: 'كيف أحمي نفسي من رموز QR المزيّفة والمحتالة؟',
        answer: 'لا تثق بأي ملصق QR في مكان عام أو رسالة تدّعي تحديث محفظة أو استلام مساعدة قبل فحص رابطه. راقب اسم النطاق الحقيقي الذي يظهر بعد المسح، ولا تُدخل كلمات المرور أو رموز التحقق (OTP) أو بيانات المحفظة في أي صفحة غير موثّقة.',
    },
] as const;

export default function AmanQr() {
    const [scan, setScan] = useState<Scan | null>(null);
    const request = useRef<AbortController | null>(null);
    const outcomeRef = useRef<HTMLDivElement>(null);

    async function lookup(url: string) {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setScan({ phase: 'checking', url });
        try {
            const result = await checkAmanLink(url, controller.signal);
            if (!controller.signal.aborted) setScan({ phase: 'result', url, result });
        } catch (cause) {
            if (controller.signal.aborted) return;
            const message = apiFieldErrors(cause).url || apiErrorMessage(cause, 'تعذّر فحص الرابط. حاول مجدداً.');
            setScan({ phase: 'error', url, message });
            notify.error(message);
        }
    }

    const camera = useQrCamera((text) => {
        const url = qrWebLink(text);
        if (url) void lookup(url);
        else setScan({ phase: 'non-web' });
    });
    const scanning = camera.state === 'scanning';
    const starting = camera.state === 'requesting';
    const cameraMessage = camera.state in cameraMessages ? cameraMessages[camera.state as keyof typeof cameraMessages] : '';
    const phase = scan?.phase;

    useEffect(() => () => request.current?.abort(), []);
    useEffect(() => {
        if (phase === 'result' || phase === 'non-web' || phase === 'error') {
            outcomeRef.current?.focus({ preventScroll: true });
            outcomeRef.current?.scrollIntoView({ block: 'nearest' });
        }
    }, [phase]);

    function start() {
        request.current?.abort();
        setScan(null);
        void camera.start();
    }

    return (
        <MainLayout>
            <PageHeader title="فحص رمز QR"
                description="امسح رمز الاستجابة السريعة وتحقّق من مصدر الرابط والتحذيرات المعروفة قبل فتحه."
                breadcrumbs={[{ label: 'أمان', href: '/aman' }, { label: 'فحص رمز QR' }]} />
            <PageBody className="space-y-8">
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-7">
                    <section aria-labelledby="aman-qr-camera" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                    <div className="flex items-center justify-between gap-3 p-4 sm:px-5">
                        <h2 id="aman-qr-camera" className="flex items-center gap-2 font-display text-xl font-extrabold">
                            <ScanLine className="size-5 text-primary" aria-hidden="true" /> ماسح الرموز
                        </h2>
                        <p role="status" className="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                            {scanning ? 'الكاميرا تعمل' : starting ? 'بانتظار الإذن' : 'الكاميرا متوقفة'}
                        </p>
                    </div>

                    <div className="relative isolate mx-3 grid aspect-[4/3] place-items-center overflow-hidden rounded-xl border border-border bg-muted/35 sm:mx-4 sm:aspect-[16/10]">
                        <video ref={camera.videoRef} playsInline muted aria-hidden="true"
                            className={cn('absolute inset-0 size-full object-cover', !scanning && 'opacity-0')} />
                        <div ref={camera.guideRef} aria-hidden="true"
                            className={cn('relative grid aspect-square w-[58%] max-w-[16rem] place-items-center text-primary',
                                scanning && 'rounded-2xl shadow-[0_0_0_32rem_hsl(var(--background)/0.58)]')}>
                            {corners.map((corner) => (
                                <span key={corner} className={cn('absolute size-8 border-primary sm:size-10', corner)} />
                            ))}
                            {!scanning && (
                                <span className="grid size-[57%] place-items-center rounded-[28%] border border-primary/20 bg-primary/10">
                                    {scan ? <Check className="size-[48%]" /> : <QrCode className="size-[52%]" strokeWidth={1.5} />}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                        <p className="text-sm text-muted-foreground" role="status">
                            {scanning ? 'ضع الرمز كاملاً داخل الإطار.' : scan ? 'تم التقاط الرمز.' : 'تلتقط الأداة الرمز تلقائياً داخل الإطار.'}
                        </p>
                        {starting || scanning ? (
                            <Button type="button" variant="outline" className="min-h-11" onClick={camera.stop}>
                                <Square aria-hidden="true" className="size-4" /> {starting ? 'إلغاء' : 'إيقاف الكاميرا'}
                            </Button>
                        ) : (
                            <Button type="button" className="min-h-11 w-full sm:w-auto" onClick={start}>
                                {scan ? <RotateCcw aria-hidden="true" className="size-4" /> : <Camera aria-hidden="true" className="size-4" />}
                                {scan ? 'مسح رمز آخر' : cameraMessage ? 'إعادة المحاولة' : 'فتح الكاميرا'}
                            </Button>
                        )}
                    </div>
                </section>

                <div ref={outcomeRef} tabIndex={-1} className="min-w-0 scroll-mt-[calc(var(--sz-navbar-h)+1rem)] space-y-4 focus:outline-none">
                    {cameraMessage && (
                        <Alert variant="warning">
                            <Camera className="size-5 shrink-0" aria-hidden="true" />
                            <AlertDescription>{cameraMessage}</AlertDescription>
                        </Alert>
                    )}

                    {!scan ? (
                        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="aman-qr-start">
                            <h2 id="aman-qr-start" className="font-display text-xl font-extrabold">كيف تمسح الرمز؟</h2>
                            <ol className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
                                <li className="flex items-start gap-3"><Camera className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />افتح الكاميرا واسمح للمتصفّح باستخدامها.</li>
                                <li className="flex items-start gap-3"><ScanLine className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />وجّه الكاميرا نحو الرمز حتى يظهر كاملاً داخل الإطار.</li>
                                <li className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />اقرأ نتيجة الفحص هنا قبل زيارة الرابط.</li>
                            </ol>
                            <p className="mt-4 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
                                تبقى صورة الكاميرا على جهازك. يُرسل الرابط المستخرج فقط إلى أمان للفحص.
                            </p>
                        </section>
                    ) : scan.phase === 'non-web' ? (
                        <Alert variant="info" role="status">
                            <QrCode aria-hidden="true" className="size-5 shrink-0" />
                            <div className="space-y-2">
                                <AlertTitle>التقطنا رمزاً بلا رابط ويب</AlertTitle>
                                <AlertDescription>تتحقق هذه الأداة من روابط المواقع التي تحملها رموز QR.</AlertDescription>
                            </div>
                        </Alert>
                    ) : (
                        <>
                            <section aria-labelledby="aman-qr-captured" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                                <h2 id="aman-qr-captured" className="flex items-center gap-2 font-display text-lg font-extrabold">
                                    <Link2 className="size-4 text-primary" aria-hidden="true" /> الرابط الملتقط
                                </h2>
                                <bdi dir="ltr" className="mt-3 block max-h-28 overflow-auto rounded-lg bg-muted/50 p-3 text-start text-sm [overflow-wrap:anywhere]">{scan.url}</bdi>
                            </section>
                            {scan.phase === 'checking' && <p role="status" className="text-sm text-muted-foreground">جارٍ فحص الرابط في أدلة المساحة السورية…</p>}
                            {scan.phase === 'error' && (
                                <Alert variant="warning">
                                    <div className="space-y-3">
                                        <AlertDescription>{scan.message}</AlertDescription>
                                        <Button type="button" variant="outline" className="min-h-11" onClick={() => { void lookup(scan.url); }}>أعد فحص الرابط</Button>
                                    </div>
                                </Alert>
                            )}
                            {scan.phase === 'result' && <LinkResult result={scan.result} />}
                        </>
                    )}

                    <a
                        href="/aman/links"
                        className="group flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <div className="flex items-start gap-3.5">
                            <span
                                aria-hidden="true"
                                className="grid size-12 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/40 transition-colors group-hover:border-primary/30 group-hover:bg-primary/10"
                            >
                                <AmanLinksIcon className="size-7" />
                            </span>
                            <div className="min-w-0 space-y-1">
                                <h2 className="font-display text-lg font-extrabold text-foreground transition-colors group-hover:text-primary sm:text-xl">
                                    أدخل رابطاً يدوياً
                                </h2>
                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    لديك رابط في رسالة أو منشور بدون رمز QR؟ ألصقه مباشرةً للتحقّق من مصدره والتحذيرات المعروفة.
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-border/70 pt-3.5 text-sm font-semibold text-primary">
                            <span>فتح فاحص الروابط</span>
                            <ChevronLeft
                                aria-hidden="true"
                                className="size-4 shrink-0 transition-transform group-hover:-translate-x-1"
                            />
                        </div>
                    </a>
                </div>
                </div>

                <section aria-labelledby="aman-qr-how-it-works" className="space-y-4 pt-2">
                    <SectionHeading
                        id="aman-qr-how-it-works"
                        description="تفاصيل عن آلية مسح الرموز، وخصوصية الكاميرا، ومعاني النتائج."
                    >
                        كيف يعمل فحص رمز QR؟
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
