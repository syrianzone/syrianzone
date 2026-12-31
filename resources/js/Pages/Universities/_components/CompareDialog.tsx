import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    ExternalLink,
    GitCompareArrows,
    Navigation,
    Plus,
    Search,
    Share2,
    Trash2,
    X,
} from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import { notify } from '@/Lib/notify';
import { normalizeArabic } from '@/Lib/arabic';
import {
    campusSearchKey,
    googleMapsDirectionsUrl,
    LANGUAGE_LABELS,
    MAX_COMPARE_CAMPUSES,
} from '@/Domain/universities/helpers';
import type { UniversityCampusItem } from '@/Domain/universities/types';
import { FeeTierBadge, SectorBadge } from './SectorBadge';
import { UniversityLogo } from './UniversityLogo';

export function CompareDialog({
    open,
    onOpenChange,
    items,
    allCampuses,
    onAdd,
    onRemove,
    onClear,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    items: readonly UniversityCampusItem[];
    allCampuses: readonly UniversityCampusItem[];
    onAdd: (slug: string) => void;
    onRemove: (slug: string) => void;
    onClear: () => void;
}) {
    const [pickerQuery, setPickerQuery] = useState('');

    const selectedSet = useMemo(() => new Set(items.map((i) => i.slug)), [items]);

    const pickerCandidates = useMemo(() => {
        const q = normalizeArabic(pickerQuery.trim());
        return allCampuses
            .filter((c) => !selectedSet.has(c.slug))
            .filter((c) => q === '' || campusSearchKey(c).includes(q))
            .slice(0, 8);
    }, [allCampuses, selectedSet, pickerQuery]);

    const handleShareComparison = async () => {
        if (items.length === 0 || typeof window === 'undefined') return;
        const url = new URL(window.location.href);
        url.searchParams.set('compare', items.map((i) => i.slug).join(','));
        try {
            await navigator.clipboard.writeText(url.toString());
            notify.success('تم نسخ رابط المقارنة');
        } catch {
            notify.error('تعذر نسخ الرابط');
        }
    };

    const canAddMore = items.length < MAX_COMPARE_CAMPUSES;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                dir="rtl"
                className="flex max-h-[90dvh] w-[min(96%,68rem)] max-w-5xl flex-col gap-4 overflow-hidden p-5 sm:p-6"
            >
                <DialogHeader className="text-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pe-10">
                        <DialogTitle className="flex items-center gap-2 font-display text-lg font-extrabold">
                            <GitCompareArrows className="h-5 w-5 text-primary" aria-hidden="true" />
                            <span>مقارنة الجامعات والفروع ({items.length}/{MAX_COMPARE_CAMPUSES})</span>
                        </DialogTitle>
                        <div className="flex items-center gap-2">
                            {items.length >= 2 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => void handleShareComparison()}
                                    className="h-8 gap-1.5 text-xs"
                                >
                                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>نسخ رابط المقارنة</span>
                                </Button>
                            )}
                            {items.length > 0 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={onClear}
                                    className="h-8 gap-1 text-xs text-destructive hover:text-destructive"
                                >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>مسح الكل</span>
                                </Button>
                            )}
                        </div>
                    </div>
                    <DialogDescription className="text-start text-xs text-muted-foreground">
                        قارن بين حتى 4 جامعات أو فروع جامعية جنباً إلى جنب من حيث القطاع، المحافظة، الكليات، والرسوم الإرشادية.
                    </DialogDescription>
                </DialogHeader>

                {/* Inline picker to add more campuses */}
                {canAddMore && (
                    <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3">
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                aria-hidden="true"
                            />
                            <Input
                                type="search"
                                value={pickerQuery}
                                onChange={(e) => setPickerQuery(e.target.value)}
                                placeholder="ابحث لإضافة جامعة أو فرع للمقارنة..."
                                aria-label="ابحث لإضافة جامعة للمقارنة"
                                className="h-9 bg-background ps-9 text-xs"
                            />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {pickerCandidates.map((candidate) => (
                                <button
                                    key={candidate.slug}
                                    type="button"
                                    onClick={() => {
                                        onAdd(candidate.slug);
                                        setPickerQuery('');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                                >
                                    <Plus className="h-3 w-3 text-primary" aria-hidden="true" />
                                    <span>
                                        {candidate.university_name_ar}
                                        {candidate.campus_label_ar ? ` — ${candidate.campus_label_ar}` : ''}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Comparison table */}
                <div className="min-h-0 flex-1 overflow-auto">
                    {items.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center">
                            <GitCompareArrows className="h-9 w-9 text-muted-foreground/50" aria-hidden="true" />
                            <p className="mt-3 text-sm font-semibold text-foreground">
                                اختر جامعتين أو أكثر لبدء المقارنة
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                استخدم مربع البحث أعلاه أو زر «قارن» على بطاقات الجامعات.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto rounded-xl border border-border">
                            <table className="w-full min-w-[600px] border-collapse text-start text-xs">
                                <thead>
                                    <tr className="border-b border-border bg-muted/40">
                                        <th scope="col" className="w-32 p-3 text-start font-bold text-muted-foreground">
                                            المعيار
                                        </th>
                                        {items.map((item) => (
                                            <th key={item.slug} scope="col" className="min-w-[180px] p-3 text-start align-top">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <UniversityLogo
                                                            logoUrl={item.logo_url}
                                                            nameAr={item.university_name_ar}
                                                            shortName={item.short_name}
                                                            sector={item.sector}
                                                            size="sm"
                                                        />
                                                        <div className="min-w-0">
                                                            <Link
                                                                href={item.university_url}
                                                                className="block font-bold text-foreground hover:text-primary hover:underline"
                                                            >
                                                                {item.university_name_ar}
                                                            </Link>
                                                            {item.campus_label_ar && (
                                                                <span className="block text-[11px] font-medium text-primary">
                                                                    {item.campus_label_ar}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => onRemove(item.slug)}
                                                        aria-label={`إزالة ${item.name_ar} من المقارنة`}
                                                        className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
                                                    >
                                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                                    </Button>
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/70">
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            القطاع
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3">
                                                <SectorBadge sector={item.sector} className="text-[11px]" />
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            المحافظة والمدينة
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3 text-foreground">
                                                <span className="font-medium">{item.governorate_ar}</span>
                                                <span className="block text-muted-foreground">{item.city_ar}</span>
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            سنة التأسيس
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3 font-mono tabular-nums text-foreground">
                                                {item.founded_year ?? '—'}
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            فئة الأقساط
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="space-y-1.5 p-3">
                                                <FeeTierBadge tier={item.fee_tier} className="text-[11px]" />
                                                {item.fees_annual_range_syp && (
                                                    <p className="text-muted-foreground">{item.fees_annual_range_syp}</p>
                                                )}
                                                {item.fees_annual_range_usd && (
                                                    <p className="text-muted-foreground">{item.fees_annual_range_usd}</p>
                                                )}
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            لغات التدريس
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3 text-foreground">
                                                {item.languages.map((l) => LANGUAGE_LABELS[l]).join('، ')}
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            الكليات والاختصاصات
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3 align-top">
                                                <ul className="space-y-1 text-foreground">
                                                    {item.majors.map((m) => (
                                                        <li key={m.name_ar} className="leading-snug">
                                                            • {m.name_ar}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            شروط القبول
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3 align-top leading-relaxed text-muted-foreground">
                                                {item.admission_note_ar ?? '—'}
                                            </td>
                                        ))}
                                    </tr>
                                    <tr>
                                        <th scope="row" className="bg-muted/20 p-3 text-start font-semibold text-muted-foreground">
                                            روابط سريعة
                                        </th>
                                        {items.map((item) => (
                                            <td key={item.slug} className="p-3 align-top">
                                                <div className="flex flex-col gap-1.5">
                                                    {item.website_url && (
                                                        <a
                                                            href={item.website_url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                                        >
                                                            <span>الموقع الرسمي</span>
                                                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                                        </a>
                                                    )}
                                                    <a
                                                        href={googleMapsDirectionsUrl(
                                                            item.name_ar,
                                                            item.governorate_ar,
                                                            item.google_maps_query_ar,
                                                        )}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary"
                                                    >
                                                        <Navigation className="h-3 w-3" aria-hidden="true" />
                                                        <span>الاتجاهات (GPS)</span>
                                                    </a>
                                                </div>
                                            </td>
                                        ))}
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
