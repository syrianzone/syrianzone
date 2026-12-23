export interface PlatformStatsOverview {
    total_civic_records: number;
    total_interactions: number;
    total_votes: number;
    total_promises: number;
}

export interface PromiseSectorCount {
    id: string;
    label: string;
    count: number;
}

export interface PromiseSpeakerCount {
    id: string;
    name: string;
    title: string | null;
    total: number;
    fulfilled: number;
    overdue: number;
}

export interface TrustedPromiseSpeaker {
    id: string;
    name: string;
    title: string | null;
    votes: number;
    believes: number;
    belief_rate: number;
}

export interface VotedPromiseSummary {
    number: number | null;
    title: string;
    speaker_name: string | null;
    votes: number;
    belief_rate: number;
}

export interface PromisesStats {
    total: number;
    speakers: number;
    updates: number;
    fulfillment_rate: number | null;
    votes: {
        total: number;
        believes: number;
        doubts: number;
        belief_rate: number | null;
    };
    by_state: Record<string, number>;
    top_sectors: PromiseSectorCount[];
    top_speakers: PromiseSpeakerCount[];
    most_trusted_speakers: TrustedPromiseSpeaker[];
    most_voted_promises: VotedPromiseSummary[];
}

export interface RankedOfficialSummary {
    name: string;
    title: string | null;
    avg: number;
    votes: number;
}

export interface DailyVotePoint {
    day: string;
    votes: number;
}

export interface PollsStats {
    total_polls: number;
    active_polls: number;
    total_votes: number;
    core_candidates: number;
    top_officials: RankedOfficialSummary[];
    bottom_officials: RankedOfficialSummary[];
    most_voted_official: RankedOfficialSummary | null;
    daily_trend: DailyVotePoint[];
}

export interface CompassPersonaCount {
    id: string;
    name: string;
    count: number;
    share: number;
}

export interface CompassSummaryStats {
    total: number;
    by_version: {
        short: number;
        standard: number;
        full: number;
    };
    top_personas: CompassPersonaCount[];
}

export interface GovWebSummaryStats {
    total: number;
    up: number;
    degraded: number;
    down: number;
    unchecked: number;
    average_score: number | null;
}

export interface RepresentationStats {
    officials: {
        total: number;
        by_tier: { key: string; count: number }[];
    };
    house: {
        total: number;
        top_governorates: { name: string; count: number }[];
    };
}

export interface OfficialsQuizRoundStat {
    key: string;
    answers: number;
    average_percentage: number | null;
}

export interface OfficialsQuizSpotlight {
    slug: string;
    name: string;
    accuracy: number;
    answers: number;
}

export interface GameCountSummary {
    total: number;
    active: number;
    finished: number;
}

export interface GamesSummaryStats {
    quizzes: {
        total_runs: number;
        aman: {
            total_runs: number;
            average_score: number | null;
            total_answers: number;
            safe_rate: number | null;
            hardest_trap: {
                id: string;
                title: string;
                trap_rate: number;
                answers: number;
            } | null;
        };
        fakenews: {
            total_runs: number;
            average_score: number | null;
            total_answers: number;
            accuracy_rate: number | null;
            trickiest_claim: {
                id: string;
                text: string;
                is_true: boolean;
                wrong_rate: number;
                answers: number;
            } | null;
        };
        officials: {
            total_runs: number;
            total_answers: number;
            average_percentage: number | null;
            rounds: OfficialsQuizRoundStat[];
            most_recognized: OfficialsQuizSpotlight | null;
            hardest_official: OfficialsQuizSpotlight | null;
        };
    };
    multiplayer: {
        total_games: number;
        active_now: number;
        chess: GameCountSummary;
        arbaa: GameCountSummary;
        cards: Record<'tarneeb' | 'trix' | 'ludo' | 'barsis', GameCountSummary>;
        guesswho: GameCountSummary & {
            categories: number;
            characters: number;
        };
    };
}

export interface DirectoryStatItem {
    key: string;
    label: string;
    href: string;
    count: number;
}

export interface CommunitySummaryStats {
    transit: {
        routes: number;
        stops: number;
        cities: number;
        approved_drafts: number;
        top_cities: { id: string; name: string; routes: number }[];
    };
    mishwar: {
        places: number;
        photos: number;
        saves: number;
        top_places: { id: number; name: string; category: string; saves: number }[];
    };
    recipes: {
        approved: number;
        meal_plans: number;
    };
    directories: DirectoryStatItem[];
    directories_total: number;
}

export interface Ga4CountryStat {
    id: string;
    name: string;
    users: number;
    share: number;
}

export interface Ga4CountriesPayload {
    items: Ga4CountryStat[];
    breaks: number[];
    total_countries: number;
    other_countries_count: number;
    other_users: number;
    domestic_share: number | null;
    diaspora_share: number | null;
}

export interface Ga4PublicAnalytics {
    synced_at: string;
    window_days: number;
    summary: {
        pageviews: number;
        sessions: number;
        users: number;
        engagement_rate: number | null;
    };
    daily_trend: { day: string; pageviews: number; users: number }[];
    top_modules: { path: string; label: string; views: number }[];
    devices: { key: string; label: string; users: number }[];
    events: { key: string; label: string; count: number }[];
    countries?: Ga4CountriesPayload;
}

export interface PlatformStatsPayload {
    generated_at: string;
    overview: PlatformStatsOverview;
    civic: {
        promises: PromisesStats;
        polls: PollsStats;
        compass: CompassSummaryStats;
        gov_web: GovWebSummaryStats;
        representation: RepresentationStats;
    };
    games: GamesSummaryStats;
    community: CommunitySummaryStats;
    analytics?: Ga4PublicAnalytics | null;
}

export type StatsTabId = 'overview' | 'civic' | 'games' | 'community' | 'analytics';

export const STATS_TABS: readonly { id: StatsTabId; label: string }[] = [
    { id: 'overview', label: 'نظرة عامة' },
    { id: 'civic', label: 'المساءلة' },
    { id: 'games', label: 'الألعاب' },
    { id: 'community', label: 'الأدلة' },
    { id: 'analytics', label: 'الزيارات' },
];

export const PROMISE_STATE_META: readonly {
    key: string;
    label: string;
    barClass: string;
    dotClass: string;
}[] = [
    { key: 'fulfilled', label: 'تحقق', barClass: 'bg-success', dotClass: 'bg-success' },
    { key: 'partially_fulfilled', label: 'تحقق جزئياً', barClass: 'bg-primary', dotClass: 'bg-primary' },
    { key: 'in_progress', label: 'قيد التنفيذ', barClass: 'bg-info', dotClass: 'bg-info' },
    { key: 'pending', label: 'قيد الانتظار', barClass: 'bg-muted-foreground/45', dotClass: 'bg-muted-foreground/45' },
    { key: 'overdue', label: 'متأخر', barClass: 'bg-warning', dotClass: 'bg-warning' },
    { key: 'broken', label: 'لم يتحقق', barClass: 'bg-destructive', dotClass: 'bg-destructive' },
    { key: 'postponed', label: 'أُجّل', barClass: 'bg-secondary-foreground/35', dotClass: 'bg-secondary-foreground/35' },
    { key: 'retracted', label: 'سُحب', barClass: 'bg-border', dotClass: 'bg-border' },
];

export const OFFICIALS_ROUND_LABELS: Record<string, string> = {
    positions: 'المناصب والوزارات',
    governorates: 'المحافظات',
    roles: 'الأدوار والمهام',
    names: 'التعرّف على الأسماء',
};

export const OFFICIAL_TIER_LABELS: Record<string, string> = {
    minister: 'وزراء',
    deputy_minister: 'نواب وزراء ومعاونون',
    agency_head: 'رؤساء هيئات ومؤسسات',
    governor: 'محافظون',
    presidency: 'الرئاسة',
    judicial: 'القضاء',
    advisory: 'مستشارون',
    diplomat: 'دبلوماسيون',
    military_security: 'أمن ودفاع',
};

export const PLACE_CATEGORY_LABELS: Record<string, string> = {
    historical: 'تاريخي',
    natural: 'طبيعي',
    cultural: 'ثقافي',
    religious: 'ديني',
    viewpoint: 'إطلالة',
    market: 'سوق',
    food: 'طعام ومقاهي',
    abandoned: 'مهجور',
    other: 'أخرى',
};

export const PUBLIC_TELEMETRY_EVENTS: readonly {
    category: string;
    examples: string;
    privacy: string;
}[] = [
    {
        category: 'تصفّح الصفحات والتنقل',
        examples: 'زيارات المسارات والأقسام، اختيار الروابط من القائمة والبحث العام (دون نص البحث)',
        privacy: 'مسار الصفحة فقط — تُحذف كل الاستعلامات ورموز الغرف قبل الإرسال',
    },
    {
        category: 'مشاركة البطاقات والتصاميم',
        examples: 'تنزيل أو مشاركة بطاقات النتائج والهوية البصرية (القسم، المقاس، السمة)',
        privacy: 'أعداد مجمّعة فقط دون محتوى البطاقة أو هوية المستخدم',
    },
    {
        category: 'مراحل الاختبارات والألعاب',
        examples: 'بدء وإتمام اختبارات البوصلة وأمان والأخبار الكاذبة ووجوه الدولة',
        privacy: 'إحصاءات مجهولة بالكامل؛ لا تُحفظ عناوين IP أو معرّفات شخصية',
    },
    {
        category: 'تفضيلات الواجهة والأدلة',
        examples: 'تبديل السمة والخط، النقرات الصادرة في دليل الهاتف وموارد السوريين في الخارج',
        privacy: 'مفاتيح القسم والمنصة فقط، مع احترام كامل لإشارة الخصوصية GPC وموافقة الزائر',
    },
];
