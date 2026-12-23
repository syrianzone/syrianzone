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
    unverified: { labelAr: 'لم يُفحص بعد', badgeVariant: 'outline' },
};

export const GOVWEB_UNRATED_LABEL = 'غير مقيّم';

/** Flags written by `scripts/gov_web_scanner.py`. */
const GOVWEB_FLAG_LABELS: Record<string, string> = {
    dns_nxdomain: 'اسم النطاق غير موجود',
    ssrf_blocked: 'العنوان غير متاح للعموم',
    timeout: 'انتهت مهلة الاتصال',
    ssl_error: 'تعذّر الاتصال الآمن',
    network_error: 'تعذّر الاتصال',
    thin_or_empty_body: 'نص الصفحة قصير جداً',
    coming_soon: 'صفحة «قريباً» أو صيانة',
    soft_404_text: 'صفحة خطأ 404',
    http_404: 'الصفحة غير موجودة (404)',
    http_410: 'الصفحة أُزيلت (410)',
    default_plesk_page: 'صفحة الخادم الافتراضية',
    default_apache_page: 'صفحة الخادم الافتراضية',
    default_nginx_page: 'صفحة الخادم الافتراضية',
    directory_listing: 'قائمة ملفات الخادم',
    parked_domain: 'نطاق معروض للبيع',
    cross_host_redirect: 'تحويل إلى نطاق آخر',
};

/** Arabic for a scanner flag such as `timeout` or `cross_host_redirect:example.com`; an unknown flag stays as it is. */
export function govWebFlagLabel(flag: string): string {
    const [name, ...rest] = flag.split(':');
    const host = rest.join(':');
    const label = GOVWEB_FLAG_LABELS[name];
    if (!label) return flag;
    return host ? `${label}: ${host}` : label;
}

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
