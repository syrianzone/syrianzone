import type {
    GovWebAxisKey,
    GovWebCategory,
    GovWebHealthStatus,
    GovWebRuleStatus,
} from './types';

export type BadgeToneVariant =
    | 'default'
    | 'secondary'
    | 'destructive'
    | 'outline'
    | 'success'
    | 'warning'
    | 'info'
    | 'saffron';

export const GOVWEB_CATEGORY_LABELS: Record<GovWebCategory, string> = {
    ministry: 'الوزارات',
    governorate: 'المحافظات',
    authority: 'الهيئات والمؤسسات',
    university: 'الجامعات',
    govapp: 'منصات وتطبيقات حكومية',
    media: 'الإعلام الرسمي',
    embassy: 'البعثات والسفارات',
    other: 'جهات أخرى',
};

export const GOVWEB_CATEGORY_ORDER: readonly GovWebCategory[] = [
    'ministry',
    'governorate',
    'authority',
    'university',
    'govapp',
    'media',
    'embassy',
    'other',
];

export const GOVWEB_HEALTH_META: Record<
    GovWebHealthStatus,
    { labelAr: string; badgeVariant: BadgeToneVariant; barClass: string; textClass: string }
> = {
    up: {
        labelAr: 'يعمل',
        badgeVariant: 'success',
        barClass: 'bg-success',
        textClass: 'text-success',
    },
    degraded: {
        labelAr: 'بمشاكل',
        badgeVariant: 'warning',
        barClass: 'bg-warning',
        textClass: 'text-warning',
    },
    geo_blocked: {
        labelAr: 'محجوب خارجياً',
        badgeVariant: 'info',
        barClass: 'bg-info',
        textClass: 'text-info',
    },
    soft_404: {
        labelAr: 'صفحة خطأ / فارغة',
        badgeVariant: 'warning',
        barClass: 'bg-warning',
        textClass: 'text-warning',
    },
    down: {
        labelAr: 'متوقف',
        badgeVariant: 'destructive',
        barClass: 'bg-destructive',
        textClass: 'text-destructive',
    },
    unchecked: {
        labelAr: 'بانتظار الفحص',
        badgeVariant: 'secondary',
        barClass: 'bg-muted-foreground',
        textClass: 'text-muted-foreground',
    },
};

export const GOVWEB_HEALTH_ORDER: readonly GovWebHealthStatus[] = [
    'up',
    'degraded',
    'geo_blocked',
    'soft_404',
    'down',
    'unchecked',
];

export const GOVWEB_AXIS_META: Record<
    GovWebAxisKey,
    { labelAr: string; shortLabelAr: string; descriptionAr: string }
> = {
    identity_domain: {
        labelAr: 'الهوية والنطاق',
        shortLabelAr: 'الهوية',
        descriptionAr: 'النطاق الرسمي .gov.sy، التحويل إلى HTTPS، اللغة العربية، العنوان، والهوية البصرية.',
    },
    security_tls: {
        labelAr: 'الأمان والتشفير',
        shortLabelAr: 'الأمان',
        descriptionAr: 'شهادة TLS، ترويسات الحماية (HSTS وCSP وX-Frame-Options)، وخلو المحتوى المختلط.',
    },
    design_accessibility: {
        labelAr: 'التصميم والوصول',
        shortLabelAr: 'التصميم والوصول',
        descriptionAr: 'اتجاه RTL، التجاوب على الهاتف، معايير WCAG 2.1 عبر axe-core، وسرعة الاستجابة.',
    },
    content_services: {
        labelAr: 'المحتوى والخدمات',
        shortLabelAr: 'المحتوى',
        descriptionAr: 'محتوى فعلي بلا صفحات وهمية، بيانات وصفية، روابط التواصل والشكاوى والخصوصية.',
    },
};

export const GOVWEB_RULE_STATUS_META: Record<
    GovWebRuleStatus,
    { labelAr: string; badgeVariant: BadgeToneVariant }
> = {
    pass: { labelAr: 'مطابق', badgeVariant: 'success' },
    warn: { labelAr: 'تنبيه', badgeVariant: 'warning' },
    fail: { labelAr: 'غير مطابق', badgeVariant: 'destructive' },
    na: { labelAr: 'لا ينطبق', badgeVariant: 'secondary' },
    unverified: { labelAr: 'تحقق يدوي', badgeVariant: 'outline' },
};

export function scoreToneClass(score: number | null): string {
    if (score === null) return 'text-muted-foreground';
    if (score >= 80) return 'text-success';
    if (score >= 55) return 'text-warning';
    return 'text-destructive';
}

export function scoreBarClass(score: number | null): string {
    if (score === null) return 'bg-muted';
    if (score >= 80) return 'bg-success';
    if (score >= 55) return 'bg-warning';
    return 'bg-destructive';
}

export function scoreBadgeVariant(score: number | null): BadgeToneVariant {
    if (score === null) return 'secondary';
    if (score >= 80) return 'success';
    if (score >= 55) return 'warning';
    return 'destructive';
}

export function formatResponseMs(ms: number | null): string {
    if (ms === null || !Number.isFinite(ms)) return '—';
    if (ms >= 1000) {
        return `${(ms / 1000).toFixed(2)} ث`;
    }
    return `${ms} مللي ث`;
}

export const GOVWEB_DEFUNCT_MINISTRY_LABELS: Record<string, string> = {
    merged: 'وزارة سابقة (مُدمجة)',
    split: 'وزارة سابقة (مُقسّمة)',
    abolished: 'جهة سابقة (مُلغاة)',
};

export function formatGovWebRatingTitle(nameAr: string): string {
    const trimmed = nameAr.trim();
    if (!trimmed) return 'تقييم الموقع الحكومي';
    return trimmed.startsWith('موقع ') ? `تقييم ${trimmed}` : `تقييم موقع ${trimmed}`;
}

export const GOVWEB_SELF_CHECK_STORAGE_KEY = 'sz_govweb_self_check_v1';
