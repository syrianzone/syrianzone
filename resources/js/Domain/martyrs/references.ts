/**
 * The figures and archives of /martyrs. No number here is final: each states
 * who counted, whom, and until when. How they were chosen: docs/modules/martyrs.md.
 */
export interface MartyrFigure {
    value: string;
    label: string;
    detail: string;
    source: string;
    url: string;
}

const DEATHS: MartyrFigure[] = [
    {
        value: '470,000',
        label: 'مجموع الوفيات بسبب الحرب',
        detail: 'تقدير حتى نهاية 2015 فقط، والعدد اليوم أكبر',
        source: 'المركز السوري لبحوث السياسات',
        url: 'https://scpr-syria.org/wp-content/uploads/2024/08/SCPR-report-Confronting-fragmentation-2015-EN.pdf#page=61',
    },
    {
        value: '306,887',
        label: 'مدني، في تقدير الأمم المتحدة',
        detail: 'من آذار 2011 إلى آذار 2021، منهم 143,350 موثقون بالاسم',
        source: 'مفوضية الأمم المتحدة لحقوق الإنسان',
        url: 'https://www.ohchr.org/en/press-releases/2022/06/un-human-rights-office-estimates-more-306000-civilians-were-killed-over-10',
    },
    {
        value: '234,145',
        label: 'مدني موثق، قتلت قوات النظام 202,012 منهم',
        detail: 'من آذار 2011 إلى آذار 2025',
        source: 'الشبكة السورية لحقوق الإنسان',
        url: 'https://snhr.org/blog/2025/03/18/on-the-14th-anniversary-of-the-start-of-the-syrian-uprising-in-march-2011-the-syrian-peoples-struggle-to-achieve-their-aspirations-marches-on/',
    },
    {
        value: '+235,000',
        label: 'اسم فردي في قاعدة بيانات واحدة',
        detail: 'سجل يمكن البحث فيه بالاسم والمكان والتاريخ',
        source: 'مركز توثيق الانتهاكات في سوريا',
        url: 'https://vdc-sy.net/',
    },
];

const MISSING: MartyrFigure[] = [
    {
        value: '130 – 300 ألف',
        label: 'مفقود، في تقدير الهيئة الوطنية للمفقودين',
        detail: 'تموز 2026، ولم يكتمل تسجيل الحالات داخل سوريا',
        source: 'أخبار الأمم المتحدة',
        url: 'https://news.un.org/ar/interview/2026/07/1145094',
    },
    {
        value: '177,021',
        label: 'لا يزالون مختفين قسراً، منهم 4,536 طفلاً و8,984 امرأة',
        detail: 'حتى آب 2026',
        source: 'الشبكة السورية لحقوق الإنسان',
        url: 'https://snhr.org/blog/2026/08/30/fifteen-years-of-enforced-disappearance-in-syria-the-right-of-families-to-the-truth-is-a-continuing-obligation/',
    },
    {
        value: '45,365',
        label: 'قضوا تحت التعذيب، 45,038 منهم لدى النظام',
        detail: 'حتى أيلول 2026',
        source: 'الشبكة السورية لحقوق الإنسان',
        url: 'https://snhr.org/blog/2026/09/02/the-syrian-network-for-human-rights-welcomes-the-adoption-of-19-december-as-an-international-day-for-women-searchers-of-missing-persons/',
    },
];

const WITNESSES: MartyrFigure[] = [
    {
        value: '717',
        label: 'صحفياً وعاملاً في الإعلام، قضى 53 منهم تحت التعذيب',
        detail: 'من آذار 2011 إلى أيار 2024',
        source: 'الشبكة السورية لحقوق الإنسان',
        url: 'https://snhr.org/blog/2024/05/03/on-world-press-freedom-day-717-journalists-and-media-workers-have-been-documented-as-killed-by-the-parties-to-the-conflict-and-controlling-forces-in-syria-since-march-2011-including-53-who-died-due/',
    },
    {
        value: '+310',
        label: 'متطوع في الخوذ البيضاء قضوا وهم يسعفون غيرهم',
        detail: 'من تأسيس الدفاع المدني السوري',
        source: 'ذاكرة 8-12',
        url: 'https://sy8-12.com/memorial',
    },
];

export const FIGURE_GROUPS = [
    { key: 'deaths', title: 'الشهداء والضحايا', figures: DEATHS },
    { key: 'missing', title: 'المفقودون والمعتقلون', figures: MISSING },
    { key: 'witnesses', title: 'من وثّقوا ومن أسعفوا', figures: WITNESSES },
] as const;

/** Where the hundreds of thousands of other names are kept. */
export const ARCHIVES = [
    { name: 'مركز توثيق الانتهاكات (VDC)', detail: 'قاعدة أسماء الشهداء والمعتقلين والمفقودين', url: 'https://vdc-sy.net/' },
    { name: 'الشبكة السورية لحقوق الإنسان (SNHR)', detail: 'إحصاءات وتقارير دورية منذ 2011', url: 'https://snhr.org/' },
    { name: 'الذاكرة السورية', detail: 'أرشيف الوثائق والشهادات والشخصيات', url: 'https://syrianmemory.org/' },
    { name: 'رابطة معتقلي ومفقودي سجن صيدنايا', detail: 'شهادات الناجين وملفات المفقودين', url: 'https://www.admsp.org/' },
    { name: 'المؤسسة المستقلة المعنية بالمفقودين', detail: 'مؤسسة أممية تسجل المفقودين وتبحث عن مصيرهم', url: 'https://iimp.un.org/' },
    { name: 'مفوضية الأمم المتحدة لحقوق الإنسان', detail: 'تقارير سوريا وتقدير أعداد الضحايا', url: 'https://www.ohchr.org/en/countries/syrian-arab-republic' },
    { name: 'لجنة حماية الصحفيين (CPJ)', detail: 'سجل الصحفيين الذين قُتلوا في سوريا', url: 'https://cpj.org/mideast/syria/' },
    { name: 'الأرشيف السوري', detail: 'حفظ مقاطع الانتهاكات والتحقق منها', url: 'https://syrianarchive.org/' },
] as const;

/** The website whose memorial this register started from. */
export const MEMORIAL_SOURCE = { name: 'ذاكرة 8-12', url: 'https://sy8-12.com/memorial' } as const;

/** The defence minister's figure for «ردع العدوان», as the state newspaper reported it. */
export const DETERRENCE_SOURCE = {
    name: 'صحيفة الثورة',
    url: 'https://thawra.sy/local/%d8%b4%d9%87%d8%af%d8%a7%d8%a1-%d8%a7%d9%84%d9%83%d9%84%d9%85%d8%a9-%d8%a7%d9%84%d8%ad%d9%82%d9%8a%d9%82%d8%a9-%d8%a3%d9%82%d9%88%d9%89-%d9%85%d9%86-%d8%a7%d9%84%d8%b1%d8%b5%d8%a7%d8%b5-%d8%a5/',
} as const;
