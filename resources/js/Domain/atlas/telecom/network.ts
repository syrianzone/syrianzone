import type { StatusTone } from '@/Components/brand/StatusBadge';
import type { DatasetId, SourceId } from './sources';

/**
 * The cables the page draws: a link is here only when a report or a register
 * names both its ends. Nobody publishes the routes, so the drawing joins the
 * named places and says it is schematic; a province with no line has no
 * published report, which is not the same as no cable.
 */
export type LinkStatus = 'operating' | 'repair' | 'unconfirmed' | 'planned';
export type LinkKind = 'sea' | 'border' | 'inland';

export const STATUS: Record<LinkStatus, { label: string; tone: StatusTone }> = {
  operating: { label: 'عامل', tone: 'done' },
  repair: { label: 'قيد الإصلاح', tone: 'warning' },
  unconfirmed: { label: 'وضعه غير محسوم', tone: 'pending' },
  planned: { label: 'مخطط', tone: 'progress' },
};

export const KIND_LABELS: Record<LinkKind, string> = {
  sea: 'كابلات بحرية',
  border: 'وصلات برية مع الجوار',
  inland: 'مسارات الألياف داخل سوريا',
};

export type LonLat = readonly [number, number];

/** Where the lines meet: the centres of the cities, not of the exchanges. */
export const PLACES = {
  damascus: { name: 'دمشق', at: [36.3, 33.51] },
  homs: { name: 'حمص', at: [36.72, 34.73] },
  aleppo: { name: 'حلب', at: [37.16, 36.2] },
  tartus: { name: 'طرطوس', at: [35.89, 34.89] },
  latakia: { name: 'اللاذقية', at: [35.79, 35.52] },
  tabqa: { name: 'الطبقة', at: [38.55, 35.84] },
  raqqa: { name: 'الرقة', at: [39.01, 35.95] },
  'deir-ez-zor': { name: 'دير الزور', at: [40.14, 35.33] },
  daraa: { name: 'درعا', at: [36.1, 32.62] },
  quneitra: { name: 'القنيطرة', at: [35.87, 33.18] },
} as const satisfies Record<string, { name: string; at: LonLat }>;

export type PlaceId = keyof typeof PLACES;

export interface NetworkLink {
  id: string;
  kind: LinkKind;
  name: string;
  status: LinkStatus;
  /** The governorates it touches, as drawing ids. */
  governorates: readonly string[];
  /** Inland: the places it joins. Sea and border: a drawn path, in drawing units. */
  places?: readonly PlaceId[];
  path?: string;
  /** Sea and border: where the name sits, in drawing units; `onLine` lifts it clear of the line there. */
  label?: { x: number; y: number; text: string; onLine?: boolean };
  /** What is known, in a sentence or two. */
  facts: string;
  /** The date of the newest report behind the status. */
  asOf: string | null;
  sources: readonly SourceId[];
  datasets?: readonly DatasetId[];
}

export const LINKS: readonly NetworkLink[] = [
  {
    id: 'ugarit',
    kind: 'sea',
    name: 'أوغاريت: طرطوس – قبرص',
    status: 'operating',
    governorates: ['tartus'],
    path: 'M255.7 417C200 426 110 432 0 428',
    label: { x: 96, y: 429, text: 'أوغاريت · قبرص', onLine: true },
    facts: 'طوله 239 كم، ويعمل منذ 1995. سعته بعد توسعة 2025 نحو 2 تيرابت في الثانية، وحُوّلت الحركة إلى مسار قبرص حين قُطع كابل الإسكندرية.',
    asOf: '2026-10-17',
    sources: ['sana-ebla', 'noonpost-cables'],
    datasets: ['telegeography'],
  },
  {
    id: 'aletar',
    kind: 'sea',
    name: 'أليتار: طرطوس – الإسكندرية',
    status: 'unconfirmed',
    governorates: ['tartus'],
    path: 'M255.7 417C214 474 130 556 0 640',
    label: { x: 146, y: 590, text: 'أليتار · الإسكندرية' },
    facts:
      'طوله 787 كم، ويعمل منذ 1997. قُطع عمداً قرب شاطئ طرطوس في 15 حزيران 2026، وأُعلن إصلاحه في اليوم التالي. لكن وزير الاتصالات تحدث في تشرين الثاني عن كابل بحري واحد عامل، ولم يسمّه.',
    asOf: '2026-11-08',
    sources: ['sana-aletar', 'enab-minister'],
    datasets: ['telegeography'],
  },
  {
    id: 'berytar',
    kind: 'sea',
    name: 'بيريتار: طرطوس – لبنان',
    status: 'unconfirmed',
    governorates: ['tartus'],
    path: 'M255.7 417C232 440 224 478 219.8 526',
    label: { x: 205, y: 540, text: 'بيريتار · لبنان' },
    facts: 'طوله 134 كم، ومدّ عام 1997 إلى طرابلس وبيروت وصيدا. لم نجد تقريراً حديثاً يؤكد أنه يعمل.',
    asOf: null,
    sources: [],
    datasets: ['telegeography'],
  },
  {
    id: 'ebla',
    kind: 'sea',
    name: 'إيبلا: طرطوس – قبرص',
    status: 'planned',
    governorates: ['tartus'],
    path: 'M255.7 417C204 396 110 372 0 366',
    label: { x: 96, y: 373, text: 'إيبلا · قبرص', onLine: true },
    facts: 'طوله نحو 240 كم، بسعة أولية 31 تيرابت في الثانية قابلة للتوسعة إلى 370. وُقّع اتفاق إنشائه في تموز 2026، وبدأ تصنيعه في تشرين الأول، والتشغيل مستهدف في 2028.',
    asOf: '2026-12-22',
    sources: ['sana-ebla', 'aitnews-2026'],
  },
  {
    id: 'medusa',
    kind: 'sea',
    name: 'ميدوسا: محطة إنزال في طرطوس',
    status: 'planned',
    governorates: ['tartus'],
    path: 'M255.7 417C200 456 110 488 0 498',
    label: { x: 78, y: 513, text: 'ميدوسا · المتوسط' },
    facts: 'كابل متوسطي طوله 8760 كم. وُقّع اتفاق إنزاله في طرطوس في تشرين الأول 2025، ويستهدف الوزير إنجازه مع إيبلا بحلول 2028.',
    asOf: '2026-11-08',
    sources: ['enab-minister', 'subtel-medusa'],
    datasets: ['telegeography'],
  },
  {
    id: 'turkey',
    kind: 'border',
    name: 'حلب – تركيا',
    status: 'operating',
    governorates: ['aleppo'],
    path: 'M369.5 273.2C366 252 364 238 359.6 214',
    label: { x: 352, y: 200, text: 'إلى تركيا' },
    facts: 'أكد وزير الاتصالات تفعيل الربط بالألياف مع تركيا. وحمل هذا المسار جزءاً من الحركة حين قُطع كابل الإسكندرية في حزيران 2026.',
    asOf: '2026-11-08',
    sources: ['enab-minister', 'noonpost-cables'],
  },
  {
    id: 'jordan',
    kind: 'border',
    name: 'درعا – الأردن',
    status: 'planned',
    governorates: ['daraa'],
    path: 'M273.9 666.9C278 680 284 692 288 708',
    label: { x: 292, y: 722, text: 'إلى الأردن' },
    facts: 'وصلة برية قال وزير الاتصالات في تشرين الثاني 2026 إن تفعيلها قريب. لم نجد إعلاناً ببدء تشغيلها.',
    asOf: '2026-11-08',
    sources: ['enab-minister'],
  },
  {
    id: 'damascus-homs',
    kind: 'inland',
    name: 'دمشق – حمص',
    status: 'operating',
    governorates: ['damascus', 'rural-damascus', 'homs'],
    places: ['damascus', 'homs'],
    facts: 'المحور الرئيسي بين العاصمة والوسط والشمال والساحل. قُطع بعمل تخريبي في 30 أيار 2026 نحو 16 ساعة، فتأثرت حمص وحلب وحماة وطرطوس.',
    asOf: '2026-05-31',
    sources: ['sana-homs'],
    datasets: ['itu'],
  },
  {
    id: 'homs-aleppo',
    kind: 'inland',
    name: 'حمص – حلب',
    status: 'operating',
    governorates: ['homs', 'hama', 'aleppo'],
    places: ['homs', 'aleppo'],
    facts: 'مسجّل عاملاً لدى الاتحاد الدولي للاتصالات. وانقطع الإنترنت عن مدينة حلب ساعات في 13 نيسان 2026 بقطع في كبل رئيسي لم يُذكر مساره.',
    asOf: '2026-04-13',
    sources: ['sana-aleppo'],
    datasets: ['itu'],
  },
  {
    id: 'homs-tartus',
    kind: 'inland',
    name: 'حمص – طرطوس',
    status: 'operating',
    governorates: ['homs', 'tartus'],
    places: ['homs', 'tartus'],
    facts: 'يصل محطة الكابلات البحرية بالداخل. تأثرت طرطوس بقطع دمشق – حمص في أيار 2026.',
    asOf: '2026-05-31',
    sources: ['syriauntold-madory', 'sana-homs'],
  },
  {
    id: 'tartus-latakia',
    kind: 'inland',
    name: 'طرطوس – اللاذقية',
    status: 'operating',
    governorates: ['tartus', 'latakia'],
    places: ['tartus', 'latakia'],
    facts: 'خُرّبت ثلاثة كوابل تغذي اللاذقية في 2 تشرين الأول 2026، فانقطع الإنترنت عن معظم المحافظة، وبدأت الخدمة تعود في اليوم نفسه.',
    asOf: '2026-10-02',
    sources: ['moct-coast', 'sana-latakia'],
  },
  {
    id: 'aleppo-deir',
    kind: 'inland',
    name: 'حلب – الرقة – دير الزور',
    status: 'operating',
    governorates: ['aleppo', 'raqqa', 'deir-ez-zor'],
    places: ['aleppo', 'tabqa', 'raqqa', 'deir-ez-zor'],
    facts: 'أعاد وصل الرقة بالشبكة الوطنية في حزيران 2026 بعد سنوات. قطعته السيول قرب المنصورة في 29 تشرين الأول، وأُصلح في اليوم التالي.',
    asOf: '2026-10-30',
    sources: ['furat-raqqa', 'sana-deir-back'],
  },
  {
    id: 'homs-deir',
    kind: 'inland',
    name: 'حمص – دير الزور',
    status: 'repair',
    governorates: ['homs', 'deir-ez-zor'],
    places: ['homs', 'deir-ez-zor'],
    facts: 'قطعته السيول في هريبشة في 29 تشرين الأول 2026. كان الإصلاح مستمراً في آخر تقرير وجدناه.',
    asOf: '2026-10-30',
    sources: ['sana-deir-cut', 'sana-deir-back'],
  },
  {
    id: 'damascus-daraa',
    kind: 'inland',
    name: 'دمشق – درعا',
    status: 'operating',
    governorates: ['damascus', 'rural-damascus', 'daraa', 'sweida'],
    places: ['damascus', 'daraa'],
    facts: 'يغذي درعا والسويداء معاً. قُطع في 1 آذار 2026، ثم قطعته حفريات قرب الكسوة في 13 أيار.',
    asOf: '2026-05-13',
    sources: ['sana-daraa', 'sana-kiswah'],
    datasets: ['itu'],
  },
  {
    id: 'damascus-quneitra',
    kind: 'inland',
    name: 'دمشق – القنيطرة',
    status: 'operating',
    governorates: ['rural-damascus', 'quneitra'],
    places: ['damascus', 'quneitra'],
    facts: 'خُرّب مرات عدة في 2026. آخرها في 15 تشرين الثاني قرب القليعة، وعادت الخدمة بعد يوم كامل.',
    asOf: '2026-11-16',
    sources: ['sana-quneitra'],
  },
];

export const KINDS: readonly LinkKind[] = ['sea', 'border', 'inland'];

/** The links that touch a governorate, in the page's order. */
export function linksOf(governorateId: string): NetworkLink[] {
  return LINKS.filter((link) => link.governorates.includes(governorateId));
}
