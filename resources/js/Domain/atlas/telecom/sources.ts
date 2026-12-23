/**
 * Every report the telecom page cites, once. A fact names its sources by key,
 * so a citation cannot point at nothing (`telecom.test.ts` checks each key is
 * used and each fact has one). Each page was opened and read on the date in
 * `CHECKED_ON`; a search result alone is not a source.
 */
export const CHECKED_ON = '2026-12-23';

export interface TelecomSource {
  publisher: string;
  title: string;
  url: string;
  /** Publication date, `YYYY-MM-DD`. */
  date: string;
  /** The page gives a year only: `date` is its first day, and the page shows the year. */
  yearOnly?: boolean;
}

const sana = (id: string, date: string, title: string, section = 'locals'): TelecomSource => ({
  publisher: 'سانا',
  title,
  url: `https://sana.sy/${section}/${id}/`,
  date,
});

export const SOURCES = {
  'sana-zain': sana('2672545', '2026-12-22', '«زين سوريا» تنطلق رسمياً بشراكة مع الصندوق السيادي واستثمارات بنحو 1.5 مليار دولار', 'economy/syrian-economy'),
  'sana-starlink': sana('2665474', '2026-12-15', 'ترخيص لشركة «سبيس إكس» لتقديم خدمة ستارلينك عبر الأقمار الصناعية في سوريا'),
  'arabhardware-starlink': {
    publisher: 'عرب هاردوير',
    title: 'ترخيص ستارلينك في سوريا: الشركات أولًا والأفراد بعد عام',
    url: 'https://arabhardware.net/news/syria-starlink-license',
    date: '2026-12-15',
  },
  'aitnews-2026': {
    publisher: 'البوابة العربية للأخبار التقنية',
    title: 'سوريا في 2026.. كيف تغيّر المشهد التقني؟',
    url: 'https://nabd.com/s/182578391-06e756/',
    date: '2026-12-22',
  },
  'sana-quneitra': sana('2636651', '2026-11-16', 'عودة خدمة الإنترنت الأرضي إلى القنيطرة بعد انقطاع بسبب عمل تخريبي'),
  'devtel-mtn': {
    publisher: 'Developing Telecoms',
    title: 'MTN formalises its exit from Syria; Zain to take over soon',
    url: 'https://developingtelecoms.com/telecom-business/telecom-regulation/21139-mtn-formalises-its-exit-from-syria-zain-to-take-over-soon.html',
    date: '2026-11-16',
  },
  'enab-minister': {
    publisher: 'عنب بلدي',
    title: 'هيكل يقدر الحاجة إلى خمسة مليارات دولار لتأهيل قطاع الاتصالات',
    url: 'https://www.enabbaladi.net/832564/',
    date: '2026-11-08',
  },
  'sana-deir-cut': sana('2621651', '2026-10-30', 'السيول تتسبب بأضرار في اتصالات دير الزور واستنفار فني لإصلاح الكابلات المتضررة'),
  'sana-deir-back': sana('2621942', '2026-10-30', 'عودة خدمة الاتصالات إلى محافظة دير الزور بعد إصلاح الكبل الضوئي في منطقة المنصورة'),
  'aliqtisadiya-idlib': {
    publisher: 'الاقتصادية',
    title: 'اتفاقية FTTH في التمانعة بمحافظة إدلب',
    url: 'https://aliqtisadiya.com/reconstruction-investment/infrastructure/ftth-agreement-tamanaa-idlib/',
    date: '2026-10-12',
  },
  'sana-latakia': sana('2595591', '2026-10-02', 'عودة تدريجية لخدمة الإنترنت في اللاذقية'),
  'sana-ebla': sana('2342519', '2026-09-13', 'Syria, Cyprus sign agreement to establish Ebla submarine cable', 'en/economic'),
  'sana-raqqa-mobile': sana('2562352', '2026-08-25', 'سيريتل تعود إلى الرقة بعد 14 عاماً وتفعّل 27 موقعاً للاتصالات'),
  'noonpost-cables': {
    publisher: 'نون بوست',
    title: 'Syria enters the race to carry the world’s data',
    url: 'https://www.noonpost.com/en/386223/',
    date: '2026-10-17',
  },
  'sana-aletar': sana('2503853', '2026-06-17', 'إصلاح الكبل البحري بين طرطوس والإسكندرية وتشغيله بجهود الكوادر الوطنية'),
  'sana-raqqa-fibre': sana('2491800', '2026-06-03', 'إعادة ربط الرقة بالشبكة الوطنية للاتصالات'),
  'furat-raqqa': {
    publisher: 'صحيفة الفرات',
    title: 'ربط كامل محافظة الرقة بالشبكة السورية للاتصالات عبر المسار الضوئي',
    url: 'https://furat.alwehda.gov.sy/?p=191744',
    date: '2026-06-03',
  },
  'sana-homs': sana('2489298', '2026-05-31', 'الاتصالات تعلن عودة الخدمات إلى طبيعتها بعد إصلاح أضرار الكابلات الضوئية بين دمشق وحمص'),
  'sana-kiswah': sana('2474612', '2026-05-13', 'حفريات تتسبب بقطع كبل ضوئي وانقطاع الخدمة عن درعا والسويداء'),
  'sana-aleppo': sana('2449843', '2026-04-13', 'عودة الإنترنت إلى مدينة حلب بعد إصلاح الكبل الضوئي'),
  'qamishly-mobile': {
    publisher: 'القامشلي',
    title: 'بعد توقف طويل لأكثر من سنة.. عودة خدمات الجوال إلى الحسكة والقامشلي',
    url: 'https://qamishly.com/2026/03/09/%D8%A8%D8%B9%D8%AF-%D8%AA%D9%88%D9%82%D9%81-%D8%B7%D9%88%D9%8A%D9%84-%D9%84%D8%A3%D9%83%D8%AB%D8%B1-%D9%85%D9%86-%D8%B3%D9%86%D8%A9-%D8%B9%D9%88%D8%AF%D8%A9-%D8%AE%D8%AF%D9%85%D8%A7%D8%AA-%D8%A7/',
    date: '2026-03-09',
  },
  'sana-daraa': sana('2416006', '2026-03-02', 'عودة الاتصالات والإنترنت إلى درعا والسويداء بعد إصلاح الكبل الضوئي'),
  'subnet-silklink': {
    publisher: 'Submarine Networks',
    title: 'stc Group Signs Agreement to Implement SilkLink Project in Syria',
    url: 'https://www.submarinenetworks.com/en/systems/asia-europe-africa/silklink/stc-group-signs-agreement-to-implement-silklink-project-in-syria',
    date: '2026-02-25',
  },
  'syriauntold-madory': {
    publisher: 'حكاية ما انحكت',
    title: 'Keeping Syria connected during war',
    url: 'https://syriauntold.com/2025/12/27/keeping-syria-connected-during-war/',
    date: '2025-12-27',
  },
  'subtel-medusa': {
    publisher: 'SubTel Forum',
    title: 'Medusa Subsea Cable to Land in Syria',
    url: 'https://subtelforum.com/medusa-subsea-cable-to-land-in-syria/',
    date: '2025-10-29',
  },
  'moct-coast': {
    publisher: 'وزارة الاتصالات وتقانة المعلومات',
    title: 'إصلاح العطل الفني في الكبل الضوئي على مسار طرطوس اللاذقية',
    url: 'https://complains.moct.gov.sy/news-0274',
    date: '2025-03-17',
  },
  'obg-ict': {
    publisher: 'Oxford Business Group',
    title: 'How the private sector is driving growth in Syria’s ICT sector',
    url: 'https://oxfordbusinessgroup.com/reports/syria/2026-report/ict/wired-for-recovery-sector-positioned-for-growth-driven-by-reconstruction-investment-and-expanding-private-participation-overview/',
    date: '2026-01-01',
    yearOnly: true,
  },
} satisfies Record<string, TelecomSource>;

export type SourceId = keyof typeof SOURCES;

/** The measured and statistical datasets behind the figures, each with its licence, method and limits. */
export const DATASETS = [
  {
    id: 'ookla',
    publisher: 'Ookla',
    title: 'خرائط أداء الشبكات الثابتة والخلوية (Speedtest)',
    url: 'https://github.com/teamookla/ookla-open-data',
    licence: 'CC BY-NC-SA 4.0',
    period: 'تشرين الأول – كانون الأول 2025',
    method:
      'نتائج اختبارات Speedtest مجمّعة في مربعات ضلعها نحو 500 متر. رقم كل وحدة هو الوسيط المرجّح بعدد الاختبارات لمتوسطات مربعاتها، والوحدة التي فيها أقل من 30 اختباراً بلا رقم.',
    caveat:
      'هذا آخر ربع مكتمل: بيانات 2026 المفتوحة تكاد تخلو من سوريا (أقل من 100 مربع خلوي في كل ربع). «الثابت» يشمل كل اتصال عبر Wi-Fi، ومنه ستارلينك والشبكات العابرة للحدود، لذلك ترتفع أرقام الحسكة والرقة. الاختبارات اختيارية، فهي تصف من أجروها لا كل السكان.',
  },
  {
    id: 'isoc',
    publisher: 'Internet Society Pulse',
    title: 'تقرير سوريا: السرعة الوسيطة ومرونة الإنترنت',
    url: 'https://pulse.internetsociety.org/en/reports/SY/',
    licence: null,
    period: '2026',
    method: 'السرعة الوسيطة من Ookla لعام 2026 على مستوى البلد: 28.50 ميغابت/ث للخلوي و4.36 للثابت.',
    caveat: 'وسيط الثابت أدنى من وسيط هذه الخريطة لأنه يُحسب من الاختبارات المنفردة، لا من متوسطات المربعات.',
  },
  {
    id: 'worldbank',
    publisher: 'البنك الدولي (عن الاتحاد الدولي للاتصالات)',
    title: 'اشتراكات الخلوي والإنترنت الثابت والهاتف الأرضي',
    url: 'https://data.worldbank.org/country/syrian-arab-republic',
    licence: 'CC BY 4.0',
    period: '2025',
    method: 'أعداد الاشتراكات كما أبلغت عنها الجهات الوطنية.',
    caveat: 'الاشتراك خط وليس شخصاً: قد يملك الشخص أكثر من شريحة.',
  },
  {
    id: 'datareportal',
    publisher: 'DataReportal (Kepios)',
    title: 'Digital 2027: Syria',
    url: 'https://datareportal.com/reports/digital-2027-syria',
    licence: null,
    period: 'أواخر 2026',
    method: 'تقديرات مستخدمي الإنترنت والاتصالات الخلوية، والأخيرة من GSMA Intelligence.',
    caveat: 'تقديرات، وليست مسحاً ميدانياً.',
  },
  {
    id: 'itu',
    publisher: 'الاتحاد الدولي للاتصالات',
    title: 'خرائط البنية التحتية (ITU BBmaps)',
    url: 'https://bbmaps.itu.int/',
    licence: null,
    period: 'غير مؤرّخة',
    method: 'وصلات الألياف المسجّلة «عاملة» في سوريا، وهي خطوط مستقيمة بين المدن.',
    caveat: 'لا يذكر السجل تاريخ آخر تحديث، فاستُخدم مع تقرير حديث كلما وُجد.',
  },
  {
    id: 'telegeography',
    publisher: 'TeleGeography',
    title: 'خريطة الكابلات البحرية',
    url: 'https://www.submarinecablemap.com/country/syria',
    licence: 'CC BY-SA 4.0',
    period: 'كانون الأول 2026',
    method: 'أطوال الكابلات البحرية وسنوات تشغيلها ومحطات إنزالها. رسم الكابلات هنا تخطيطي ولم يُنسخ منها.',
    caveat: null,
  },
] as const;

export type DatasetId = (typeof DATASETS)[number]['id'];

/** The reports, newest first: the order they are listed in. */
export const REPORT_ORDER = (Object.keys(SOURCES) as SourceId[]).sort((a, b) => reportOf(b).date.localeCompare(reportOf(a).date));

export function reportOf(id: SourceId): TelecomSource {
  return SOURCES[id];
}

/** One numbering for the whole page: the datasets, then the reports. */
const NUMBERS = new Map<SourceId | DatasetId, number>([...DATASETS.map((dataset) => dataset.id), ...REPORT_ORDER].map((id, index) => [id, index + 1]));

export function citationNumber(id: SourceId | DatasetId): number {
  return NUMBERS.get(id) as number;
}

export function citationAnchor(id: SourceId | DatasetId): string {
  return `source-${id}`;
}
