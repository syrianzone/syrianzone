export type ServiceStatusKey = 's1' | 's2' | 's3' | 's4' | 's0';
export type SegmentKind = 'c' | 'i' | 'x';
export type ItuStatus = 1 | 2;

export interface TelecomKpi {
    value: string;
    label: string;
    sourceId: SourceId;
}

export interface ServiceStatusInfo {
    label: string;
    shortDescription: string;
    /** CSS color expression for SVG polygon fill (token-based). */
    fill: string;
    /** Tailwind badge classes for status pills (token-based). */
    badgeClass: string;
}

export interface TelecomSource {
    id: SourceId;
    title: string;
    url: string;
}

export interface GovernorateStatus {
    status: ServiceStatusKey;
    ar: string;
    operators: string;
    facts: readonly string[];
    alternatives: string;
    sources: readonly SourceId[];
}

export interface FiberSegment {
    id: string;
    path: readonly NodeId[];
    ar: string;
    kind: SegmentKind;
    itu?: ItuStatus;
    notes: string;
    sources: readonly SourceId[];
}

export interface InternationalRoute {
    name: string;
    type: string;
    capacity: string;
    status: string;
    sources: readonly SourceId[];
}

export interface OperatorSummary {
    name: string;
    status: string;
    sources: readonly SourceId[];
}

export interface TimelineItem {
    date: string;
    summary: string;
    sources: readonly SourceId[];
}

export interface StarlinkPoint {
    id: string;
    coords: readonly [number, number];
    ar: string;
    notes: string;
    sources: readonly SourceId[];
}

export interface StarlinkTimelineItem {
    date: string;
    summary: string;
    sources: readonly SourceId[];
}

export interface ItuSegment {
    uid: number;
    status: 'O' | 'P';
    coords: readonly [number, number][];
}

export interface MapZone {
    id: string;
    label: string;
    bounds: readonly [number, number, number, number] | null;
}

export const SERVICE_STATUS_META: Record<ServiceStatusKey, ServiceStatusInfo> = {
    s1: {
        label: 'جيدة نسبيًا مع أعطال',
        shortDescription: 'خدمة مستقرة غالبًا، أعطال متفرقة',
        fill: 'hsl(var(--success) / 0.30)',
        badgeClass: 'bg-success/15 text-success border-success/30',
    },
    s2: {
        label: 'متذبذبة',
        shortDescription: 'انقطاعات وشكاوى متكررة',
        fill: 'hsl(var(--warning) / 0.38)',
        badgeClass: 'bg-warning/15 text-warning border-warning/30',
    },
    s3: {
        label: 'ضعيفة / انقطاعات متكررة',
        shortDescription: 'قطع كابلات أو أبراج معطلة لفترات',
        fill: 'hsl(var(--destructive) / 0.45)',
        badgeClass: 'bg-destructive/15 text-destructive border-destructive/30',
    },
    s4: {
        label: 'حرجة / مشغلون وطنيون غائبون',
        shortDescription: 'الشبكة الوطنية لا تقدم الخدمة الصوتية',
        fill: 'hsl(var(--destructive) / 0.82)',
        badgeClass: 'bg-destructive text-destructive-foreground border-destructive',
    },
    s0: {
        label: 'بيانات محدودة',
        shortDescription: 'لم نجد تقارير حديثة',
        fill: 'hsl(var(--muted))',
        badgeClass: 'bg-muted text-muted-foreground border-border',
    },
};

export const SOURCES = [
    { id: 'datareportal-2027', title: 'DataReportal — Digital 2027: Syria', url: 'https://datareportal.com/reports/digital-2027-syria' },
    { id: 'datareportal-2026', title: 'DataReportal — Digital 2026: Syria (Ookla)', url: 'https://datareportal.com/reports/digital-2026-syria' },
    { id: 'enab-haykal-3y', title: 'Enab Baladi — Haykal: Full Telecom Coverage Needs Three Years (أيلول 2026)', url: 'https://english.enabbaladi.net/archives/2026/09/haykal-full-telecom-coverage-in-syria-needs-three-years/' },
    { id: 'devtel-mtn-zain', title: 'Developing Telecoms — MTN formalises its exit; Zain to take over (تشرين الثاني 2026)', url: 'https://developingtelecoms.com/telecom-business/telecom-regulation/21139-mtn-formalises-its-exit-from-syria-zain-to-take-over-soon.html' },
    { id: 'obg-syria-2026', title: 'Oxford Business Group — Syria 2026 ICT Overview', url: 'https://oxfordbusinessgroup.com/reports/syria/2026-report/ict/wired-for-recovery-sector-positioned-for-growth-driven-by-reconstruction-investment-and-expanding-private-participation-overview/' },
    { id: 'obg-haykal-interview', title: 'Oxford Business Group — مقابلة الوزير هيكل: العمود الفقري وسيلك لينك', url: 'https://oxfordbusinessgroup.com/articles-interviews/abdul-salam-haykal-minister-of-communications-and-information-technology-fibre-backbone-and-market-reopening-drive-syrias-digital-growth-economic-viewpoint' },
    { id: 'almodon-jordan', title: 'المدن — مسار رديف عبر الأردن لتعزيز الإنترنت (حزيران 2026)', url: 'https://www.almodon.com/economy/2026/06/16/%D8%A7%D9%84%D8%B3%D9%88%D8%B1%D9%8A%D8%A9-%D9%84%D9%84%D8%A7%D8%AA%D8%B5%D8%A7%D9%84%D8%A7%D8%AA-%D9%85%D8%B3%D8%A7%D8%B1-%D8%B1%D8%AF%D9%8A%D9%81-%D8%B9%D8%A8%D8%B1-%D8%A7%D9%84%D8%A3%D8%B1%D8%AF%D9%86-%D9%84%D8%AA%D8%B9%D8%B2%D9%8A%D8%B2-%D8%A7%D9%84%D8%A5%D9%86%D8%AA%D8%B1%D9%86%D8%AA' },
    { id: 'syriatv-tartus', title: 'تلفزيون سوريا — تخريب كبل طرطوس البحري: ماذا كشفت الأزمة؟', url: 'https://www.syria.tv/%D8%AA%D8%AE%D8%B1%D9%8A%D8%A8-%D9%83%D8%A8%D9%84-%D8%B7%D8%B1%D8%B7%D9%88%D8%B3-%D8%A7%D9%84%D8%A8%D8%AD%D8%B1%D9%8A-%D9%85%D8%A7%D8%B0%D8%A7-%D9%83%D8%B4%D9%81%D8%AA-%D8%A7%D9%84%D8%A3%D8%B2%D9%85%D8%A9-%D8%B9%D9%86-%D8%B4%D8%A8%D9%83%D8%A9-%D8%A7%D9%84%D8%A5%D9%86%D8%AA%D8%B1%D9%86%D8%AA-%D8%A7%D9%84%D8%B3%D9%88%D8%B1%D9%8A%D8%A9%D8%9F' },
    { id: 'aydinlik-ugarit2', title: 'Aydınlık — Ugarit-2 kablosu (Ekim 2026)', url: 'https://www.aydinlik.com.tr/haber/sami-gkry-uzerinden-batiya-baglama-cabasi-586981' },
    { id: 'rudaw-hasakah', title: 'Rûdaw Türkçe — Bakan Heykel ile röportaj: Haseke (Nisan 2026)', url: 'https://www.rudaw.net/turkish/middleeast/syria/290420261' },
    { id: 'dez24-raqqa', title: 'Deir Ezzor 24 — Decline in communications services in Raqqa (شباط 2026)', url: 'https://deirezzor24.net/en/decline-in-communications-services-in-raqqa-and-demands-to-improve-infrastructure/' },
    { id: 'dez24-outages', title: 'Deir Ezzor 24 — Frequent communications outages in Deir ez-Zor', url: 'https://deirezzor24.net/en/frequent-communications-outages-in-deir-ezzor-force-residents-to-use-other-operators/' },
    { id: 'enab-raqqa', title: 'عنب بلدي — الرقة.. عودة سيريتل لا تنهي أزمة الاتصالات (تموز 2026)', url: 'https://www.enabbaladi.net/?p=822971' },
    { id: 'enab-idlib', title: 'عنب بلدي — ما تفاصيل عودة شبكة سيريتل إلى إدلب (كانون الثاني 2025)', url: 'https://www.enabbaladi.net/733691/' },
    { id: 'enab-aleppo-rural', title: 'عنب بلدي — سكان ريف حلب مشتتون بين 4G وأيلوكس والتركية (2024)', url: 'https://english.enabbaladi.net/archives/2024/10/residents-of-aleppo-countryside-torn-between-4g-e-lux-and-turkish-networks/' },
    { id: 'enab-daraa-starlink', title: 'عنب بلدي — انقطاع الإنترنت في درعا يدفع إلى ستارلينك (تشرين الثاني 2025)', url: 'https://www.enabbaladi.net/782791/' },
    { id: 'syriatv-south-cut', title: 'تلفزيون سوريا — تخريب الكبل الضوئي يقطع التواصل بين درعا والسويداء ودمشق (تشرين الأول 2025)', url: 'https://www.syria.tv/%D8%AA%D8%AE%D8%B1%D9%8A%D8%A8-%D8%A7%D9%84%D9%83%D8%A8%D9%84-%D8%A7%D9%84%D8%B6%D9%88%D8%A6%D9%8A-%D9%8A%D9%82%D8%B7%D8%B9-%D8%A7%D9%84%D8%AA%D9%88%D8%A7%D8%B5%D9%84-%D8%A8%D9%8A%D9%86-%D8%AF%D8%B1%D8%B9%D8%A7-%D9%88%D8%A7%D9%84%D8%B3%D9%88%D9%8A%D8%AF%D8%A7%D8%A1-%D9%88%D8%AF%D9%85%D8%B4%D9%82' },
    { id: 'stj-suwayda-2025', title: 'سوريون من أجل الحقيقة والعدالة (STJ) — قطع الإنترنت في السويداء خلال هجمات تموز 2025', url: 'https://stj-sy.org/en/syria-sweida-internet-shutdowns-and-the-weaponization-of-communications-during-the-july-2025-attacks/' },
    { id: 'sana-st-tag', title: 'سانا — وسم الشركة السورية للاتصالات (انقطاعات وإصلاحات 2026)', url: 'https://sana.sy/tag/%D8%A7%D9%84%D8%B4%D8%B1%D9%83%D8%A9-%D8%A7%D9%84%D8%B3%D9%88%D8%B1%D9%8A%D8%A9-%D9%84%D9%84%D8%A7%D8%AA%D8%B5%D8%A7%D9%84%D8%A7%D8%AA/' },
    { id: 'syriatv-tag', title: 'تلفزيون سوريا — وسم الاتصالات في سوريا', url: 'https://www.syria.tv/tag/%D8%A7%D9%84%D8%A7%D8%AA%D8%B5%D8%A7%D9%84%D8%A7%D8%AA-%D9%81%D9%8A-%D8%B3%D9%88%D8%B1%D9%8A%D8%A7' },
    { id: 'yenisafak-turkcell', title: 'Yeni Şafak / AA — Turkcell activates roaming in Syria (كانون الأول 2025)', url: 'https://en.yenisafak.com/world/turkcell-activates-mobile-roaming-in-syria-a-key-connectivity-move-3712235' },
    { id: 'ekonomim-turksat', title: 'Ekonomim — TÜRKSAT Suriye uydu tabanlı internet', url: 'https://www.ekonomim.com/ekonomi/turksattan-suriyeye-destek-uydu-tabanli-internet-ve-e-devlet-hizmeti-basladi-haberi-829716' },
    { id: 'aljazeera-rebuild', title: 'الجزيرة نت — كيف تعيد وزارة الاتصالات السورية بناء القطاع؟ (أيار 2025)', url: 'https://www.aljazeera.net/ebusiness/2025/5/12/%d9%85%d9%86-%d8%a7%d9%84%d8%a8%d9%8a%d8%b1%d9%88%d9%82%d8%b1%d8%a7%d8%b7%d9%8a%d8%a9-%d8%a5%d9%84%d9%89-%d8%a7%d9%84%d8%aa%d8%ad%d9%88%d9%84-%d8%a7%d9%84%d8%b1%d9%82%d9%85%d9%8a-%d9%83%d9%8a%d9%81' },
    { id: 'noonpost-hasakah', title: 'Noon Post — Hasakah and Qamishli (شباط 2026)', url: 'https://www.noonpost.com/en/363126/' },
    { id: 'wiki-wafa', title: 'Wikipedia — Wafa Telecom', url: 'https://en.wikipedia.org/wiki/Wafa_Telecom' },
    { id: 'natural-earth', title: 'Natural Earth — حدود المحافظات (admin-1)', url: 'https://www.naturalearthdata.com/' },
    { id: 'noonpost-corridor', title: 'Noon Post — Silk Link وEbla وMedusa: سوريا ممرًا للبيانات (2026)', url: 'https://www.noonpost.com/en/386223/' },
    { id: 'enab-silklink', title: 'Enab Baladi — إطلاق مشروع SilkLink (أيار 2025)', url: 'https://english.enabbaladi.net/archives/2025/05/syrian-ministry-of-communications-launches-silklink-project-to-develop-internet/' },
    { id: 'itu-bbmaps', title: 'ITU BBmaps — طبقة شبكات النقل trx_geocatalogue (بيانات السورية للاتصالات نحو 2013)', url: 'https://bbmaps.itu.int/geonetwork/srv/api/records/f9af598b-da16-4a7a-a757-6cffc02e9565' },
    { id: 'syriauntold-madory', title: 'Syria Untold / Doug Madory — Keeping Syria connected during war (كانون الأول 2025)', url: 'https://syriauntold.com/2025/12/27/keeping-syria-connected-during-war/' },
    { id: 'circleid-aleppo', title: 'CircleID — War-torn Aleppo gets new fiber link (تشرين الأول 2016)', url: 'https://circleid.com/posts/20161012_war_torn_syrian_city_aleppo_gets_new_fiber_link' },
    { id: 'sana-madan', title: 'SANA — إصلاح كبل دير الزور – معدان عتيق (تشرين الثاني 2025)', url: 'https://sana.sy/en/syria/2275895/' },
    { id: 'worldbank-1975', title: 'World Bank — Appraisal of a Telecommunication Project, Syria (1975)', url: 'https://documents1.worldbank.org/curated/en/139621468341930097/pdf/multi-page.pdf' },
    { id: 'sana-dco', title: 'SANA — Syria joins Digital Cooperation Organization (5 أيلول 2026)', url: 'https://sana.sy/en/syria/2340604/' },
    { id: 'sana-code', title: 'سانا — مسودة «الكود السوري للاتصالات» للمباني (آب 2026)', url: 'https://sana.sy/locals/2557226/' },
    { id: 'enab-barqnet', title: 'عنب بلدي — مشروع «برق نت» للألياف إلى المنازل (حزيران 2025)', url: 'https://www.enabbaladi.net/759348/' },
    { id: 'subtelforum-medusa', title: 'SubTel Forum / DCD — Medusa Subsea Cable to Land in Syria (تشرين الأول 2025)', url: 'https://subtelforum.com/medusa-subsea-cable-to-land-in-syria/' },
    { id: 'sana-starlink-homsi', title: 'سانا — مدير الهيئة الناظمة خالد الحمصي: خدمة ستارلينك في سوريا قريبًا (28 آب 2026)', url: 'https://sana.sy/video/2564607/' },
    { id: 'enab-starlink-limits', title: 'عنب بلدي — قيود محتملة تثير تساؤلات حول مستقبل ستارلينك في سوريا (تموز 2026)', url: 'https://www.enabbaladi.net/817895/' },
    { id: 'enab-starlink-warn', title: 'عنب بلدي — «الاتصالات» تحذر من ستارلينك وتقترح حلولًا بديلة (2 شباط 2025)', url: 'https://www.enabbaladi.net/737077/' },
    { id: 'syriatv-starlink-ban', title: 'تلفزيون سوريا — سوريا تحظر حيازة «ستارلينك» والدرون دون ترخيص مسبق (9 آذار 2025)', url: 'https://www.syria.tv/%D8%B3%D9%88%D8%B1%D9%8A%D8%A7-%D8%AA%D8%AD%D8%B8%D8%B1-%D8%AD%D9%8A%D8%A7%D8%B2%D8%A9-%D8%B3%D8%AA%D8%A7%D8%B1%D9%84%D9%8A%D9%86%D9%83-%D9%88%D8%B7%D8%A7%D8%A6%D8%B1%D8%A7%D8%AA-%D8%A7%D9%84%D8%AF%D8%B1%D9%88%D9%86-%D9%85%D9%86-%D8%AF%D9%88%D9%86-%D8%AA%D8%B1%D8%AE%D9%8A%D8%B5-%D9%85%D8%B3%D8%A8%D9%82' },
    { id: 'enab-starlink-dez', title: 'عنب بلدي — حملة أمنية تصادر أجهزة ستارلينك في دير الزور (15 كانون الثاني 2026)', url: 'https://www.enabbaladi.net/791825/' },
    { id: 'enab-starlink-aleppo', title: 'Enab Baladi — Despite its ban, satellite internet spreads in Aleppo (شباط 2025)', url: 'https://english.enabbaladi.net/archives/2025/02/despite-its-ban-satellite-internet-spreads-in-aleppo/' },
    { id: 'syriatv-starlink-talks', title: 'تلفزيون سوريا — الهيئة الناظمة: اتفاق مرتقب لتشغيل «ستارلينك» في سوريا (28 آب 2026)', url: 'https://www.syria.tv/%D8%A7%D9%84%D9%87%D9%8A%D8%A6%D8%A9-%D8%A7%D9%84%D9%86%D8%A7%D8%B8%D9%85%D8%A9-%D9%84%D9%84%D8%A7%D8%AA%D8%B5%D8%A7%D9%84%D8%A7%D8%AA-%D8%A7%D8%AA%D9%81%D8%A7%D9%82-%D9%85%D8%B1%D8%AA%D9%82%D8%A8-%D9%84%D8%AA%D8%B4%D8%BA%D9%8A%D9%84-%D8%B3%D8%AA%D8%A7%D8%B1%D9%84%D9%8A%D9%86%D9%83-%D9%81%D9%8A-%D8%B3%D9%88%D8%B1%D9%8A%D8%A7' },
    { id: 'rvmi-starlink-roam', title: 'RV Mobile Internet — Starlink restricts Roam Unlimited to 30 days abroad (2026)', url: 'https://www.rvmobileinternet.com/starlink-restricts-international-roaming-rules-roam-unlimited-now-limited-to-30-days-abroad/' },
    { id: 'intellinews-iraq', title: 'intellinews — Iraq grants Starlink licence (تموز 2026)', url: 'https://www.intellinews.com/iraq-grants-starlink-licence-as-washington-summit-yields-60bn-in-us-deals-455371/' },
    { id: 'wam-uae', title: 'WAM — TDRA grants Starlink licence in UAE (28 آب 2026)', url: 'https://www.wam.ae/en/article/c1ympym-tdra-grants-starlink-license-provide-satellite' },
] as const;

export type SourceId = (typeof SOURCES)[number]['id'];

export const SOURCE_INDEX_BY_ID: Record<SourceId, number> = Object.fromEntries(
    SOURCES.map((source, index) => [source.id, index + 1]),
) as Record<SourceId, number>;

export const SOURCE_BY_ID: Record<SourceId, TelecomSource> = Object.fromEntries(
    SOURCES.map((source) => [source.id, source]),
) as Record<SourceId, TelecomSource>;

export const TELECOM_KPIS: readonly TelecomKpi[] = [
    {
        value: '21.2 مليون',
        label: 'اتصال خلوي نشط أواخر 2026 (79.5% من السكان) — GSMA عبر DataReportal',
        sourceId: 'datareportal-2027',
    },
    {
        value: '35.8%',
        label: 'نسبة مستخدمي الإنترنت نهاية 2026 (9.54 مليون)',
        sourceId: 'datareportal-2027',
    },
    {
        value: '24.7 / 3.35',
        label: 'ميغابت/ث: متوسط تنزيل الموبايل / الثابت نهاية 2025 (Ookla)',
        sourceId: 'datareportal-2026',
    },
    {
        value: '25%',
        label: 'من أبراج الاتصالات فقط مربوطة بالألياف الضوئية، بحسب الوزير (تموز 2026)',
        sourceId: 'obg-haykal-interview',
    },
    {
        value: '~3 سنوات',
        label: 'المدة التي قدّرها وزير الاتصالات للوصول إلى تغطية كاملة (أيلول 2026)',
        sourceId: 'enab-haykal-3y',
    },
];

export const GOVERNORATE_STATUS: Record<string, GovernorateStatus> = {
    'SY-DI': {
        status: 's1',
        ar: 'دمشق',
        operators: 'سيريتل، MTN (تنتقل إلى زين)، السورية للاتصالات (ثابت)',
        facts: [
            'من أولويات تغطية 4G؛ ومع حلب وحمص تولّد أكثر من 65% من حركة إنترنت الموبايل.',
            'أول مكالمة VoLTE في سوريا أُجريت في دمشق عبر منصة MTN التجريبية (نيسان 2026).',
            'حزيران 2026: خروج آلاف الخطوط في باب شرقي وباب توما بسبب سرقة كابلات، وانقطاع عن آلاف المشتركين في الإخلاص ومحيط جامعة دمشق.',
        ],
        alternatives: '—',
        sources: ['obg-syria-2026', 'sana-st-tag', 'syriatv-tag'],
    },
    'SY-RD': {
        status: 's2',
        ar: 'ريف دمشق',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: [
            'حزيران 2026: إعادة الخدمات إلى مناطق عدة بعد إصلاح الكبل الضوئي.',
            'من المحافظات التي رصدت فيها عنب بلدي شكاوى من ضعف التغطية وبطء الإنترنت (أيلول 2026).',
        ],
        alternatives: '—',
        sources: ['enab-haykal-3y', 'sana-st-tag'],
    },
    'SY-HL': {
        status: 's2',
        ar: 'حلب',
        operators: 'سيريتل، MTN، تراسل؛ وفي الريف الشمالي شبكات تركية ومحلية',
        facts: [
            'مدينة حلب من أولويات تغطية 4G.',
            'مطلع حزيران 2026 حُوّلت حركة الإنترنت لمشتركي تراسل وسيريتل في حلب عبر المسار التركي.',
            'الريف الشمالي (اعزاز وغيرها) يعتمد منذ سنوات على مزوّدين أتراك وخطوط Turkcell وTürk Telekom وشبكتي 4G وأيلوكس؛ تفعيل الخط التركي يحتاج غالبًا بطاقة الحماية المؤقتة.',
        ],
        alternatives: 'Turkcell، Türk Telekom، أيلوكس، شبكة 4G المحلية',
        sources: ['obg-syria-2026', 'almodon-jordan', 'enab-aleppo-rural'],
    },
    'SY-ID': {
        status: 's2',
        ar: 'إدلب',
        operators: 'سيريتل (عائدة منذ 2025)، شبكات وخطوط تركية',
        facts: [
            'غابت شبكة سيريتل منذ 2015، وبدأت تركيب أبراج 4G في كانون الثاني 2025.',
            'اعتمد السكان طوال سنوات على إنترنت مزوّدين من تركيا وخطوط تركية قرب الحدود.',
            'قال صاحب شركة إنترنت للجزيرة (2025) إن خدمة الشمال أفضل بعشرات المرات بفضل المصادر التركية المباشرة والكابلات الضوئية.',
        ],
        alternatives: 'خطوط تركية، مزوّدو إنترنت محليون عبر تركيا',
        sources: ['enab-idlib', 'aljazeera-rebuild'],
    },
    'SY-HI': {
        status: 's1',
        ar: 'حمص',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: [
            'من مدن أولوية 4G الثلاث.',
            '31 أيار 2026: عودة الخدمات بعد إصلاح أضرار الكابلات الضوئية بين دمشق وحمص.',
        ],
        alternatives: '—',
        sources: ['obg-syria-2026', 'sana-st-tag'],
    },
    'SY-HM': {
        status: 's0',
        ar: 'حماة',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: ['لم نعثر على تقارير محددة حديثة عن تغطية حماة في المصادر التي راجعناها.'],
        alternatives: '—',
        sources: [],
    },
    'SY-LA': {
        status: 's2',
        ar: 'اللاذقية',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: ['من المحافظات التي رصدت فيها عنب بلدي شكاوى من تفاوت الجودة وانقطاع الإنترنت (أيلول 2026).'],
        alternatives: '—',
        sources: ['enab-haykal-3y'],
    },
    'SY-TA': {
        status: 's2',
        ar: 'طرطوس',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: [
            'نقطة إنزال الكبلين البحريين: أوغاريت (إلى قبرص) وأليتار (إلى الإسكندرية)، ومستقبلًا أوغاريت 2 وميدوسا.',
            '14–15 حزيران 2026: عمل تخريبي على كبل طرطوس–الإسكندرية أثّر على جودة الإنترنت وطنيًا، وأُعيد تشغيله خلال نحو 50 ساعة (16–17 حزيران).',
            'انقطاعات في بعض أحياء مدينة طرطوس وشكاوى من الإنترنت في بانياس (آب 2026).',
        ],
        alternatives: '—',
        sources: ['almodon-jordan', 'syriatv-tartus', 'aydinlik-ugarit2', 'sana-st-tag'],
    },
    'SY-DR': {
        status: 's3',
        ar: 'درعا',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: [
            'انقطاعات الإنترنت دفعت سكانًا إلى ستارلينك عبر وسطاء (تشرين الثاني 2025).',
            'تشرين الأول 2025: تخريب الكبل الضوئي قطع التواصل بين درعا والسويداء ودمشق.',
            'مسار دولي رديف عبر الأردن إلى خليج العقبة قيد التشغيل (أُعلن حزيران 2026).',
        ],
        alternatives: 'ستارلينك (غير رسمي)',
        sources: ['enab-daraa-starlink', 'syriatv-south-cut', 'almodon-jordan'],
    },
    'SY-SU': {
        status: 's3',
        ar: 'السويداء',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: [
            'انقطاع متكرر للإنترنت عطّل الطلبة والتواصل (نيسان 2025).',
            'تقرير لمنظمة سوريون من أجل الحقيقة والعدالة يتناول قطع الإنترنت خلال أحداث تموز 2025.',
            'تشرين الأول 2025: انقطاع بسبب تخريب الكبل الضوئي الرابط مع درعا ودمشق.',
        ],
        alternatives: '—',
        sources: ['syriatv-south-cut', 'stj-suwayda-2025'],
    },
    'SY-QU': {
        status: 's3',
        ar: 'القنيطرة',
        operators: 'سيريتل، MTN، السورية للاتصالات',
        facts: [
            'آب 2026: توقف خدمات الاتصالات والإنترنت بعد قطع الكابل الضوئي بين دمشق والقنيطرة، مع صيانة في قرية القصيبة.',
        ],
        alternatives: '—',
        sources: ['syriatv-tag'],
    },
    'SY-RA': {
        status: 's3',
        ar: 'الرقة',
        operators: 'سيريتل (عائدة، تغطية ضعيفة)، MTN جزئيًا',
        facts: [
            'تخريب أبراج MTN وسيريتل خلال فترة سيطرة قسد أوقف الخدمة أشهرًا؛ أعيدت جزئيًا على أبراج قديمة.',
            'الإنترنت عبر خدمة «مترو» قادمة من العراق مرورًا بالقامشلي، بسرعات محدودة.',
            'تموز 2026: توقف «آرسيل» في معظم المحافظة، وضعف سيريتل في أحياء مثل الأندلس.',
        ],
        alternatives: 'آرسيل (متوقفة في معظم المناطق)، إنترنت عبر العراق',
        sources: ['dez24-raqqa', 'enab-raqqa'],
    },
    'SY-DY': {
        status: 's3',
        ar: 'دير الزور',
        operators: 'سيريتل، MTN (انقطاعات كاملة متكررة)',
        facts: [
            'شهدت انقطاعًا كاملًا لسيريتل وMTN وإنترنت البريد، فلجأ سكان قرب الفرات إلى شرائح «آرسيل» من أبراج في مناطق قسد.',
            'أعلنت الوزارة نتائج استجابة طارئة لدعم الشبكة في المنطقة الشرقية (أيار 2026).',
        ],
        alternatives: 'آرسيل، إنترنت فضائي',
        sources: ['dez24-outages', 'sana-st-tag'],
    },
    'SY-HA': {
        status: 's4',
        ar: 'الحسكة',
        operators: 'شبكات محلية؛ خطوط سيريتل مغلقة منذ سنوات',
        facts: [
            'قال الوزير (نيسان 2026) إن خطوط الدولة وسيريتل مغلقة في الحسكة منذ سنوات وإعادتها جارية تدريجيًا دون موعد محدد.',
            'الإنترنت متاح في الشرق لكن المكالمات الصوتية لا؛ وأكد عدم إزالة الشبكة القائمة دون بديل مباشر.',
            'شباط 2026: قطع الإنترنت الفضائي وشبكة Rcell المحلية في المحافظة خلال دخول القوات الحكومية.',
        ],
        alternatives: 'Rcell، إنترنت فضائي',
        sources: ['rudaw-hasakah', 'noonpost-hasakah'],
    },
    'SY-X01~': {
        status: 's0',
        ar: 'منطقة فض الاشتباك (UNDOF)',
        operators: '—',
        facts: ['منطقة فاصلة تشرف عليها الأمم المتحدة، لا تتوفر عنها بيانات اتصالات.'],
        alternatives: '—',
        sources: [],
    },
};

export const INTERNATIONAL_ROUTES: readonly InternationalRoute[] = [
    { name: 'أوغاريت: طرطوس ← قبرص (1995، 239 كم)', type: 'بحري', capacity: 'نحو 1.2 تيرابت/ث', status: 'المسار الرئيسي حاليًا', sources: ['syriatv-tartus'] },
    { name: 'أليتار: طرطوس ← الإسكندرية (1997، 787 كم)', type: 'بحري', capacity: 'نحو 200 غيغابت/ث', status: 'تخريب 14–15 حزيران 2026، أعيد خلال ~50 ساعة', sources: ['syriatv-tartus', 'sana-st-tag'] },
    { name: 'المسار البري عبر تركيا', type: 'بري', capacity: '200–800 غيغابت/ث أو حتى 1 تيرابت/ث (مصادر متعارضة)', status: 'عامل؛ حلب تمر عبره منذ حزيران 2026', sources: ['almodon-jordan', 'syriatv-tartus'] },
    { name: 'المسار الرديف عبر الأردن إلى العقبة', type: 'بري', capacity: 'غير معلنة', status: 'قيد التشغيل (أُعلن حزيران 2026)', sources: ['almodon-jordan'] },
    { name: 'أوغاريت 2 (إيبلا): طرطوس ← بنتاسخينوس (قبرص)، ~240 كم، 24 زوج ألياف', type: 'بحري', capacity: '31 تيرابت/ث قابلة إلى 370', status: 'وُقّع 28 تموز 2026؛ الخدمة مطلع 2028', sources: ['aydinlik-ugarit2', 'noonpost-corridor'] },
    { name: 'سيلك لينك: شبكة ألياف وطنية 4,500 كم + مراكز بيانات ومحطات إنزال', type: 'عمود فقري', capacity: 'حتى 100 تيرابت/ث', status: 'stc ‏75% والصندوق السيادي 25%، نحو 800 مليون دولار، مرحلتان خلال 18–24 شهرًا', sources: ['obg-syria-2026', 'noonpost-corridor'] },
    { name: 'ميدوسا: إنزال في طرطوس (AFR-IX)', type: 'بحري', capacity: 'غير معلنة', status: 'اتفاق إنزال مع السورية للاتصالات في تشرين الأول 2025؛ ذكر الوزير ربط طرطوس بالبرتغال بحلول 2028', sources: ['subtelforum-medusa', 'obg-haykal-interview'] },
    { name: 'البوابة الدولية', type: 'تجميع', capacity: 'ترقية إلى 5 تيرابت/ث', status: 'قيد التطوير', sources: ['syriatv-tartus'] },
];

export const OPERATORS: readonly OperatorSummary[] = [
    { name: 'سيريتل', status: 'المشغل الأكبر؛ تحت إشراف الدولة. عادت إلى إدلب (2025) والرقة (2026)، ولم تعد بعد بالكامل إلى الحسكة.', sources: ['enab-idlib', 'enab-raqqa', 'rudaw-hasakah'] },
    { name: 'MTN سوريا ← زين', status: 'زين فازت بالرخصة (حزيران–تموز 2026، عرض 747 مليون دولار، 20+5 سنوات، استثمار مخطط يتجاوز 1.5 مليار). تسوية خروج MTN في تشرين الثاني 2026، والتشغيل التجاري لزين في الربع الأول 2027 دون تغيير الشرائح.', sources: ['devtel-mtn-zain'] },
    { name: 'وفا تيليكوم', status: 'المشغل الثالث المرخص في 2022، أُغلق في كانون الأول 2024. السوق يبقى بمشغلين اثنين لخمس سنوات.', sources: ['wiki-wafa'] },
    { name: 'السورية للاتصالات', status: 'الهاتف الثابت والإنترنت الأرضي والبوابة الدولية؛ مشروع «برق نت» للألياف إلى المشتركين.', sources: ['enab-barqnet'] },
    { name: 'ستارلينك', status: 'لا خدمة رسمية: الحيازة دون ترخيص مخالفة منذ 2025، والمستخدمون يعتمدون على اشتراكات عبر وسطاء. الهيئة الناظمة أعلنت في آب 2026 مفاوضات «متقدمة جدًا» مع SpaceX.', sources: ['enab-starlink-warn', 'sana-starlink-homsi'] },
    { name: 'Türksat / Turkcell', status: 'Türksat توفر إنترنت فضائيًا (Ka-band) لمؤسسات عامة؛ Turkcell فعّلت التجوال الدولي في سوريا منذ 23 كانون الأول 2025.', sources: ['ekonomim-turksat', 'yenisafak-turkcell'] },
];

export const TIMELINE: readonly TimelineItem[] = [
    { date: 'كانون الثاني 2025', summary: 'سيريتل تبدأ تركيب أبراج 4G في إدلب بعد غياب عشر سنوات.', sources: ['enab-idlib'] },
    { date: 'أيار 2025', summary: 'أول تجارب 5G في سوريا (سيريتل وMTN)، وإطلاق مشروع سيلك لينك.', sources: ['enab-silklink'] },
    { date: 'تشرين الأول 2025', summary: 'توقيع اتفاق إنزال كبل ميدوسا البحري في طرطوس مع السورية للاتصالات.', sources: ['subtelforum-medusa'] },
    { date: 'كانون الأول 2025', summary: 'Turkcell تفعّل التجوال الدولي في سوريا.', sources: ['yenisafak-turkcell'] },
    { date: 'شباط 2026', summary: 'stc تفوز بمشروع سيلك لينك (نحو 800 مليون دولار).', sources: ['obg-syria-2026'] },
    { date: 'آذار 2026', summary: 'طرح رخصة مشغل جديد بديل لـ MTN في MWC برشلونة.', sources: ['devtel-mtn-zain'] },
    { date: 'نيسان 2026', summary: 'أول مكالمة VoLTE في دمشق.', sources: ['obg-syria-2026'] },
    { date: 'حزيران 2026', summary: 'تخريب كبل طرطوس–الإسكندرية ثم إصلاحه؛ إعلان مسار رديف عبر الأردن، وفوز زين بمناقصة رخصة المشغل الثاني.', sources: ['syriatv-tartus', 'almodon-jordan', 'devtel-mtn-zain'] },
    { date: 'تموز 2026', summary: 'توقيع اتفاقية كبل أوغاريت 2 البحري في 28 تموز.', sources: ['aydinlik-ugarit2'] },
    { date: 'آب 2026', summary: 'نشر مسودة «الكود السوري للاتصالات» للمباني للتشاور العام: الألياف أساس المباني الجديدة والجاهزية لـ 5G.', sources: ['sana-code'] },
    { date: 'آب 2026', summary: 'الهيئة الناظمة: المفاوضات مع SpaceX لتشغيل ستارلينك رسميًا «متقدمة جدًا»، والأمل باتفاق خلال أسابيع (28 آب).', sources: ['sana-starlink-homsi', 'syriatv-starlink-talks'] },
    { date: 'أيلول 2026', summary: 'انضمام سوريا رسميًا إلى منظمة التعاون الرقمي (5 أيلول)؛ والوزير يقدّر حاجة التغطية الكاملة بنحو 3 سنوات.', sources: ['sana-dco', 'enab-haykal-3y'] },
    { date: 'تشرين الثاني 2026', summary: 'اكتمال التسوية القانونية مع MTN؛ زين تبدأ تجاريًا في الربع الأول 2027.', sources: ['devtel-mtn-zain'] },
];

export const NODES = {
    dam: [36.29, 33.51],
    qut: [36.6, 33.74],
    nbk: [36.73, 34.02],
    hom: [36.72, 34.73],
    rst: [36.73, 34.92],
    ham: [36.75, 35.13],
    maa: [36.67, 35.65],
    srq: [36.8, 35.86],
    alp: [37.16, 36.2],
    idl: [36.63, 35.93],
    ari: [36.61, 35.81],
    jsr: [36.32, 35.81],
    lat: [35.78, 35.52],
    jab: [35.93, 35.36],
    ban: [35.94, 35.18],
    tar: [35.89, 34.89],
    tlk: [36.26, 34.67],
    raq: [39.01, 35.95],
    tbq: [38.55, 35.84],
    msk: [38.08, 35.96],
    mdn: [39.65, 35.74],
    dez: [40.14, 35.33],
    myd: [40.45, 35.02],
    buk: [40.92, 34.45],
    shd: [40.73, 36.05],
    has: [40.75, 36.5],
    qam: [41.23, 37.05],
    dar: [36.1, 32.62],
    snm: [36.18, 33.07],
    suw: [36.57, 32.71],
    shb: [36.63, 32.85],
    qun: [35.88, 33.17],
    qat: [36.08, 33.44],
    pal: [38.27, 34.55],
    bab: [37.52, 36.37],
    mnb: [37.95, 36.53],
    nas: [36.21, 32.52],
    mas: [36.06, 33.64],
    bas: [37.08, 36.63],
    bhw: [36.68, 36.24],
    irq: [42.0, 36.95],
} as const satisfies Record<string, readonly [number, number]>;

export type NodeId = keyof typeof NODES;

export const TOWNS: readonly (readonly [string, NodeId])[] = [
    ['القطيفة', 'qut'],
    ['النبك', 'nbk'],
    ['الرستن', 'rst'],
    ['معرة النعمان', 'maa'],
    ['سراقب', 'srq'],
    ['أريحا', 'ari'],
    ['جسر الشغور', 'jsr'],
    ['جبلة', 'jab'],
    ['بانياس', 'ban'],
    ['تلكلخ', 'tlk'],
    ['الطبقة', 'tbq'],
    ['مسكنة', 'msk'],
    ['معدان', 'mdn'],
    ['الميادين', 'myd'],
    ['البوكمال', 'buk'],
    ['الشدادي', 'shd'],
    ['الصنمين', 'snm'],
    ['شهبا', 'shb'],
    ['قطنا', 'qat'],
    ['تدمر', 'pal'],
    ['الباب', 'bab'],
    ['منبج', 'mnb'],
    ['معبر باب السلامة', 'bas'],
    ['معبر باب الهوى', 'bhw'],
    ['معبر درعا–الرمثا', 'nas'],
    ['معبر جديدة يابوس', 'mas'],
];

export const TOWN_LABEL_BELOW: ReadonlySet<NodeId> = new Set<NodeId>([
    'mas', 'qut', 'rst', 'ari', 'ban', 'tlk', 'myd', 'snm', 'qat', 'bab', 'bhw', 'nas', 'mdn',
]);

export const FIBER_SEGMENTS: readonly FiberSegment[] = [
    { id: 'dam-hom', path: ['dam', 'qut', 'nbk', 'hom'], ar: 'دمشق – القطيفة – النبك – حمص', kind: 'c', itu: 1, notes: 'محور الشبكة الرئيسي. مسجّل «في الخدمة» في بيانات الاتحاد الدولي للاتصالات، وكان جزءًا من مسار DWDM الوحيد (دمشق–حمص–طرطوس، 400 كم) الذي حمل كل إنترنت سوريا في تشرين الثاني 2012. أُعيدت الخدمة عليه بعد إصلاح أضرار في 31 أيار 2026.', sources: ['itu-bbmaps', 'syriauntold-madory', 'sana-st-tag'] },
    { id: 'hom-tar', path: ['hom', 'tlk', 'tar'], ar: 'حمص – تلكلخ – طرطوس', kind: 'c', itu: 2, notes: 'يربط محطة الإنزال البحري في طرطوس بالداخل. جزء من مسار DWDM دمشق–حمص–طرطوس العامل منذ 2012 على الأقل. بيانات الاتحاد الدولي تصنّفه «مخططًا»، وهي بيانات قديمة أرسلتها السورية للاتصالات نحو 2013.', sources: ['syriauntold-madory', 'itu-bbmaps'] },
    { id: 'hom-alp', path: ['hom', 'rst', 'ham', 'maa', 'srq', 'alp'], ar: 'حمص – الرستن – حماة – معرة النعمان – سراقب – حلب', kind: 'c', itu: 1, notes: 'مسجّل «في الخدمة» لدى الاتحاد الدولي. ضمّت سراقب منشأة اتصالات حيوية دُمّرت في آب 2013 فانقطع الشمال. وفي تشرين الأول 2016 أعلنت الوزارة إنجاز خط ألياف يربط حلب بالشبكة المركزية في دمشق.', sources: ['itu-bbmaps', 'syriauntold-madory', 'circleid-aleppo'] },
    { id: 'alp-lat', path: ['alp', 'srq', 'ari', 'jsr', 'lat'], ar: 'حلب – أريحا – جسر الشغور – اللاذقية', kind: 'c', itu: 2, notes: 'في تشرين الأول 2016 حلّ كبل ألياف محل وصلة الميكروويف بين حلب واللاذقية. الاتحاد الدولي يصنّف الربط «مخططًا». المسار الدقيق غير منشور، والمرسوم هنا على الطريق M4.', sources: ['syriauntold-madory', 'itu-bbmaps'] },
    { id: 'lat-tar', path: ['lat', 'jab', 'ban', 'tar'], ar: 'اللاذقية – جبلة – بانياس – طرطوس', kind: 'i', itu: 2, notes: 'الاتحاد الدولي يصنّف الربط الساحلي «مخططًا». لم نجد تقريرًا يؤكد تشغيله؛ المسار مفترض على الطريق الساحلي.', sources: ['itu-bbmaps'] },
    { id: 'alp-idl', path: ['srq', 'idl'], ar: 'سراقب – إدلب', kind: 'i', notes: 'وصلة مفترضة. في 2013 وصل خط ألياف مستعجل حلب بشبكة Türk Telekom عبر إدلب وبقي حتى آذار 2015.', sources: ['syriauntold-madory'] },
    { id: 'alp-raq', path: ['alp', 'msk', 'tbq', 'raq'], ar: 'حلب – مسكنة – الطبقة – الرقة', kind: 'i', notes: 'مسار مفترض على محور الفرات. في الرقة يصل الإنترنت حاليًا عبر خدمة «مترو» من العراق.', sources: ['dez24-raqqa'] },
    { id: 'raq-mdn', path: ['raq', 'mdn'], ar: 'الرقة – معدان', kind: 'i', notes: 'مسار مفترض يصل الرقة بريف دير الزور الغربي.', sources: [] },
    { id: 'mdn-dez', path: ['mdn', 'dez'], ar: 'معدان عتيق – دير الزور', kind: 'c', notes: 'تشرين الثاني 2025: بدأت السورية للاتصالات إصلاح كبل الألياف الذي يربط مدينة دير الزور بالريف الغربي حتى معدان عتيق قرب حدود الرقة، واستبدال الأجزاء التالفة وتدعيم نقاط الربط مع الشبكة الوطنية.', sources: ['sana-madan'] },
    { id: 'dez-buk', path: ['dez', 'myd', 'buk'], ar: 'دير الزور – الميادين – البوكمال', kind: 'i', notes: 'مسار مفترض على الفرات نحو الحدود العراقية، حيث يضع مخطط سيلك لينك نقطة ربط مع العراق.', sources: ['obg-syria-2026'] },
    { id: 'dez-qam', path: ['dez', 'shd', 'has', 'qam'], ar: 'دير الزور – الشدادي – الحسكة – القامشلي', kind: 'i', notes: 'مسار مفترض. وثيقة البنك الدولي (1975) تذكر محور حمص–الرقة–دير الزور–الحسكة لشبكة الميكروويف. خطوط الدولة في الحسكة مغلقة منذ سنوات، وإعادتها جارية تدريجيًا (نيسان 2026).', sources: ['worldbank-1975', 'rudaw-hasakah'] },
    { id: 'hom-dez', path: ['hom', 'pal', 'dez'], ar: 'حمص – تدمر – دير الزور', kind: 'i', notes: 'مسار صحراوي مفترض. تدمر مدرجة كمركز تبديل في سيلك لينك، ووثيقة البنك الدولي (1975) تذكر نظامًا محوريًا بين دمشق وحلب واللاذقية وتدمر.', sources: ['enab-silklink', 'worldbank-1975'] },
    { id: 'alp-mnb', path: ['alp', 'bab', 'mnb'], ar: 'حلب – الباب – منبج', kind: 'i', notes: 'مسار مفترض لا تتوفر عنه بيانات منشورة.', sources: [] },
    { id: 'dam-dar', path: ['dam', 'snm', 'dar'], ar: 'دمشق – الصنمين – درعا', kind: 'c', itu: 1, notes: 'مسجّل «في الخدمة» لدى الاتحاد الدولي. في تشرين الأول 2025 قطع تخريب الكبل الضوئي التواصل بين درعا والسويداء ودمشق.', sources: ['itu-bbmaps', 'syriatv-south-cut'] },
    { id: 'dam-suw', path: ['dam', 'shb', 'suw'], ar: 'دمشق – شهبا – السويداء', kind: 'c', notes: 'تضرر في حادثة تخريب تشرين الأول 2025.', sources: ['syriatv-south-cut'] },
    { id: 'suw-dar', path: ['suw', 'dar'], ar: 'السويداء – درعا', kind: 'c', notes: 'جزء من الربط الجنوبي الذي انقطع في تشرين الأول 2025.', sources: ['syriatv-south-cut'] },
    { id: 'dam-qun', path: ['dam', 'qat', 'qun'], ar: 'دمشق – قطنا – القنيطرة', kind: 'c', notes: 'آب 2026: توقف الاتصالات والإنترنت في القنيطرة بعد قطع هذا الكابل، مع صيانة في قرية القصيبة.', sources: ['syriatv-tag'] },
    { id: 'x-bas', path: ['alp', 'bas'], ar: 'حلب – معبر باب السلامة (تركيا)', kind: 'x', itu: 1, notes: 'مسجّل «في الخدمة» لدى الاتحاد الدولي ويتصل من الجانب التركي بغازي عنتاب. حُوّلت حركة حلب إلى المسار التركي في حزيران 2026.', sources: ['itu-bbmaps', 'almodon-jordan'] },
    { id: 'x-bhw', path: ['alp', 'bhw'], ar: 'حلب – معبر باب الهوى (تركيا)', kind: 'x', itu: 1, notes: 'مسجّل «في الخدمة» لدى الاتحاد الدولي ويتصل من الجانب التركي بأنطاكيا. ربط مستعجل عبر إدلب إلى Türk Telekom عمل بين 2013 و2015.', sources: ['itu-bbmaps', 'syriauntold-madory'] },
    { id: 'x-jor', path: ['dar', 'nas'], ar: 'درعا – معبر الرمثا (الأردن)', kind: 'x', itu: 1, notes: 'مسجّل «في الخدمة» لدى الاتحاد الدولي. المسار الرديف عبر الأردن إلى العقبة أُعلن في حزيران 2026.', sources: ['itu-bbmaps', 'almodon-jordan'] },
    { id: 'x-irq', path: ['irq', 'qam'], ar: 'العراق – القامشلي', kind: 'x', notes: 'خدمة إنترنت «مترو» من العراق عبر القامشلي إلى الرقة؛ تشغيل محلي خارج الشبكة الوطنية.', sources: ['dez24-raqqa'] },
];

export const ITU_SEGMENTS: readonly ItuSegment[] = [
    { uid: 6397, status: 'O', coords: [[36.105221, 32.6245], [36.31345, 33.519299]] },
    { uid: 6398, status: 'O', coords: [[36.31345, 33.519299], [36.71817, 34.733879]] },
    { uid: 6399, status: 'O', coords: [[36.71817, 34.733879], [37.159279, 36.215549]] },
    { uid: 6400, status: 'O', coords: [[37.159279, 36.215549], [37.084119, 36.62721]] },
    { uid: 6401, status: 'O', coords: [[37.159279, 36.215549], [36.68203555, 36.23541062]] },
    { uid: 6402, status: 'P', coords: [[37.159279, 36.215549], [35.7924, 35.52145]] },
    { uid: 6403, status: 'P', coords: [[35.7924, 35.52145], [35.897831, 34.891788]] },
    { uid: 6404, status: 'P', coords: [[35.897831, 34.891788], [36.71817, 34.733879]] },
    { uid: 6396, status: 'O', coords: [[36.20975361, 32.52275194], [36.105221, 32.6245]] },
    { uid: 6405, status: 'O', coords: [[36.105221, 32.6245], [36.009908, 32.568071]] },
    { uid: 22835, status: 'O', coords: [[37.084119, 36.62721], [37.38958, 37.068771]] },
    { uid: 22837, status: 'O', coords: [[36.14897755, 36.21160097], [36.682035, 36.235411]] },
];

export const SILKLINK_CORRIDORS: readonly (readonly NodeId[])[] = [
    ['tar', 'hom', 'dam'],
    ['dam', 'dar', 'nas'],
    ['dam', 'mas'],
    ['hom', 'ham', 'alp', 'bas'],
    ['dam', 'pal'],
    ['hom', 'pal'],
    ['pal', 'dez', 'buk'],
];

export const SILKLINK_NODES: readonly (readonly [NodeId, string])[] = [
    ['dam', 'دمشق'],
    ['alp', 'حلب'],
    ['pal', 'مركز تدمر'],
    ['dez', 'المنطقة الشرقية'],
    ['dar', 'المنطقة الجنوبية'],
    ['tar', 'محطة الإنزال'],
];

export const BORDER_CROSSINGS: readonly (readonly [NodeId, string])[] = [
    ['nas', 'الأردن'],
    ['mas', 'لبنان'],
    ['bas', 'تركيا'],
    ['buk', 'العراق'],
];

export const STARLINK_POINTS: readonly StarlinkPoint[] = [
    {
        id: 'star-aleppo',
        coords: [37.16, 36.2],
        ar: 'حلب',
        notes: 'رغم الحظر انتشر الإنترنت الفضائي في حلب مطلع 2025، وكان المستخدمون يجلبون الأجهزة من محافظات أخرى بأسعار متفاوتة.',
        sources: ['enab-starlink-aleppo', 'enab-starlink-warn', 'sana-starlink-homsi'],
    },
    {
        id: 'star-daraa',
        coords: [36.1, 32.62],
        ar: 'درعا',
        notes: 'بعد تخريب الكبل الضوئي بين درعا ودمشق وتكرار الانقطاعات، لجأ سكان إلى ستارلينك وتشارك بعضهم اشتراكًا واحدًا (تشرين الثاني 2025).',
        sources: ['enab-daraa-starlink', 'enab-starlink-warn', 'sana-starlink-homsi'],
    },
    {
        id: 'star-dez',
        coords: [40.14, 35.33],
        ar: 'دير الزور',
        notes: 'كانون الثاني 2026: حملة تفتيش للهيئة الناظمة مع قوى الأمن الداخلي صادرت أجهزة ستارلينك من محال تقدم خدمة الإنترنت؛ وقال مسؤول محلي إن الأجهزة غير مرخصة في المناطق التي تصلها خدمات السورية للاتصالات.',
        sources: ['enab-starlink-dez', 'enab-starlink-warn', 'sana-starlink-homsi'],
    },
];

export const STARLINK_TIMELINE: readonly StarlinkTimelineItem[] = [
    { date: '2 شباط 2025', summary: 'الهيئة الناظمة: حيازة أجهزة ستارلينك أو توزيع الإنترنت الفضائي دون ترخيص يعرّض للمساءلة القانونية؛ ودعوة القطاع الخاص إلى تغطية المناطق النائية بشبكات لاسلكية على تردد 5 غيغاهرتز.', sources: ['enab-starlink-warn'] },
    { date: 'شباط 2025', summary: 'انتشار الأجهزة في حلب رغم الحظر، بأسعار متفاوتة بين البائعين.', sources: ['enab-starlink-aleppo'] },
    { date: '9 آذار 2025', summary: 'إعلان حظر حيازة ستارلينك وطائرات الدرون دون ترخيص مسبق.', sources: ['syriatv-starlink-ban'] },
    { date: 'تشرين الثاني 2025', summary: 'انقطاعات درعا تدفع السكان إلى ستارلينك وتقاسم الاشتراكات.', sources: ['enab-daraa-starlink'] },
    { date: 'كانون الثاني 2026', summary: 'مصادرة أجهزة ستارلينك من محال الإنترنت في دير الزور.', sources: ['enab-starlink-dez'] },
    { date: 'تموز 2026', summary: 'إشعارات للمستخدمين بتقييد باقات Roam Unlimited إلى 30 يومًا خارج بلد التسجيل اعتبارًا من 17 آب 2026؛ المستخدمون في سوريا يعتمدون على اشتراكات مسجلة في دول أخرى عبر وسطاء، وحصل بعضهم على موافقات خطية استثنائية من الهيئة.', sources: ['enab-starlink-limits', 'rvmi-starlink-roam'] },
    { date: '28 آب 2026', summary: 'المدير العام للهيئة الناظمة خالد الحمصي: المفاوضات مع SpaceX «متقدمة جدًا» وتتركز على تفاصيل اقتصادية وفنية، والأمل باتفاق خلال أسابيع، على أن يبدأ التشغيل الرسمي بعده. وأضاف أن ستارلينك أعلى كلفة من الألياف الضوئية التي تبقى أكثر موثوقية.', sources: ['sana-starlink-homsi', 'syriatv-starlink-talks'] },
    { date: 'في المنطقة (2026)', summary: 'رخّصت العراق والإمارات لستارلينك خلال 2026، بينما لم يُعلن عن توقيع الاتفاق الرسمي في سوريا حتى كانون الأول 2026.', sources: ['intellinews-iraq', 'wam-uae'] },
];

export const CITIES: readonly (readonly [string, number, number])[] = [
    ['دمشق', 36.29, 33.51],
    ['حلب', 37.16, 36.2],
    ['حمص', 36.72, 34.73],
    ['حماة', 36.75, 35.13],
    ['اللاذقية', 35.78, 35.52],
    ['طرطوس', 35.89, 34.89],
    ['إدلب', 36.63, 35.93],
    ['الرقة', 39.01, 35.95],
    ['دير الزور', 40.14, 35.33],
    ['الحسكة', 40.75, 36.5],
    ['القامشلي', 41.23, 37.05],
    ['درعا', 36.1, 32.62],
    ['السويداء', 36.57, 32.71],
    ['اعزاز', 37.05, 36.59],
    ['القنيطرة', 35.88, 33.17],
];

export const ALT_NETWORK_LABELS: readonly (readonly [number, number, string])[] = [
    [37.0, 36.4, 'شبكات تركية'],
    [36.65, 35.75, 'خطوط تركية'],
    [39.6, 35.7, 'آرسيل'],
    [40.4, 35.1, 'آرسيل'],
    [41.1, 36.7, 'Rcell'],
    [36.3, 32.8, 'ستارلينك'],
];

export const MAP_ZONES: readonly MapZone[] = [
    { id: 'all', label: 'كل سوريا', bounds: null },
    { id: 'nw', label: 'الشمال الغربي', bounds: [35.55, 37.75, 35.25, 36.85] },
    { id: 'central', label: 'الوسط والساحل', bounds: [35.6, 37.6, 34.2, 35.7] },
    { id: 'south', label: 'الجنوب', bounds: [35.6, 37.1, 32.35, 33.95] },
    { id: 'east', label: 'الشرق', bounds: [38.0, 42.6, 34.1, 37.45] },
];

export const GOVERNORATE_LABEL_OFFSETS: Record<string, readonly [number, number]> = {
    'SY-DR': [-0.12, -0.1],
    'SY-SU': [0.3, -0.05],
    'SY-QU': [-0.12, 0.2],
    'SY-TA': [0.08, 0],
    'SY-RD': [0.55, 0.05],
    'SY-HM': [0.2, 0],
};

export const SEA_POLYGON: readonly [number, number][] = [
    [34.4, 37.6], [34.4, 36.9], [35.6, 36.75], [36.1, 36.75], [36.15, 36.6],
    [35.8, 36.25], [35.92, 35.92], [35.75, 35.5], [35.9, 35.0], [35.97, 34.65],
    [35.84, 34.44], [35.5, 33.9], [35.2, 33.27], [34.98, 32.8], [34.75, 32.1], [34.4, 32.1],
];

export const SUBSEA_CABLES = [
    {
        id: 'ugarit',
        points: [[35.89, 34.89], [34.75, 34.78]] as readonly [number, number][],
        dashed: false,
        label: 'أوغاريت (1995) ← قبرص',
        labelPos: [35.25, 34.93] as readonly [number, number],
    },
    {
        id: 'ugarit-2',
        points: [[35.89, 34.89], [34.75, 34.60]] as readonly [number, number][],
        dashed: true,
        label: 'أوغاريت 2 (2028) ← قبرص',
        labelPos: [35.22, 34.48] as readonly [number, number],
    },
    {
        id: 'aletar',
        points: [[35.89, 34.89], [35.5, 34.3], [34.75, 33.6]] as readonly [number, number][],
        dashed: true,
        label: 'أليتار ← الإسكندرية',
        labelPos: [35.05, 33.45] as readonly [number, number],
    },
    {
        id: 'medusa',
        points: [[35.89, 34.89], [35.3, 35.3], [34.75, 35.6]] as readonly [number, number][],
        dashed: true,
        label: 'ميدوسا',
        labelPos: [35.2, 35.62] as readonly [number, number],
    },
] as const;
