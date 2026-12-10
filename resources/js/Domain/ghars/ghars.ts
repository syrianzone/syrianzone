import { normalizeArabic } from '@/Lib/arabic';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { shareOrCopy } from '@/Lib/webShare';
import { MEDIA_BASE } from '@/Domain/govapps/media';

/**
 * The Ghars Syrian plants & home-planting guide (/ghars): types, vocabularies
 * and helpers matching `resources/data/ghars.json` and `App\Services\Ghars\GharsRules`.
 * The data itself is never bundled into JS; the server passes each page only
 * the slice of fields it renders.
 */

export const CATEGORIES = [
    'herbs',
    'flowers',
    'trees',
    'climbers',
    'indoor',
    'succulents',
    'vegetables',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const ORIGINS = ['native', 'traditional', 'introduced'] as const;
export type OriginInSyria = (typeof ORIGINS)[number];

export const CLIMATE_ZONES = ['coastal', 'inland', 'mountain', 'steppe'] as const;
export type ClimateZone = (typeof CLIMATE_ZONES)[number];

export const SPACES = ['indoor', 'window', 'balcony', 'rooftop', 'garden'] as const;
export type Space = (typeof SPACES)[number];

export const SUNLIGHT_LEVELS = ['full', 'partial', 'shade'] as const;
export type SunlightLevel = (typeof SUNLIGHT_LEVELS)[number];

export const WATER_NEEDS = ['low', 'medium', 'high'] as const;
export type WaterNeed = (typeof WATER_NEEDS)[number];

export const CARE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type CareLevel = (typeof CARE_LEVELS)[number];

export const DROUGHT_TOLERANCES = ['low', 'medium', 'high'] as const;
export type DroughtTolerance = (typeof DROUGHT_TOLERANCES)[number];

export const LIFESPANS = ['annual', 'perennial'] as const;
export type Lifespan = (typeof LIFESPANS)[number];

export interface CitedText {
    text: string;
    sources: number[];
}

export interface PlantSource {
    title: string;
    url: string;
    /** Optional partner slug (e.g. 'florasyria') for explicit partner attribution. */
    partner?: string;
}

export interface DataPartner {
    id: string;
    nameAr: string;
    nameEn?: string;
    url: string;
    noteAr?: string;
}

export interface PlantImage {
    commonsFile: string;
    author: string;
    license: string;
    licenseUrl: string | null;
    captionAr: string;
    r2Key: string | null;
}

export interface PlantClimate {
    tempMinC: number;
    tempOptimalMinC: number;
    tempOptimalMaxC: number;
    tempMaxC: number;
    frostTolerant: boolean;
    droughtTolerance: DroughtTolerance;
}

export interface PlantCare {
    spaces: Space[];
    sunlight: SunlightLevel[];
    waterNeed: WaterNeed;
    careLevel: CareLevel;
    potFriendly: boolean;
    minPotDepthCm: number | null;
    petAndChildSafe: boolean;
    toxicityNoteAr?: string;
    lifespan: Lifespan;
    plantingMonths: number[];
    bloomOrHarvestMonths: number[];
}

export interface Plant {
    slug: string;
    nameAr: string;
    altNamesAr: string[];
    nameEn: string;
    scientific: string;
    family: string;
    powoId: string | null;
    gbifKey: number;
    category: Category;
    originInSyria: OriginInSyria;
    climateZones: ClimateZone[];
    governorates: string[];
    climate: PlantClimate;
    care: PlantCare;
    summaryAr: string;
    summarySources: number[];
    syriaNoteAr?: string;
    careTipsAr: CitedText[];
    commonMistakesAr: CitedText[];
    image: PlantImage;
    sources: PlantSource[];
    lastReviewed: string;
}

/** Compact card payload for `/ghars` and related grids (`GharsData::card`). */
export type PlantCardData = Pick<
    Plant,
    'slug' | 'nameAr' | 'altNamesAr' | 'nameEn' | 'scientific' | 'category' | 'originInSyria'
> & {
    care: Pick<PlantCare, 'spaces' | 'sunlight' | 'waterNeed' | 'careLevel' | 'potFriendly' | 'petAndChildSafe'>;
    image: Pick<PlantImage, 'commonsFile' | 'r2Key' | 'author' | 'license'>;
};

/** Scoring payload for `/ghars/advisor` (`GharsData::advisorItem`). */
export type PlantAdvisorItem = PlantCardData &
    Pick<Plant, 'climateZones' | 'governorates' | 'climate' | 'care' | 'summaryAr' | 'syriaNoteAr'>;

export interface GharsHubProps {
    plants: PlantCardData[];
    stats: { total: number; native: number; plantNow: number; families: number; sources: number };
    campaignsCount?: number;
    sources: PlantSource[];
    partners: DataPartner[];
}

export type CampaignStatus = 'active' | 'ongoing' | 'completed';
export type CampaignMetricType = 'national-target' | 'target' | 'planted';

export interface GharsCampaign {
    slug: string;
    title: string;
    governorateId: string;
    governorateLabel: string;
    organizer: string;
    seedlingsCount: number;
    seedlingsApproximate: boolean;
    metricType: CampaignMetricType;
    metricLabel: string;
    plantedCount?: number;
    plantedNoteAr?: string;
    status: CampaignStatus;
    summaryAr: string;
    followUrl: string;
    followLabel: string;
    sourceTitle: string;
    sourceUrl: string;
    lastReviewed: string;
}

export interface GharsCampaignsProps {
    campaigns: GharsCampaign[];
    stats: {
        total: number;
        active: number;
        totalSeedlings: number;
        governorates: number;
    };
    lastReviewed: string;
}

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
    active: 'نشطة الآن',
    ongoing: 'مستمرة',
    completed: 'مكتملة',
};

export function formatSeedlingsCount(count: number, approximate = false): string {
    const formatted = count.toLocaleString('en-US');
    return approximate ? `+${formatted}` : formatted;
}

export function campaignSuggestionUrl(): string {
    const title = 'إضافة أو تحديث حملة تشجير وطنية (غرس)';
    const body =
        'الصفحة: https://syrian.zone/ghars/campaigns\n\nاسم الحملة أو المبادرة:\nالمحافظة:\nعدد الغراس ونوع الرقم (مستهدف / مزروع):\nرابط رسمي أو خبري للمتابعة:\n';
    return `https://github.com/syrianzone/syrianzone/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export interface GharsAdvisorProps {
    plants: PlantAdvisorItem[];
    /** The current month (1–12) on the server, for seasonal planting notes. */
    month: number;
}

export interface GharsShowProps {
    plant: Plant;
    related: PlantCardData[];
}

/** Governorate highlight item (`GharsData::forGovernorate`). */
export interface GovernoratePlant {
    slug: string;
    nameAr: string;
    category: Category;
    originInSyria: OriginInSyria;
    careLevel: CareLevel;
    url: string;
}

export const CATEGORY_LABELS: Record<Category, string> = {
    herbs: 'الأعشاب والمطبخ',
    flowers: 'الورد والزهور',
    trees: 'الأشجار والمثمرات',
    climbers: 'المتسلقات والعرائش',
    indoor: 'الزينة الداخلية',
    succulents: 'الصباريات والعصاريات',
    vegetables: 'خضار الشرفة',
};

export const CATEGORY_LABEL_ONE: Record<Category, string> = {
    herbs: 'عشبة مطبخية',
    flowers: 'ورد وزهور',
    trees: 'شجرة أو شجيرة',
    climbers: 'نبات متسلق',
    indoor: 'زينة داخلية',
    succulents: 'صبار وعصاري',
    vegetables: 'خضار وفاكهة منزلية',
};

export const ORIGIN_LABELS: Record<OriginInSyria, string> = {
    native: 'أصيل في سوريا',
    traditional: 'تراثي مزروع في سوريا',
    introduced: 'منزلي متأقلم',
};

export const CLIMATE_ZONE_LABELS: Record<ClimateZone, string> = {
    coastal: 'ساحلي معتدل ورطب',
    inland: 'داخلي متوسطي وشبه جاف',
    mountain: 'جبلي بارد شتاءً',
    steppe: 'بادية وحار جاف',
};

export const SPACE_LABELS: Record<Space, string> = {
    indoor: 'داخل البيت (غرفة)',
    window: 'قرب شباك مضيء',
    balcony: 'شرفة (بلكون)',
    rooftop: 'سطح أو تراس مفتوح',
    garden: 'حديقة منزلية أو أرض دار',
};

export const SUNLIGHT_LABELS: Record<SunlightLevel, string> = {
    full: 'شمس مباشرة (6+ ساعات)',
    partial: 'شمس جزئية (3–5 ساعات)',
    shade: 'ظل أو إضاءة غير مباشرة',
};

export const WATER_LABELS: Record<WaterNeed, string> = {
    low: 'قليل الماء (يتحمّل العطش)',
    medium: 'ري معتدل',
    high: 'يحتاج رياً منتظماً',
};

export const CARE_LEVEL_LABELS: Record<CareLevel, string> = {
    beginner: 'سهل للمبتدئين',
    intermediate: 'عناية متوسطة',
    advanced: 'يحتاج خبرة',
};

export const DROUGHT_LABELS: Record<DroughtTolerance, string> = {
    low: 'حسّاس للجفاف',
    medium: 'متوسط التحمّل',
    high: 'يتحمّل الجفاف',
};

export const LIFESPAN_LABELS: Record<Lifespan, string> = {
    annual: 'موسمي (حولي)',
    perennial: 'معمّر',
};

/** Default dominant Syrian climate zone for each of the 14 governorates. */
export const GOVERNORATE_CLIMATE: Record<string, ClimateZone> = {
    latakia: 'coastal',
    tartus: 'coastal',
    damascus: 'inland',
    'rural-damascus': 'inland',
    aleppo: 'inland',
    homs: 'inland',
    hama: 'inland',
    idlib: 'inland',
    daraa: 'inland',
    sweida: 'mountain',
    quneitra: 'mountain',
    'deir-ez-zor': 'steppe',
    raqqa: 'steppe',
    hasakah: 'steppe',
};

/** Mirrors `MirrorGharsImages::WIDTHS`. */
export const IMAGE_WIDTHS = [500, 960, 1280] as const;

function r2Variant(key: string, width: number): string {
    const fit = IMAGE_WIDTHS.find((w) => w >= width) ?? IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1];
    return fit === IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1] ? key : key.replace(/\.jpg$/, `-${fit}.jpg`);
}

export function imageUrl(image: Pick<PlantImage, 'commonsFile' | 'r2Key'>, width = 960): string {
    if (image.r2Key) return `${MEDIA_BASE}/${r2Variant(image.r2Key, width)}`;
    return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(image.commonsFile)}?width=${width}`;
}

export function imageSrcSet(image: Pick<PlantImage, 'commonsFile' | 'r2Key'>): string {
    return IMAGE_WIDTHS.map((w) => `${imageUrl(image, w)} ${w}w`).join(', ');
}

export function imageSourceUrl(image: PlantImage): string {
    return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(image.commonsFile.replace(/ /g, '_'))}`;
}

export function formatReviewDate(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    return `${day} ${SYRIAN_MONTHS_AR[month - 1]} ${year}`;
}

export function formatMonthsRange(months: number[]): string {
    if (months.length === 12) return 'على مدار العام';
    return months.map((m) => SYRIAN_MONTHS_AR[m - 1]).join('، ');
}

export function searchKey(p: PlantCardData): string {
    return normalizeArabic([p.nameAr, ...p.altNamesAr, p.nameEn, p.scientific].join(' '));
}

export function correctionUrl(p: Plant): string {
    const title = `تصحيح معلومة (غرس): ${p.nameAr} (${p.scientific})`;
    const body = `الصفحة: https://syrian.zone/ghars/${p.slug}\nآخر مراجعة: ${p.lastReviewed}\n\nالمعلومة التي تحتاج إلى تصحيح:\n\nالمصدر الذي يدعم التصحيح (رابط):\n`;
    return `https://github.com/syrianzone/syrianzone/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

/** Prefilled GitHub issue to suggest adding a new plant to the Ghars guide. */
export function suggestionUrl(): string {
    const title = 'اقتراح إضافة نبات جديد (غرس)';
    const body =
        'الدليل: https://syrian.zone/ghars\n\nاسم النبات (العربي / الشعبي / العلمي):\nالمحافظة أو المنطقة:\nمعلومات أو مصادر مقترحة (اختياري):\n';
    return `https://github.com/syrianzone/syrianzone/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export function sharePlant(p: Plant) {
    return shareOrCopy(
        {
            title: p.nameAr,
            text: `${p.nameAr} — ${CATEGORY_LABEL_ONE[p.category]} | غرس لنباتات سوريا`,
            url: `${window.location.origin}/ghars/${p.slug}`,
        },
        { successMessage: 'تم نسخ رابط الصفحة', failureMessage: 'تعذّرت مشاركة الصفحة' },
    );
}

export type VegetationConditionLevel =
    | 'severe-decline'
    | 'notable-decline'
    | 'normal'
    | 'above-normal'
    | 'major-improvement';

export const VEGETATION_CONDITION_LEVELS: readonly VegetationConditionLevel[] = [
    'severe-decline',
    'notable-decline',
    'normal',
    'above-normal',
    'major-improvement',
];

export interface VegetationConditionMeta {
    labelAr: string;
    shortAr: string;
    color: string;
    badgeClass: string;
}

export const VEGETATION_CONDITION_META: Record<VegetationConditionLevel, VegetationConditionMeta> = {
    'severe-decline': {
        labelAr: 'تراجع شديد عن المعتاد',
        shortAr: 'تراجع شديد',
        color: '#dc2626',
        badgeClass: 'bg-destructive/15 text-destructive border-destructive/30',
    },
    'notable-decline': {
        labelAr: 'تراجع ملحوظ',
        shortAr: 'تراجع ملحوظ',
        color: '#ea580c',
        badgeClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
    },
    normal: {
        labelAr: 'ضمن المعدل المعتاد',
        shortAr: 'ضمن المعتاد',
        color: '#eab308',
        badgeClass: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-500/30',
    },
    'above-normal': {
        labelAr: 'أفضل من المعتاد',
        shortAr: 'أفضل من المعتاد',
        color: '#22c55e',
        badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    },
    'major-improvement': {
        labelAr: 'تحسن كبير مقارنة بالمعتاد',
        shortAr: 'تحسن كبير',
        color: '#15803d',
        badgeClass: 'bg-green-700/15 text-green-800 dark:text-green-300 border-green-700/30',
    },
};

/**
 * How a governorate's dekadal FAO GIEWS ASIS indicators map to its condition
 * level (docs/modules/ghars.md §Vegetation condition levels). Decline is
 * checked first and wins: a high Agricultural Stress Index (share of cropland
 * under drought stress, %) or a low Vegetation Health Index (0–1) marks
 * decline whatever the other value is. A missing (null) indicator is skipped;
 * with neither, the governorate reads as `normal`.
 */
export const VEGETATION_LEVEL_RULES = {
    severeAsiMin: 50,
    severeVhiBelow: 0.35,
    notableAsiMin: 10,
    notableVhiBelow: 0.45,
    majorVhiMin: 0.65,
    aboveVhiMin: 0.55,
} as const;

export function vegetationConditionLevel(indicators: { vhi: number | null; asi: number | null }): VegetationConditionLevel {
    const { vhi, asi } = indicators;
    const r = VEGETATION_LEVEL_RULES;

    if ((asi !== null && asi >= r.severeAsiMin) || (vhi !== null && vhi < r.severeVhiBelow)) return 'severe-decline';
    if ((asi !== null && asi >= r.notableAsiMin) || (vhi !== null && vhi < r.notableVhiBelow)) return 'notable-decline';
    if (vhi !== null && vhi >= r.majorVhiMin) return 'major-improvement';
    if (vhi !== null && vhi >= r.aboveVhiMin) return 'above-normal';
    return 'normal';
}

export interface VegetationLandCoverClass {
    id: number;
    nameAr: string;
    color: string;
    group: string;
}

export interface VegetationSource {
    title: string;
    url: string;
}

export interface VegetationData {
    meta: {
        lastReviewed: string;
        giewsDate: string;
    };
    landCover: {
        year: number;
        resolutionMeters: number;
        overallAccuracyPct: number;
        license: string;
        bounds: [number, number, number, number];
        gridSize: [number, number];
        imageUrl: string;
        gridUrl: string;
        classes: VegetationLandCoverClass[];
        national: {
            totalKm2: number;
            classes: Record<string, number>;
        };
        governorates: Record<
            string,
            {
                totalKm2: number;
                classes: Record<string, number>;
            }
        >;
        sources: VegetationSource[];
    };
    currentCondition: {
        asOf: string;
        dekadLabelAr: string;
        disclaimerAr: string;
        governorates: Record<
            string,
            {
                vhi: number | null;
                mvhi: number | null;
                asi: number | null;
                ndvi: number | null;
                level: VegetationConditionLevel;
            }
        >;
        sources: VegetationSource[];
    };
    historical: {
        periodLabel: string;
        treeCoverLoss: {
            fireKm2: number;
            otherKm2: number;
            totalKm2: number;
            caveatAr: string;
            concentrationNoteAr: string;
        };
        croplandShifts: {
            irrigatedDropPct: number;
            irrigatedShareBeforePct: number;
            irrigatedShareAfterPct: number;
            yieldDropRangeAr: string;
            summaryAr: string;
        };
        sources: VegetationSource[];
    };
}

export interface VegetationSvgShape {
    id: string;
    name_ar: string;
    path: string;
    label_x: number;
    label_y: number;
}

export interface GharsVegetationProps {
    vegetation: VegetationData;
    svgMap: {
        viewBox: string;
        width: number;
        height: number;
        shapes: VegetationSvgShape[];
    };
    rasterBox: {
        x: number;
        y: number;
        width: number;
        height: number;
    } | null;
}
