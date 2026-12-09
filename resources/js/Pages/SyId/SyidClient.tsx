import React, { useState, useMemo, Suspense, useEffect, useRef } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowLeft, Download, Copy, Check, ExternalLink, Map as MapIcon, FileDown, Tag, Eye, Info, HelpCircle
} from 'lucide-react';
import { Button } from "@/Components/ui/button";
import { PageBody, PageHeader } from "@/Components/layout";
import { notify } from '@/Lib/notify';
import { trackEvent } from '@/Lib/analyticsConsent';
import { copyText } from '@/Lib/copy';
import { MEDIA_BASE } from '@/Domain/govapps/media';
import { SYID_FACTS, type SyidFacts } from '@/Domain/syid/facts';
import { FlagProportionsDiagram } from './_components/FlagProportionsDiagram';
import { MeayarDesignSystemSection } from './_components/MeayarDesignSystemSection';
import { Card, CardContent } from "@/Components/ui/card";
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/Components/ui/accordion";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/Components/ui/dialog";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@/Components/ui/tabs";
import { featureToSVG } from './featureToSVG';
import { GOVERNORATES, getGovernorateNameAr } from '@/Domain/geography/governorates';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/Components/ui/select";

const SyriaMap = React.lazy(() => import('./SyriaMap'));

const HAYYAKUM_WEIGHTS = [
    { nameAr: 'خفيف (Light)', file: 'HayyakumAllah-Light', weightLabel: '300' },
    { nameAr: 'عادي (Regular)', file: 'HayyakumAllah-Regular', weightLabel: '400' },
    { nameAr: 'متوسط (Medium)', file: 'HayyakumAllah-Medium', weightLabel: '500' },
    { nameAr: 'عريض (Bold)', file: 'HayyakumAllah-Bold', weightLabel: '700' },
];



// Landmark artwork per governorate, in the shared table's display order.
const GOVERNORATE_ARTWORK: Record<string, { landmark: string; file: string }> = {
    damascus: { landmark: 'السيف الدمشقي', file: 'damascus-sword.svg' },
    'rural-damascus': { landmark: 'غوطة ريف دمشق', file: 'rif-dimashq-ghouta.svg' },
    aleppo: { landmark: 'قلعة حلب', file: 'aleppo-citadel.svg' },
    homs: { landmark: 'ساعة حمص', file: 'homs-clock.svg' },
    hama: { landmark: 'نواعير حماة', file: 'hama-norias.svg' },
    latakia: { landmark: 'قوس النصر', file: 'latakia-triumph-arch.svg' },
    tartus: { landmark: 'جزيرة أرواد', file: 'tartous-arwad.svg' },
    idlib: { landmark: 'رويحة إدلب', file: 'idlib-ruweiha.svg' },
    'deir-ez-zor': { landmark: 'الجسر المعلق', file: 'deir-ez-zor-bridge.svg' },
    raqqa: { landmark: 'بوابة بغداد', file: 'raqqa-baghdad-gate.svg' },
    hasakah: { landmark: 'جسر عين ديوار', file: 'hasakah-ain-diwar.svg' },
    daraa: { landmark: 'المسجد العمري', file: 'daraa-omari-mosque.svg' },
    sweida: { landmark: 'قنوات السويداء', file: 'sweida-qanawat.svg' },
    quneitra: { landmark: 'بيت صيدا', file: 'quneitra-beit-saida.svg' },
};

const GOVERNORATE_ICONS = GOVERNORATES.flatMap((governorate) => {
    const artwork = GOVERNORATE_ARTWORK[governorate.id];
    return artwork ? [{ name: governorate.nameAr, ...artwork }] : [];
});

const POSTER_THEMES = [
    {
        id: 'default',
        name: 'Classic',
        primary: '#04018c',
        bg: '#ffffff',
    },
    {
        id: 'forest',
        name: 'Forest',
        primary: '#054239',
        bg: '#edebe0',
    },
    {
        id: 'wheat',
        name: 'Golden Wheat',
        primary: '#988561',
        bg: '#fdfbf7',
    },
    {
        id: 'umber',
        name: 'Deep Umber',
        primary: '#6b1f2a',
        bg: '#fdf8f8',
    },
    {
        id: 'charcoal',
        name: 'Charcoal',
        primary: '#161616',
        bg: '#ffffff',
    }
];


const recolorSvg = (content: string, primaryColor: string, bgColor: string): string => {
    let res = content.replace(/#04018c/gi, primaryColor);
    res = res.replace(/fill:\s*#(?:fff|ffffff)/gi, `fill: ${bgColor}`);
    res = res.replace(/fill="#(?:fff|ffffff)"/gi, `fill="${bgColor}"`);
    return res;
};

interface SyidClientProps {
    syid?: SyidFacts;
}

export default function SyidClient({ syid }: SyidClientProps) {
    const facts = syid ?? SYID_FACTS;
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [geoJsonData, setGeoJsonData] = useState<any>(null);
    const [selectedGov, setSelectedGov] = useState<string>("full");
    const [mapLoaded, setMapLoaded] = useState(false);
    const [loadingMap, setLoadingMap] = useState(false);
    const [loadFontPreview, setLoadFontPreview] = useState(false);
    const [activePosterTheme, setActivePosterTheme] = useState<string>('default');
    const [svgContents, setSvgContents] = useState<Record<string, string>>({});
    const [posterSectionVisible, setPosterSectionVisible] = useState(false);
    const posterGridRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (posterSectionVisible) return;
        const el = posterGridRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') {
            setPosterSectionVisible(true);
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setPosterSectionVisible(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '300px 0px' },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [posterSectionVisible]);

    useEffect(() => {
        if (!posterSectionVisible) return;
        let cancelled = false;
        const loadSvgs = async () => {
            const loaded: Record<string, string> = {};
            let failed = 0;
            await Promise.all(
                GOVERNORATE_ICONS.map(async (icon) => {
                    try {
                        const res = await fetch(`/syid-assets/icons/governorates/with-frame/${encodeURIComponent(icon.file)}`);
                        // A 404 page or proxy error is not artwork: fall back to the static <img>.
                        if (!res.ok || !(res.headers.get('content-type') ?? '').includes('svg')) {
                            throw new Error(`icon ${icon.file}: ${res.status}`);
                        }
                        const text = await res.text();
                        loaded[icon.file] = text;
                    } catch {
                        failed += 1;
                    }
                })
            );
            if (cancelled) return;
            setSvgContents(loaded);
            // The icons are the poster's artwork: a failed load draws a hole in it,
            // which the visitor only notices after downloading.
            if (failed > 0) {
                notify.error(`تعذّر تحميل ${failed} من أيقونات المحافظات، وسيظهر الشعار ناقصاً`);
            }
        };
        loadSvgs();
        return () => { cancelled = true; };
    }, [posterSectionVisible]);




    const loadMapData = async () => {
        if (geoJsonData || loadingMap) {
            setMapLoaded(true);
            return;
        }
        setLoadingMap(true);
        try {
            const res = await fetch('/assets/population/syria_provinces_opt.geojson');
            const data = await res.json();
            setGeoJsonData(data);
            setMapLoaded(true);
        } catch {
            notify.error('تعذّر تحميل بيانات الخريطة');
        } finally {
            setLoadingMap(false);
        }
    };

    const governorates = useMemo(() => {
        if (!geoJsonData) return [];
        return geoJsonData.features
            .map((f: any) => ({
                id: f.properties.province_name,
                nameAr: getGovernorateNameAr(f.properties.province_name)
            }))
            .sort((a: any, b: any) => a.nameAr.localeCompare(b.nameAr, 'ar'));
    }, [geoJsonData]);

    const handleExportSVG = async () => {
        if (!geoJsonData) {
            await loadMapData();
        }
        if (!geoJsonData) return;

        let svgString = "";
        let filename = "";

        if (selectedGov === "full") {
            svgString = featureToSVG(geoJsonData);
            filename = "خريطة_سوريا_كاملة.svg";
        } else {
            const feature = geoJsonData.features.find((f: any) => f.properties.province_name === selectedGov);
            if (!feature) return;
            svgString = featureToSVG(feature);
            const nameAr = getGovernorateNameAr(selectedGov);
            filename = `خريطة_سوريا_${nameAr}.svg`;
        }

        const blob = new Blob([svgString], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        // Revoking in the same task can cancel the download in some browsers.
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        trackEvent('syid_asset_action', { action: 'export_map', format: 'svg', slug: selectedGov });
        notify.success('حُمّل ملف SVG بنجاح');
    };

    const handleExportGeoJSON = async () => {
        if (!geoJsonData) {
            await loadMapData();
        }
        if (!geoJsonData) return;

        let dataToExport = geoJsonData;
        let filename = "syria_provinces.geojson";

        if (selectedGov !== "full") {
            const feature = geoJsonData.features.find((f: any) => f.properties.province_name === selectedGov);
            if (!feature) return;
            dataToExport = { type: "FeatureCollection", features: [feature] };
            const nameAr = getGovernorateNameAr(selectedGov);
            filename = `خريطة_سوريا_${nameAr}.geojson`;
        }

        const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        // Revoking in the same task can cancel the download in some browsers.
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        trackEvent('syid_asset_action', { action: 'export_map', format: 'geojson', slug: selectedGov });
        notify.success('حُمّل ملف GeoJSON بنجاح');
    };

    const copyToClipboard = async (
        text: string,
        key: string,
        colorMeta?: { format: 'hex' | 'hsl' | 'cmyk' | 'oklch'; slug: string },
    ) => {
        const copied = await copyText(text, { successMessage: `نُسخ النص: ${text}` });
        if (!copied) return;
        if (colorMeta) {
            trackEvent('syid_asset_action', {
                action: 'copy_color',
                format: colorMeta.format,
                slug: colorMeta.slug,
            });
        }
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 2000);
    };

    return (
        <div className="min-h-screen bg-background text-foreground transition-colors" dir="rtl">
            <PageHeader
                title="عناصر الهوية البصرية السورية"
                description="دليل متكامل للمواد الرقمية والملفات الرسمية المتصلة بالهوية البصرية السورية: الشعار والعلم ولوحات الألوان والخطوط وأيقونات المحافظات."
                divider
                actions={
                    <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
                        <a
                            href="https://syrianidentity.sy"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <span>الموقع الرسمي</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                    </Button>
                }
            />

            <PageBody className="pt-6 space-y-12">

                <section aria-labelledby="syid-hub-links-heading">
                    <h2 id="syid-hub-links-heading" className="sr-only">صفحات الشعار والعلم المخصّصة</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <Link
                            href="/syid/logo"
                            className="group flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary/50 transition-colors shadow-2xs"
                        >
                            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/30 p-2.5">
                                <img
                                    src={facts.logo.hero_image.path}
                                    alt={facts.logo.hero_image.alt_ar}
                                    width={80}
                                    height={80}
                                    className="h-full w-full object-contain"
                                />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                                <h3 className="text-base sm:text-lg font-bold text-foreground group-hover:text-primary transition-colors">
                                    شعار الجمهورية العربية السورية (العقاب الذهبي)
                                </h3>
                                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                                    تحميل الشعار بالنسخ الذهبية والأحادية مع دلالاته الرسمية وضوابط استخدامه.
                                </p>
                                <p dir="ltr" className="text-[11px] font-mono text-muted-foreground text-end">
                                    SVG · PNG 4K (3840×3840) · PDF
                                </p>
                            </div>
                            <ArrowLeft className="h-4 w-4 text-muted-foreground group-hover:text-primary shrink-0" aria-hidden="true" />
                        </Link>

                        <Link
                            href="/syid/flag"
                            className="group flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary/50 transition-colors shadow-2xs"
                        >
                            <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/30 p-2 overflow-hidden">
                                <img
                                    src={facts.flag.hero_image.path}
                                    alt={facts.flag.hero_image.alt_ar}
                                    width={96}
                                    height={64}
                                    className="h-full w-full object-contain rounded-sm"
                                />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                                <h3 className="text-base sm:text-lg font-bold text-foreground group-hover:text-primary transition-colors">
                                    علم سوريا الجديد: النسخ والتحميل والنسب
                                </h3>
                                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                                    نسخ إيموجي العلم 🇸🇾 وتحميل الملفات والنسب الهندسية 2:3 وأكواد الألوان والخلفيات.
                                </p>
                                <p dir="ltr" className="text-[11px] font-mono text-muted-foreground text-end">
                                    SVG · PNG 4K (3840×2560) · DWG
                                </p>
                            </div>
                            <ArrowLeft className="h-4 w-4 text-muted-foreground group-hover:text-primary shrink-0" aria-hidden="true" />
                        </Link>
                    </div>

                    {/* Many visitors searching «هوية سورية» want civil-ID card services rather
                        than state visual-identity assets: route them cleanly to /govapps/civic
                        and the new civil-ID launch tracker at /promises/40. */}
                    <div
                        role="note"
                        aria-labelledby="syid-civil-id-callout-heading"
                        className="mt-5 rounded-xl border border-border bg-muted/30 p-4 sm:p-5 space-y-3"
                    >
                        <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <Info className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="space-y-1 min-w-0">
                                <h3 id="syid-civil-id-callout-heading" className="text-sm sm:text-base font-bold text-foreground">
                                    تبحث عن البطاقة الشخصية (الهوية المدنية) أو خدمات السجل المدني؟
                                </h3>
                                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                                    تختص هذه الصفحة بملفات الهوية البصرية الرسمية للدولة السورية (الشعار والعلم والألوان والخطوط وأيقونات المحافظات). أما خدمات البطاقة الشخصية وقيود النفوس وحجز مواعيد السجل المدني فتتوفر مباشرةً عبر الروابط الآتية:
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 ps-0 sm:ps-12">
                            <Link
                                href="/govapps/civic"
                                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs sm:text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                            >
                                <span>تطبيق الشؤون المدنية الرسمي لحجز المواعيد والوثائق</span>
                                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            </Link>
                            <Link
                                href="/promises/40"
                                className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
                            >
                                <span>متابعة موعد إطلاق البطاقة الشخصية الجديدة</span>
                                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>
                    </div>
                </section>

                <section>
                    <h2 className="text-2xl font-bold mb-6">لوحة الألوان</h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {facts.palettes.map((palette) => (
                            <Card key={palette.name} className="border border-border/80 rounded-xl overflow-hidden">
                                <div className="p-4 bg-muted/30 border-b border-border/40 font-semibold text-sm">
                                    {palette.name}
                                </div>
                                <CardContent className="p-4">
                                    <div className="grid grid-cols-3 gap-2">
                                        {palette.colors.map((color) => {
                                            const hexKey = `${color.hex}-hex`;
                                            const hslKey = `${color.hex}-hsl`;
                                            const cmykKey = `${color.hex}-cmyk`;
                                            const oklchKey = `${color.hex}-oklch`;

                                            return (
                                                <div
                                                    key={color.hex}
                                                    className="p-3 rounded-lg flex flex-col justify-between min-h-[140px] border border-black/10 transition-all hover:scale-[1.02]"
                                                    style={{
                                                        backgroundColor: color.hex,
                                                        color: color.textColor
                                                    }}
                                                >
                                                    <button
                                                        onClick={() => copyToClipboard(color.hex, hexKey, { format: 'hex', slug: color.hex })}
                                                        className="flex items-center justify-between w-full font-mono text-xs font-bold p-1 rounded bg-black/20 hover:bg-black/30 transition-colors"
                                                    >
                                                        <span>{color.hex}</span>
                                                        {copiedKey === hexKey ? <Check className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3 opacity-70" />}
                                                    </button>

                                                    <div dir="ltr" className="space-y-1 text-[10px] font-mono mt-2">
                                                        <button
                                                            onClick={() => copyToClipboard(color.hsl, hslKey, { format: 'hsl', slug: color.hex })}
                                                            className="flex items-center justify-between w-full p-0.5 px-1 rounded bg-black/15 hover:bg-black/25 transition-colors truncate"
                                                        >
                                                            <span className="truncate">{color.hsl}</span>
                                                            {copiedKey === hslKey ? <Check className="h-2.5 w-2.5 text-green-400 shrink-0" /> : <Copy className="h-2.5 w-2.5 opacity-60 shrink-0" />}
                                                        </button>
                                                        <button
                                                            onClick={() => copyToClipboard(color.cmyk, cmykKey, { format: 'cmyk', slug: color.hex })}
                                                            className="flex items-center justify-between w-full p-0.5 px-1 rounded bg-black/15 hover:bg-black/25 transition-colors truncate"
                                                        >
                                                            <span className="truncate">{color.cmyk}</span>
                                                            {copiedKey === cmykKey ? <Check className="h-2.5 w-2.5 text-green-400 shrink-0" /> : <Copy className="h-2.5 w-2.5 opacity-60 shrink-0" />}
                                                        </button>
                                                        <button
                                                            onClick={() => copyToClipboard(color.oklch, oklchKey, { format: 'oklch', slug: color.hex })}
                                                            className="flex items-center justify-between w-full p-0.5 px-1 rounded bg-black/15 hover:bg-black/25 transition-colors truncate"
                                                        >
                                                            <span className="truncate">{color.oklch}</span>
                                                            {copiedKey === oklchKey ? <Check className="h-2.5 w-2.5 text-green-400 shrink-0" /> : <Copy className="h-2.5 w-2.5 opacity-60 shrink-0" />}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </section>

                <section>
                    <h2 className="text-2xl font-bold mb-6">الخطوط</h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <Card className="border border-border/80 rounded-xl overflow-hidden flex flex-col justify-between p-6">
                            <div className="space-y-4">
                                <figure className="space-y-2">
                                    <div className="flex justify-center bg-muted/20 p-4 rounded-lg border border-border">
                                        <img
                                            src="/syid-assets/materials/qomra2.webp"
                                            alt="خط قمرة الرسمي المعتمد في الهوية البصرية السورية"
                                            loading="lazy"
                                            className="max-h-48 w-auto rounded-md object-contain"
                                        />
                                    </div>
                                    <figcaption className="text-[11px] text-muted-foreground text-center">
                                        نموذج خط قمرة الرسمي (Qomra) المعتمد في الهوية البصرية السورية
                                    </figcaption>
                                </figure>

                                <div>
                                    <h3 className="text-lg font-bold">خط قمرة (Qomra Font)</h3>
                                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                                        الخط المعتمد في نصوص الهوية البصرية السورية الجديدة، من تصميم وكالة iWantype.
                                    </p>
                                </div>

                                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border">
                                    <div className="flex items-center gap-2 text-xs">
                                        <Tag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                        <span>رمز الخصم (25%):</span>
                                        <code className="font-mono font-bold text-foreground">syrianzone</code>
                                    </div>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => copyToClipboard('syrianzone', 'discount')}
                                        aria-label="نسخ رمز الخصم"
                                        className="h-7 text-xs px-2"
                                    >
                                        {copiedKey === 'discount' ? <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                                    </Button>
                                </div>
                            </div>

                            <a
                                href="https://iwantype.com/product/qomra/"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-2 w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm h-10 rounded-lg transition-colors mt-6"
                            >
                                <span>شراء الخطوط من iWantype</span>
                                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                            </a>
                        </Card>

                        <Card className="border border-border/80 rounded-xl overflow-hidden flex flex-col justify-between p-6">
                            <div className="space-y-4">
                                <div>
                                    <h3 className="text-lg font-bold">خط حيّاكم الله</h3>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        خط مجاني قريب من خط قمرة المدفوع المعتمد في الهوية البصرية السورية.
                                    </p>
                                </div>

                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    يأتي بأربعة أوزان (Light وRegular وMedium وBold) بصيغ TTF وWOFF وWOFF2 لتناسب مختلف أغراض التصميم.
                                </p>

                                <Dialog>
                                    <DialogTrigger asChild>
                                        <Button className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm h-10 rounded-lg flex items-center justify-center gap-2">
                                            <Download className="h-4 w-4" aria-hidden="true" />
                                            <span>تحميل خط حيّاكم الله</span>
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent dir="rtl" className="max-w-md text-start sm:rounded-xl">
                                        <DialogHeader>
                                            <DialogTitle className="text-lg font-bold text-start">تحميل خط حيّاكم الله</DialogTitle>
                                            <DialogDescription className="text-xs text-muted-foreground text-start">
                                                اختر الصيغة المناسبة لتحميل الأوزان المتوفرة (Light وRegular وMedium وBold).
                                            </DialogDescription>
                                        </DialogHeader>

                                        <Tabs defaultValue="ttf" className="w-full mt-2" dir="rtl">
                                            <TabsList className="grid grid-cols-3 w-full">
                                                <TabsTrigger value="ttf">TTF</TabsTrigger>
                                                <TabsTrigger value="woff">WOFF</TabsTrigger>
                                                <TabsTrigger value="woff2">WOFF2</TabsTrigger>
                                            </TabsList>
                                            <TabsContent value="ttf" className="space-y-2 mt-4">
                                                {HAYYAKUM_WEIGHTS.map((weight) => (
                                                    <div key={`ttf-${weight.file}`} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
                                                        <div>
                                                            <span className="font-medium text-sm block">{weight.nameAr}</span>
                                                            <span className="text-[11px] text-muted-foreground font-mono">{weight.file}.ttf</span>
                                                        </div>
                                                        <a
                                                            href={`/syid-assets/fonts/HayyakumAllah/TTF/${weight.file}.ttf`}
                                                            download
                                                            onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'ttf', slug: weight.file })}
                                                            className="inline-flex items-center gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs px-3 py-1.5 rounded-md transition-colors font-medium"
                                                        >
                                                            <Download className="h-3.5 w-3.5" />
                                                            <span>تحميل</span>
                                                        </a>
                                                    </div>
                                                ))}
                                            </TabsContent>
                                            <TabsContent value="woff" className="space-y-2 mt-4">
                                                {HAYYAKUM_WEIGHTS.map((weight) => (
                                                    <div key={`woff-${weight.file}`} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
                                                        <div>
                                                            <span className="font-medium text-sm block">{weight.nameAr}</span>
                                                            <span className="text-[11px] text-muted-foreground font-mono">{weight.file}.woff</span>
                                                        </div>
                                                        <a
                                                            href={`/syid-assets/fonts/HayyakumAllah/WOFF/${weight.file}.woff`}
                                                            download
                                                            onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'woff', slug: weight.file })}
                                                            className="inline-flex items-center gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs px-3 py-1.5 rounded-md transition-colors font-medium"
                                                        >
                                                            <Download className="h-3.5 w-3.5" />
                                                            <span>تحميل</span>
                                                        </a>
                                                    </div>
                                                ))}
                                            </TabsContent>
                                            <TabsContent value="woff2" className="space-y-2 mt-4">
                                                {HAYYAKUM_WEIGHTS.map((weight) => (
                                                    <div key={`woff2-${weight.file}`} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
                                                        <div>
                                                            <span className="font-medium text-sm block">{weight.nameAr}</span>
                                                            <span className="text-[11px] text-muted-foreground font-mono">{weight.file}.woff2</span>
                                                        </div>
                                                        <a
                                                            href={`/syid-assets/fonts/HayyakumAllah/WOFF2/${weight.file}.woff2`}
                                                            download
                                                            onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'woff2', slug: weight.file })}
                                                            className="inline-flex items-center gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs px-3 py-1.5 rounded-md transition-colors font-medium"
                                                        >
                                                            <Download className="h-3.5 w-3.5" />
                                                            <span>تحميل</span>
                                                        </a>
                                                    </div>
                                                ))}
                                            </TabsContent>
                                        </Tabs>
                                    </DialogContent>
                                </Dialog>

                                <div className="pt-3 border-t border-border/60">
                                    {!loadFontPreview ? (
                                        <Button
                                            variant="outline"
                                            onClick={() => setLoadFontPreview(true)}
                                            className="w-full text-xs font-medium h-9 border-dashed border-border hover:border-primary flex items-center justify-center gap-2"
                                        >
                                            <Eye className="h-3.5 w-3.5 text-primary" />
                                            <span>تحميل المعاينة ومقارنة الخط</span>
                                        </Button>
                                    ) : (
                                        <div className="space-y-4 pt-1 animate-in fade-in-50 duration-300">
                                            <div>
                                                <span className="text-[11px] font-semibold text-muted-foreground block mb-1">بخط حيّاكم الله:</span>
                                                <div className="w-full flex items-center justify-center py-1">
                                                    <svg viewBox="0 0 320 48" className="w-full h-auto max-h-16 overflow-visible">
                                                        <text
                                                            x="50%"
                                                            y="55%"
                                                            textAnchor="middle"
                                                            dominantBaseline="middle"
                                                            fill="currentColor"
                                                            style={{ fontFamily: "'HayyakumAllah', sans-serif" }}
                                                            className="text-[36px] font-normal text-foreground"
                                                        >
                                                            الهوية البصرية السورية
                                                        </text>
                                                    </svg>
                                                </div>
                                            </div>

                                            <div>
                                                <span className="text-[11px] font-semibold text-muted-foreground block mb-1">بخط قمرة:</span>
                                                <div className="flex justify-center items-center py-1">
                                                    <img
                                                        src="/syid-assets/materials/blackonwhite.png"
                                                        alt="نموذج عبارة الهوية البصرية السورية بخط قمرة الرسمي على خلفية فاتحة"
                                                        className="h-12 sm:h-16 w-auto dark:hidden object-contain"
                                                    />
                                                    <img
                                                        src="/syid-assets/materials/whiteonblack.png"
                                                        alt="نموذج عبارة الهوية البصرية السورية بخط قمرة الرسمي على خلفية داكنة"
                                                        className="h-12 sm:h-16 w-auto hidden dark:block object-contain"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </Card>

                    </div>
                </section>

                <section>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                        <h2 className="text-2xl font-bold">العلم السوري ونسبه</h2>
                        <Link
                            href="/syid/flag"
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline underline-offset-4"
                        >
                            <span>صفحة العلم الكاملة (نسخ 🇸🇾 والتحميل بدقة 4K)</span>
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        </Link>
                    </div>

                    <Card className="border border-border/80 rounded-xl overflow-hidden">
                        <CardContent className="p-6 overflow-x-auto space-y-3">
                            <FlagProportionsDiagram ariaLabel={facts.flag.specs.diagram_aria_label_ar} />
                            <p className="text-xs text-muted-foreground text-center leading-relaxed">
                                مخطط النسب الهندسية للعلم السوري ({facts.flag.specs.grid_width} × {facts.flag.specs.grid_height} وحدة بنسبة 2:3)، متاح بصيغ PNG بدقة 4K (3840×2560) وSVG وDWG.
                            </p>
                        </CardContent>

                        <div className="p-4 bg-muted/20 border-t border-border/40 flex flex-wrap justify-center gap-3">
                            <a
                                href="/syid-assets/downloads/syrian-flag-3840.png"
                                download="علم-سوريا-الجديد-4K-3840.png"
                                onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'png', slug: 'flag-4k' })}
                                className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium h-9 px-4 rounded-lg transition-colors"
                            >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>PNG 4K (3840×2560)</span>
                            </a>
                            <a
                                href="/syid-assets/downloads/syrian-flag.svg"
                                download="علم-سوريا-الجديد.svg"
                                onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'svg', slug: 'flag-clean' })}
                                className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium h-9 px-4 rounded-lg transition-colors"
                            >
                                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>SVG نظيف</span>
                            </a>
                            <a
                                href="/syid-assets/materials/syrian-flag-proportions.png"
                                download
                                onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'png', slug: 'flag-proportions' })}
                                className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium h-9 px-4 rounded-lg transition-colors"
                            >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>مخطط النسب PNG</span>
                            </a>
                            <a
                                href="/syid-assets/materials/syrian-flag-proportions.svg"
                                download
                                onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'svg', slug: 'flag-proportions' })}
                                className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium h-9 px-4 rounded-lg transition-colors"
                            >
                                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>مخطط النسب SVG</span>
                            </a>
                            <a
                                href="/syid-assets/materials/syrian-flag.dwg"
                                download
                                onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'dwg', slug: 'flag-proportions' })}
                                className="inline-flex items-center gap-2 bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border text-xs font-medium h-9 px-4 rounded-lg transition-colors"
                            >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>ملف DWG</span>
                            </a>
                        </div>
                    </Card>
                </section>

                <section>
                    <h2 className="text-2xl font-bold mb-6">المواد والدليل الإرشادي</h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                        <Card className="border border-border/80 rounded-xl p-6 flex flex-col justify-between space-y-4">
                            <div>
                                <h3 className="font-bold text-lg mb-1">الدليل الإرشادي للعلم السوري</h3>
                                <p className="text-xs text-muted-foreground">
                                    إعداد:{" "}
                                    <a
                                        href="https://x.com/abd_hmh"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-medium text-foreground hover:text-primary underline"
                                    >
                                        عبدالرحمن حداد (@abd_hmh)
                                    </a>
                                </p>
                            </div>

                            <figure className="flex flex-col items-center space-y-2">
                                <img
                                    src="/syid-assets/materials/syrian-flag-guide.webp"
                                    alt={facts.flag.guide.alt_ar}
                                    width={facts.flag.guide.preview_width}
                                    height={facts.flag.guide.preview_height}
                                    loading="lazy"
                                    className="max-h-44 w-auto rounded-md border border-border object-contain"
                                />
                                <figcaption className="text-[11px] text-muted-foreground text-center">
                                    دليل النسب الهندسية ومعايرة الألوان للعلم السوري (PDF)
                                </figcaption>
                            </figure>

                            <a
                                href="https://drive.google.com/uc?export=download&id=1-HbfWI2PC76TTR6rKpmGl7GDcUlcZFXl"
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'pdf', slug: 'flag-guide' })}
                                className="inline-flex items-center justify-center gap-2 w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm h-10 rounded-lg transition-colors"
                            >
                                <Download className="h-4 w-4" aria-hidden="true" />
                                <span>تحميل الدليل (PDF)</span>
                            </a>
                        </Card>

                        <Card className="border border-border/80 rounded-xl p-6 flex flex-col justify-between space-y-4">
                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                    <h3 className="font-bold text-lg">شعار الهوية والمواد الرسمية</h3>
                                    <Link
                                        href="/syid/logo"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline underline-offset-4"
                                    >
                                        <span>صفحة الشعار الكاملة</span>
                                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Link>
                                </div>
                                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                                    الموقع الرسمي متوقف عن العمل حالياً، وتتوفر جميع المواد الرسمية المؤرشفة هنا للتحميل المباشر.
                                </p>
                            </div>

                            <figure className="flex flex-col items-center justify-center py-4 space-y-2">
                                <img
                                    src="/syid-assets/materials/logo.ai.svg"
                                    alt="الشعار الرسمي للجمهورية العربية السورية بالنسخة الذهبية بصيغة SVG المتّجهة"
                                    loading="lazy"
                                    className="max-h-28 w-auto object-contain"
                                />
                                <figcaption className="text-[11px] text-muted-foreground text-center">
                                    شعار العقاب الذهبي السوري: متاح بصيغ SVG وPNG 4K (3840×3840) وPDF وZIP
                                </figcaption>
                            </figure>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <a
                                    href="/syid-assets/materials/logo.ai.svg"
                                    download="شعار_الهوية_البصرية_السورية.svg"
                                    onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'svg', slug: 'emblem' })}
                                    className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-10 px-3 rounded-lg transition-colors"
                                >
                                    <FileDown className="h-4 w-4" aria-hidden="true" />
                                    <span>تحميل الشعار (SVG)</span>
                                </a>
                                <a
                                    href="/syid-assets/downloads/syrian-arab-republic-eagle-emblem-4k.png"
                                    download="شعار-الجمهورية-العربية-السورية-4K.png"
                                    onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'png', slug: 'emblem-4k' })}
                                    className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-10 px-3 rounded-lg transition-colors"
                                >
                                    <Download className="h-4 w-4" aria-hidden="true" />
                                    <span>تحميل PNG 4K</span>
                                </a>
                                <a
                                    href="/syid-assets/downloads/syrian-arab-republic-eagle-emblem.pdf"
                                    download="شعار-الجمهورية-العربية-السورية.pdf"
                                    onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'pdf', slug: 'emblem' })}
                                    className="inline-flex items-center justify-center gap-2 bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border font-medium text-xs h-10 px-3 rounded-lg transition-colors"
                                >
                                    <FileDown className="h-4 w-4" aria-hidden="true" />
                                    <span>تحميل PDF متّجه</span>
                                </a>
                                <a
                                    href={`${MEDIA_BASE}/downloads/191b8f0d278fc2ab095fb4f344e3e9b4-vGF1L1.zip`}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={() => trackEvent('syid_asset_action', { action: 'download', format: 'zip', slug: 'emblem-pack' })}
                                    className="inline-flex items-center justify-center gap-2 bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border font-medium text-xs h-10 px-3 rounded-lg transition-colors"
                                >
                                    <Download className="h-4 w-4" aria-hidden="true" />
                                    <span>تحميل الحزمة (ZIP)</span>
                                </a>
                            </div>
                        </Card>
                    </div>

                </section>

                <section>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                        <div>
                            <h2 className="text-2xl font-bold">أيقونات المحافظات السورية</h2>
                            <p className="text-xs text-muted-foreground mt-1">
                                تصميم:{" "}
                                <span className="font-medium text-foreground">ولاء</span>{" "}
                                (<a
                                    href="https://x.com/walaa_akdesign"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-foreground hover:text-primary underline"
                                >
                                    X / Twitter
                                </a>
                                {" • "}
                                <a
                                    href="https://www.instagram.com/walaa_akdesign/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-foreground hover:text-primary underline"
                                >
                                    Instagram
                                </a>)
                            </p>
                        </div>

                        <a
                            href="https://drive.google.com/drive/folders/1rRpQ98QKB_hnTofuN7zTVdk0YpH73CLL"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-10 px-5 rounded-lg transition-colors shadow-xs shrink-0"
                        >
                            <Download className="h-4 w-4" aria-hidden="true" />
                            <span>تحميل الحزمة الكاملة (Google Drive)</span>
                            <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                        </a>
                    </div>

                    <div className="mb-6 bg-muted/30 p-2 rounded-xl border border-border flex flex-wrap items-center justify-center gap-2">
                        {POSTER_THEMES.map((theme) => {
                            const isActive = activePosterTheme === theme.id;
                            return (
                                <button
                                    key={theme.id}
                                    type="button"
                                    aria-pressed={isActive}
                                    onClick={() => setActivePosterTheme(theme.id)}
                                    className={`inline-flex items-center gap-2 text-xs px-3.5 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                                        isActive
                                            ? 'bg-background text-foreground shadow-xs border border-border font-bold ring-1 ring-primary/40'
                                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/50 border border-transparent'
                                    }`}
                                >
                                    <span
                                        aria-hidden="true"
                                        className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0 shadow-2xs"
                                        style={{ backgroundColor: theme.primary }}
                                    />
                                    <span>{theme.name}</span>
                                </button>
                            );
                        })}
                    </div>


                    <div ref={posterGridRef} className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 items-center justify-items-center">
                        {GOVERNORATE_ICONS.map((icon) => {
                            const rawSvg = svgContents[icon.file];
                            const currentTheme = POSTER_THEMES.find(t => t.id === activePosterTheme) || POSTER_THEMES[0];
                            const recoloredSvg = rawSvg ? recolorSvg(rawSvg, currentTheme.primary, currentTheme.bg) : null;

                            const handleDownload = () => {
                                if (!recoloredSvg) return;
                                const blob = new Blob([recoloredSvg], { type: 'image/svg+xml' });
                                const url = URL.createObjectURL(blob);
                                const link = document.createElement('a');
                                link.href = url;
                                link.download = `أيقونة_${icon.name}_${currentTheme.name}.svg`;
                                document.body.appendChild(link);
                                link.click();
                                document.body.removeChild(link);
                                // Revoking in the same task can cancel the download in some browsers.
                                setTimeout(() => URL.revokeObjectURL(url), 1000);
                                trackEvent('syid_asset_action', {
                                    action: 'download',
                                    format: 'svg',
                                    slug: icon.file.replace(/\.svg$/i, ''),
                                });
                                notify.success(`حُمّلت أيقونة ${icon.name} بنمط ${currentTheme.name}`);
                            };

                            return (
                                <figure key={icon.name} className="w-full flex flex-col items-center gap-1.5">
                                    <button
                                        aria-label={`تحميل أيقونة محافظة ${icon.name} (${icon.landmark}) بصيغة SVG بنمط ${currentTheme.name}`}
                                        type="button"
                                        onClick={handleDownload}
                                        title={`تحميل أيقونة محافظة ${icon.name} (${icon.landmark}) بصيغة SVG بنمط ${currentTheme.name}`}
                                        style={{ backgroundColor: currentTheme.bg }}
                                        className="w-full aspect-[312/436] flex items-center justify-center transition-transform hover:scale-[1.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer group p-1.5 rounded-xl border border-border/40 overflow-hidden shadow-2xs"
                                    >
                                        {recoloredSvg ? (
                                            // An image, not inline markup: each SVG keeps its own
                                            // .st0-.st4 classes and ids instead of sharing the page's.
                                            <img
                                                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(recoloredSvg)}`}
                                                alt=""
                                                className="w-full h-full object-contain drop-shadow-xs"
                                            />
                                        ) : (
                                            <img
                                                src={`/syid-assets/icons/governorates/with-frame/${encodeURIComponent(icon.file)}`}
                                                alt={`أيقونة محافظة ${icon.name} ومعلم ${icon.landmark} ضمن الهوية البصرية السورية بصيغة SVG`}
                                                className="w-full h-full object-contain"
                                            />
                                        )}
                                    </button>
                                    <figcaption className="text-center leading-tight">
                                        <span className="block text-xs font-semibold text-foreground">{icon.name}</span>
                                        <span className="block text-[10px] text-muted-foreground">{icon.landmark} · SVG</span>
                                    </figcaption>
                                </figure>
                            );
                        })}
                    </div>

                </section>

                <MeayarDesignSystemSection meayar={facts.meayar} />

                <section>

                    <h2 className="text-2xl font-bold mb-6">خريطة سوريا الرقمية</h2>

                    <Card className="border border-border/80 rounded-xl overflow-hidden">
                        {mapLoaded ? (
                            <>
                                <div className="p-4 bg-muted/20 border-b border-border/40 flex flex-col sm:flex-row gap-3 items-center justify-between">
                                    <div className="w-full sm:w-72">
                                        <Select onValueChange={setSelectedGov} value={selectedGov}>
                                            <SelectTrigger className="w-full bg-background border border-border h-10 rounded-lg text-sm" aria-label="اختر المحافظة...">
                                                <SelectValue placeholder="اختر المحافظة..." />
                                            </SelectTrigger>
                                            <SelectContent className="bg-popover border border-border shadow-md rounded-lg">
                                                {/* 14 items: Select's own type-ahead finds one; a text
                                                    input inside a listbox is not reachable as one. */}
                                                <SelectItem value="full">سوريا كاملة</SelectItem>
                                                {governorates.map((gov: any) => (
                                                    <SelectItem key={gov.id} value={gov.id}>
                                                        {gov.nameAr}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="flex gap-2 w-full sm:w-auto">
                                        <Button
                                            onClick={handleExportSVG}
                                            className="flex-1 sm:flex-none h-10 px-4 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium rounded-lg"
                                        >
                                            <FileDown className="me-1.5 h-3.5 w-3.5" />
                                            تصدير SVG
                                        </Button>
                                        <Button
                                            onClick={handleExportGeoJSON}
                                            variant="outline"
                                            className="flex-1 sm:flex-none h-10 px-4 text-xs font-medium rounded-lg"
                                        >
                                            <Download className="me-1.5 h-3.5 w-3.5" />
                                            تصدير GeoJSON
                                        </Button>
                                    </div>
                                </div>

                                <CardContent className="p-4">
                                    <div className="h-[460px] w-full rounded-lg overflow-hidden border border-border relative">
                                        <Suspense fallback={
                                            <div className="h-full w-full flex items-center justify-center bg-muted/30 text-xs text-muted-foreground">
                                                جارٍ تحميل الخريطة...
                                            </div>
                                        }>
                                            <SyriaMap geoJsonData={geoJsonData} selectedGovId={selectedGov === 'full' ? null : selectedGov} />
                                        </Suspense>
                                    </div>

                                    <div className="mt-6 pt-4 border-t border-border/40 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                        <a
                                            href={`${MEDIA_BASE}/downloads/syria_provinces.geojson`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={() => trackEvent('syid_asset_action', { action: 'export_map', format: 'geojson', slug: 'full-r2' })}
                                            className="flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border hover:bg-muted/50 transition-colors"
                                        >
                                            <span className="font-medium">تحميل GeoJSON بدقة كاملة (R2)</span>
                                            <FileDown className="h-3.5 w-3.5 text-primary" />
                                        </a>

                                        <a
                                            href="https://upload.wikimedia.org/wikipedia/commons/8/88/Blank_Syria_map.svg"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border hover:bg-muted/50 transition-colors"
                                        >
                                            <span className="font-medium">خريطة سوريا صماء (Wikimedia)</span>
                                            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                                        </a>

                                        <a
                                            href="https://upload.wikimedia.org/wikipedia/commons/2/2d/Syria_physical_location_map.svg"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border hover:bg-muted/50 transition-colors"
                                        >
                                            <span className="font-medium">خريطة تضاريس سوريا (Wikimedia)</span>
                                            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                                        </a>
                                    </div>
                                </CardContent>
                            </>
                        ) : (
                            <CardContent className="p-8">
                                <div className="h-[380px] w-full rounded-xl bg-muted/20 border border-dashed border-border flex flex-col items-center justify-center p-6 text-center space-y-4">
                                    <div className="p-3.5 rounded-full bg-primary/10 text-primary">
                                        <MapIcon className="h-8 w-8" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-base text-foreground mb-1">خريطة سوريا التفاعلية (GeoJSON)</h3>
                                        <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                                            انقر لتحميل بيانات الخريطة وعرض تضاريس المحافظات السورية وتصديرها بصيغتي SVG وGeoJSON.
                                        </p>
                                    </div>
                                    <Button
                                        onClick={loadMapData}
                                        disabled={loadingMap}
                                        className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-10 px-6 rounded-lg transition-all shadow-xs"
                                    >
                                        {loadingMap ? (
                                            <span>جارٍ تحميل البيانات...</span>
                                        ) : (
                                            <>
                                                <MapIcon className="me-2 h-4 w-4" aria-hidden="true" />
                                                <span>تحميل الخريطة وتفعيلها</span>
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </CardContent>
                        )}
                    </Card>
                </section>

                {facts.faq && facts.faq.length > 0 && (
                    <section aria-labelledby="syid-faq-heading" className="space-y-4">
                        <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <HelpCircle className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <h2 id="syid-faq-heading" className="text-xl sm:text-2xl font-bold text-foreground">
                                الأسئلة الشائعة حول الهوية البصرية السورية
                            </h2>
                        </div>

                        <Accordion type="single" defaultValue={facts.faq[0]?.id}>
                            {facts.faq.map((item) => (
                                <AccordionItem key={item.id} value={item.id}>
                                    <AccordionTrigger className="text-sm sm:text-base">
                                        <span>{item.question_ar}</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                                        <p className="text-foreground/90">{item.answer_ar}</p>
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    </section>
                )}

                <section aria-labelledby="syid-related-heading" className="space-y-4">
                    <h2 id="syid-related-heading" className="text-xl sm:text-2xl font-bold text-foreground">
                        أدلة وموارد رسمية أخرى في المساحة السورية
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {[
                            {
                                href: '/govapps',
                                title: 'تطبيقات الحكومة السورية',
                                description: 'روابط التحميل الرسمية لشام كاش والشؤون المدنية والخدمات الحكومية.',
                            },
                            {
                                href: '/syofficial',
                                title: 'الحسابات الرسمية السورية',
                                description: 'دليل الحسابات الموثّقة للوزارات والمؤسسات الحكومية على منصات التواصل.',
                            },
                            {
                                href: '/ministries',
                                title: 'وزارات سوريا والهيئات السيادية',
                                description: 'التشكيل الوزاري الحالي والخط الزمني للوزراء والجهات الرسمية.',
                            },
                            {
                                href: '/phonebook',
                                title: 'أرقام الطوارئ ودليل الهاتف',
                                description: 'أرقام الإسعاف والشرطة والدفاع المدني والواتساب الخدمي في المحافظات.',
                            },
                            {
                                href: '/governorates',
                                title: 'محافظات سوريا الـ14',
                                description: 'الخريطة والسكان والخدمات والمعابر والمواصلات لكل محافظة.',
                            },
                            {
                                href: '/transit',
                                title: 'ترانزيت سوريا للمواصلات',
                                description: 'خرائط وخطوط السرافيس والباصات والمواقف في المدن السورية.',
                            },
                        ].map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                className="group flex flex-col justify-between gap-2 rounded-xl border border-border bg-card p-4 hover:border-primary/40 hover:bg-muted/30 transition-colors"
                            >
                                <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                                            {item.title}
                                        </span>
                                        <ArrowLeft className="h-4 w-4 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" aria-hidden="true" />
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        {item.description}
                                    </p>
                                </div>
                            </Link>
                        ))}
                    </div>
                </section>

            </PageBody>

        </div>
    );
}
