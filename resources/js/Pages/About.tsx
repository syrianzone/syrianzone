import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import { Heart, Code2, Sparkles, Download, Layers, Users, ExternalLink, Palette, Check, Copy } from 'lucide-react';
import { Github } from '@/Components/ui/icons';
import MainLayout from '@/Layouts/MainLayout';
import { Card, CardContent, CardHeader, CardDescription } from '@/Components/ui/card';
import { Separator } from '@/Components/ui/separator';
import { Button } from '@/Components/ui/button';
import { Logo } from '@/Components/brand/Logo';
import { notify } from '@/Lib/notify';
import { PageHeader, ReaderLayout } from '@/Components/layout';

interface BrandSwatch {
    name: string;
    hex: string;
    theme: 'nili' | 'nili-night';
    scheme: 'light' | 'dark';
    cssVar: '--primary' | '--sz-node' | '--background';
}

const BRAND_SWATCHES: BrandSwatch[] = [
    { name: 'نيلي أساسي', hex: '#3443A3', theme: 'nili', scheme: 'light', cssVar: '--primary' },
    { name: 'عقدة ذهبية', hex: '#AF7808', theme: 'nili', scheme: 'light', cssVar: '--sz-node' },
    { name: 'خلفية فاتحة', hex: '#F7F6F1', theme: 'nili', scheme: 'light', cssVar: '--background' },
    { name: 'نيلي ليلي', hex: '#939FFF', theme: 'nili-night', scheme: 'dark', cssVar: '--primary' },
    { name: 'ذهبي ليلي', hex: '#F2B53A', theme: 'nili-night', scheme: 'dark', cssVar: '--sz-node' },
    { name: 'ليل نيلي', hex: '#0E1129', theme: 'nili-night', scheme: 'dark', cssVar: '--background' },
];

interface Contributor {
    login: string;
    avatar: string;
    url: string;
    contributions: number;
}

export default function About({ contributors = [] }: { contributors?: Contributor[] }) {
    const [copiedHex, setCopiedHex] = useState<string | null>(null);

    const handleCopyHex = async (swatch: BrandSwatch) => {
        try {
            await navigator.clipboard.writeText(swatch.hex);
            setCopiedHex(swatch.hex);
            notify.success(`تم نسخ اللون ${swatch.name} (${swatch.hex})`);
            window.setTimeout(() => {
                setCopiedHex((prev) => (prev === swatch.hex ? null : prev));
            }, 1800);
        } catch {
            notify.error('تعذّر نسخ رمز اللون.');
        }
    };

    return (
        <MainLayout>
            <PageHeader
                width="narrow"
                divider
                title="عن المساحة السورية"
                description="مبادرة مجتمعية مفتوحة المصدر وغير تجارية تجمع الأدوات والبيانات السورية في مكان واحد."
            />

            <ReaderLayout>
                <div className="space-y-6" dir="rtl">
                    <Card className="border-border bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                <Sparkles className="w-5 h-5 text-primary" aria-hidden="true" />
                                عن المساحة السورية (Syrian Zone)
                            </h2>
                            <CardDescription>مبادرة تفاعلية مفتوحة وغير تجارية</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                أهلاً بكم في <strong>المساحة السورية (Syrian Zone)</strong>. هذا المشروع جهد تعاوني مفتوح المصدر يهدف إلى توفير أدوات رقمية وبيانات موثّقة وموارد مفيدة للمجتمع السوري.
                            </p>
                            <p>
                                تجمع المنصة أقساماً وأدوات متعددة في تجربة واحدة:
                            </p>
                            <ul className="list-disc list-inside space-y-1.5 ms-2">
                                <li><strong>الدولة والمرصد:</strong> عداد الوعود، والسير الذاتية للمسؤولين، ووزارات سوريا، ومجلس الشعب 2026، والحسابات الرسمية، وبوصلة سوريا، والعدالة الانتقالية.</li>
                                <li><strong>الخرائط والجغرافيا:</strong> مشوار للأماكن والفنادق، وترانزيت لخطوط النقل العام واستوديو الرسم التشاركي، ومحافظات سوريا، وأطلس السكان، والحياة البرية.</li>
                                <li><strong>اليوم والخدمات:</strong> الروزنامة، والركن الإسلامي (مواقيت الصلاة والقرآن الكريم وإذاعة القرآن)، والمنافذ الحدودية، ومحوّل الليرة، ودليل الهاتف، والتطبيقات الحكومية، ولوح الأدوات اليومية.</li>
                                <li><strong>التفاعل والهوية:</strong> الألعاب الجماعية والفردية ومنها «من هو؟» و«هل تميّزها؟»، وتقييم الحكومة، وأولويات سوريا، ودليل الهوية البصرية السورية، مع 14 مظهراً قابلاً للتخصيص.</li>
                                <li><strong>البيانات المفتوحة:</strong> واجهات برمجية عامة للقراءة فقط (<span dir="ltr">/api/v1/*</span>) وخادم MCP عام (<span dir="ltr">/mcp/public</span>) للمطورين والباحثين.</li>
                            </ul>
                            <p>
                                نسعى من خلال هذا المشروع إلى بناء مساحة رقمية تتسم بالبساطة والقيمة العالية وسهولة الوصول، وإطلاق أدوات مفتوحة تخدم السوريين في الداخل وفي الاغتراب.
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="border-border bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                <Users className="w-5 h-5 text-primary" aria-hidden="true" />
                                الفريق المؤسس
                            </h2>
                            <CardDescription>بدأ المشروع بمبادرة شخصية وتطوير من</CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="p-4 rounded-xl bg-muted/30 border border-border/50 flex flex-col">
                                <div className="flex items-center gap-3">
                                    <img
                                        src="https://github.com/hadealahmad.png?size=160"
                                        alt="هادي الأحمد"
                                        loading="lazy"
                                        className="h-14 w-14 shrink-0 rounded-full border border-border bg-muted object-cover"
                                    />
                                    <div>
                                        <h3 className="font-bold text-foreground text-base">هادي الأحمد</h3>
                                        <p className="text-xs text-muted-foreground mt-1">مؤسس ومطور رئيسي</p>
                                    </div>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                                    <a
                                        href="https://github.com/hadealahmad"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-primary font-semibold hover:underline"
                                    >
                                        <Github className="w-3.5 h-3.5" aria-hidden="true" /> hadealahmad
                                    </a>
                                    <a
                                        href="https://twitter.com/hadealahmad"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground font-semibold hover:text-primary"
                                    >
                                        @hadealahmad <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                    </a>
                                </div>
                            </div>

                            <div className="p-4 rounded-xl bg-muted/30 border border-border/50 flex flex-col">
                                <div className="flex items-center gap-3">
                                    <img
                                        src="https://github.com/sb-nour.png?size=160"
                                        alt="نور صوفناتي"
                                        loading="lazy"
                                        className="h-14 w-14 shrink-0 rounded-full border border-border bg-muted object-cover"
                                    />
                                    <div>
                                        <h3 className="font-bold text-foreground text-base">نور صوفناتي</h3>
                                        <p className="text-xs text-muted-foreground mt-1">مؤسس ومطور رئيسي</p>
                                    </div>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                                    <a
                                        href="https://github.com/sb-nour"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-primary font-semibold hover:underline"
                                    >
                                        <Github className="w-3.5 h-3.5" aria-hidden="true" /> sb-nour
                                    </a>
                                    <a
                                        href="https://twitter.com/Nour_Sofanati"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground font-semibold hover:text-primary"
                                    >
                                        @Nour_Sofanati <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                    </a>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-border bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                <Heart className="w-5 h-5 text-destructive fill-destructive/20" aria-hidden="true" />
                                المساهمون والإسنادات (Contributors)
                            </h2>
                            <CardDescription>نخص بالذكر والشكر جميع المساهمين في هذا المشروع</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">مكدوس (@macdoos)</span>
                                    <span className="text-muted-foreground">أسهم في تطوير قسم تقييم الوزراء والمسؤولين بالكامل.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">الحارث الموسى (@tirh25)</span>
                                    <span className="text-muted-foreground">أضاف قاعدة بيانات الحسابات الرسمية السورية ووثّقها.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">haiueida (@haiueida)</span>
                                    <span className="text-muted-foreground">وفّر الترجمة الكردية لصفحة الحسابات الرسمية.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">Waleed Khamees (@WaleedKhamees)</span>
                                    <span className="text-muted-foreground">أسهم في ضغط الصور وتحسين سرعة الموقع وأدائه.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">SourceM7</span>
                                    <span className="text-muted-foreground">أسهم في تطوير أطلس سوريا، وتطوير الصفحة الرئيسية وتصميمها.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">وحيد شعّار (@WaheedShaar)</span>
                                    <span className="text-muted-foreground">وفّر النسخة الهندسية DWG للعلم السوري في الهوية البصرية.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">عبد الرحمن حداد (@abd_hmh)</span>
                                    <span className="text-muted-foreground">وفّر الدليل الإرشادي لتفاصيل العلم السوري وأبعاده.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">ولاء (@walaa_akdesign)</span>
                                    <span className="text-muted-foreground">
                                        صمّمت حزمة أيقونات المعالم البصرية للمحافظات السورية (تابعها على{' '}
                                        <a href="https://x.com/walaa_akdesign" target="_blank" rel="noreferrer" className="hover:text-primary underline">X</a>
                                        {' و'}
                                        <a href="https://www.instagram.com/walaa_akdesign/" target="_blank" rel="noreferrer" className="hover:text-primary underline">Instagram</a>
                                        ).
                                    </span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">يوري دندشي (@yuri.dandashi)</span>
                                    <span className="text-muted-foreground">صمّم الشعار وأيقونة الموقع والهوية البصرية العامة.</span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">عمر البيك (@omaralbeik)</span>
                                    <span className="text-muted-foreground">
                                        طوّر عداد الوعود، وحسّن أداء الموقع وأمانه وظهوره في محركات البحث (تابعه على{' '}
                                        <a href="https://x.com/omaralbeik" target="_blank" rel="noreferrer" className="hover:text-primary underline">X</a>
                                        {' و'}
                                        <a href="https://omaralbeik.com" target="_blank" rel="noreferrer" className="hover:text-primary underline">موقعه الشخصي</a>
                                        ).
                                    </span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">Shahlaa (@shahlaapro)</span>
                                    <span className="text-muted-foreground">
                                        أعدّت وبنت{' '}
                                        <Link href="/telecom-map" className="hover:text-primary underline">خريطة اتصالات سوريا</Link>
                                        {' '}ووثّقت بيانات التغطية والألياف الضوئية والكابلات البحرية ومصادرها (تابعها على{' '}
                                        <a href="https://x.com/shahlaapro" target="_blank" rel="noreferrer" className="hover:text-primary underline">X</a>
                                        {' و'}
                                        <a href="https://shahlaa.pro" target="_blank" rel="noreferrer" className="hover:text-primary underline">موقعها الشخصي</a>
                                        ).
                                    </span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">صبحي عبد اللطيف (@Vortex955)</span>
                                    <span className="text-muted-foreground">
                                        ساهم في تطوير{' '}
                                        <Link href="/muslim/qibla" className="hover:text-primary underline">بوصلة القبلة</Link>
                                        {' و'}
                                        <Link href="/muslim/adhkar" className="hover:text-primary underline">أذكار الصباح والمساء</Link>
                                        {' '}في الركن الإسلامي، و
                                        <Link href="/games/jisr" className="hover:text-primary underline">لعبة «جسر» الجغرافية</Link>
                                        {' '}(تابعه على{' '}
                                        <a href="https://x.com/Vortex955" target="_blank" rel="noreferrer" className="hover:text-primary underline">X</a>
                                        ).
                                    </span>
                                </div>

                                <div className="p-3 bg-muted/20 rounded-lg border border-border/40">
                                    <span className="font-bold text-foreground block mb-0.5">
                                        <a href="https://www.verify-sy.com/ar" target="_blank" rel="noopener noreferrer" className="hover:text-primary underline">منصة تأكد (Verify-Sy)</a>
                                    </span>
                                    <span className="text-muted-foreground">تستند غالبية مواد التحقّق في لعبة «هل تميّزها؟» إلى تقاريرها المنشورة.</span>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {contributors.length > 0 && (
                        <Card className="border-border bg-card/50 backdrop-blur-sm">
                            <CardHeader>
                                <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                    <Github className="w-5 h-5 text-primary" aria-hidden="true" />
                                    مساهمو GitHub
                                </h2>
                            </CardHeader>
                            <CardContent>
                                <div className="flex flex-wrap gap-3">
                                    {contributors.map((c) => (
                                        <a
                                            key={c.login}
                                            href={c.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title={`${c.login}: ${c.contributions} مساهمة`}
                                            className="group flex items-center gap-2.5 rounded-full border border-border/50 bg-muted/20 py-1.5 pe-3 ps-1.5 transition-colors hover:border-primary/40 hover:bg-muted/40"
                                        >
                                            <img
                                                src={c.avatar}
                                                alt={c.login}
                                                loading="lazy"
                                                className="h-8 w-8 shrink-0 rounded-full border border-border bg-muted object-cover"
                                            />
                                            <span className="text-xs font-semibold text-foreground transition-colors group-hover:text-primary" dir="ltr">
                                                {c.login}
                                            </span>
                                            <span className="text-[11px] tabular-nums text-muted-foreground">{c.contributions}</span>
                                        </a>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    <Card id="brand-kit" className="border-border bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                <Palette className="w-5 h-5 text-primary" aria-hidden="true" />
                                هوية المنصة البصرية (المدار)
                            </h2>
                            <CardDescription>
                                حزمة الشعار والألوان والخطوط الرسمية لمنصة المساحة السورية — منفصلة عن{' '}
                                <Link href="/syid" className="text-primary hover:underline font-medium">
                                    الهوية البصرية الوطنية السورية
                                </Link>
                                .
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div
                                    data-theme="nili"
                                    data-scheme="light"
                                    style={{
                                        backgroundColor: 'hsl(var(--background))',
                                        borderColor: 'hsl(var(--border))',
                                    }}
                                    className="rounded-xl border p-5 flex flex-col items-center justify-center gap-2.5"
                                >
                                    <Logo className="h-11 w-auto" title="شعار المساحة السورية للنسخة الفاتحة" />
                                    <span
                                        style={{ color: 'hsl(var(--muted-foreground))' }}
                                        className="text-[11px] font-medium"
                                    >
                                        نيلي (فاتح)
                                    </span>
                                </div>
                                <div
                                    data-theme="nili-night"
                                    data-scheme="dark"
                                    style={{
                                        backgroundColor: 'hsl(var(--background))',
                                        borderColor: 'hsl(var(--border))',
                                    }}
                                    className="rounded-xl border p-5 flex flex-col items-center justify-center gap-2.5"
                                >
                                    <Logo className="h-11 w-auto" title="شعار المساحة السورية للنسخة الداكنة" />
                                    <span
                                        style={{ color: 'hsl(var(--muted-foreground))' }}
                                        className="text-[11px] font-medium"
                                    >
                                        ليل نيلي (داكن)
                                    </span>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {BRAND_SWATCHES.map((swatch) => {
                                    const isCopied = copiedHex === swatch.hex;
                                    return (
                                        <button
                                            key={swatch.hex}
                                            type="button"
                                            onClick={() => handleCopyHex(swatch)}
                                            aria-label={`نسخ لون ${swatch.name} ${swatch.hex}`}
                                            className="group flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-2 text-start transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <span
                                                data-theme={swatch.theme}
                                                data-scheme={swatch.scheme}
                                                style={{ backgroundColor: `hsl(var(${swatch.cssVar}))` }}
                                                className="h-6 w-6 shrink-0 rounded-md border border-border"
                                                aria-hidden="true"
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-xs font-semibold text-foreground">{swatch.name}</span>
                                                <span className="block font-mono text-[11px] text-muted-foreground" dir="ltr">
                                                    {swatch.hex}
                                                </span>
                                            </span>
                                            {isCopied ? (
                                                <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                                            ) : (
                                                <Copy className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-foreground" aria-hidden="true" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-border/50">
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                    الخطوط: <span className="font-semibold text-foreground" dir="ltr">Beiruti</span> للعناوين، و{' '}
                                    <span className="font-semibold text-foreground" dir="ltr">IBM Plex Sans Arabic</span> للنصوص.
                                    تضم الحزمة شعارات <span dir="ltr">SVG/PNG</span> وقوالب السوشال وملف <span dir="ltr">tokens.json</span>.
                                </p>
                                <Button asChild size="sm" className="gap-2 shrink-0">
                                    <a href="/downloads/syrianzone-brand-kit.zip" download="syrianzone-brand-kit.zip">
                                        <Download className="w-4 h-4" aria-hidden="true" />
                                        تنزيل الحزمة (478 KB)
                                    </a>
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-border bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                <Code2 className="w-5 h-5 text-primary" aria-hidden="true" />
                                مشروع مفتوح المصدر (MIT License)
                            </h2>
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                هذا المشروع مرخّص برخصة <strong>MIT License</strong> الحرة، وشيفرته المصدرية متاحة للجميع على منصة GitHub.
                            </p>
                            <div className="flex flex-wrap gap-3 pt-2">
                                <Button variant="outline" asChild size="sm" className="gap-2">
                                    <a href="https://github.com/syrianzone/syrianzone" target="_blank" rel="noopener noreferrer">
                                        <Github className="w-4 h-4" aria-hidden="true" />
                                        المستودع على GitHub
                                    </a>
                                </Button>
                                <Button variant="outline" asChild size="sm" className="gap-2">
                                    <Link href="/changelog">
                                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                                        سجلّ التحديثات
                                    </Link>
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-border bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                                <Layers className="w-5 h-5 text-primary" aria-hidden="true" />
                                حقوق الموارد والأيقونات (Attributions)
                            </h2>
                        </CardHeader>
                        <CardContent className="text-xs leading-relaxed text-muted-foreground space-y-2">
                            <p>الأيقونات المستعملة في أدوات المنصة ومشاريعها مأخوذة من مجموعات Streamline Icons ومتاحة بموجب رخصة Creative Commons Attribution 4.0 International (CC BY 4.0).</p>
                            <p>أيقونات واجهة المستخدم مأخوذة من Lucide عبر lucide-react بموجب رخصة ISC.</p>
                            <p>صور شخصيات «بوصلة سوريا» مصدرها Wikimedia Commons وWikipedia، أغلبها في الملكية العامة، وبعضها بموجب رخص CC BY وCC BY-SA. القائمة الكاملة بالمصادر والرخص محفوظة في ملف credits.json ضمن مجلد الصور.</p>
                            <p>بيانات الخرائط التفاعلية في «ترانزيت» و«مشوار» مستندة إلى OpenStreetMap وMapLibre GL JS بموجب رخصة ODbL / Open Data Commons.</p>
                            <p>خريطة لعبة «جسر» مبنية على بيانات Natural Earth (في الملك العام، مع تعديلات لأغراض اللعبة) وتُعرض عبر MapLibre GL JS (رخصة BSD-3-Clause) وإضافة mapbox-gl-rtl-text وخطوط IBM Plex Sans Arabic (رخصة SIL OFL 1.1).</p>
                            <p>نص مصحف المدينة بخط حفص والرسم العثماني في الركن الإسلامي من مجمع الملك فهد لطباعة المصحف الشريف، وعلامة نهاية الآية من مشروع quranpedia/ayah-markers.</p>
                            <p>بيانات أذكار الصباح والمساء من مشروع Seen-Arabic/Morning-And-Evening-Adhkar-DB (رخصة MIT) المستندة إلى «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني، وحسابات الانحراف المغناطيسي في بوصلة القبلة تعتمد على مكتبة geomagnetism (رخصة Apache-2.0) ونموذج NOAA WMM2025.</p>
                            <p>التلاوات الصوتية وتوقيتات الآيات والكلمات والحروف مقدَّمة عبر واجهة MP3Quran v4 (ملفات الصوت من cdn.mp3quran.net) مع EveryAyah مصدراً احتياطياً، ومواقيت الصلاة عبر AlAdhan API، وبيانات الطقس والمناخ من Open-Meteo وOpenWeatherMap وNASA POWER وWorld Bank Climate API، وتحديد الموقع التقريبي عبر ipwho.is.</p>
                        </CardContent>
                    </Card>
                </div>

                <div className="mt-12 text-center text-xs text-muted-foreground">
                    <Separator className="my-6" />
                    <div className="flex justify-center gap-6">
                        <Link href="/changelog" className="hover:text-primary transition-colors">سجلّ التحديثات</Link>
                        <span>•</span>
                        <Link href="/privacy" className="hover:text-primary transition-colors">سياسة الخصوصية</Link>
                        <span>•</span>
                        <Link href="/terms" className="hover:text-primary transition-colors">الشروط والأحكام</Link>
                    </div>
                </div>
            </ReaderLayout>
        </MainLayout>
    );
}
