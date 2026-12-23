import type { StatusTone } from '@/Components/brand/StatusBadge';
import type { DatasetId, SourceId } from './sources';

/** What the page says beyond the speed tests: national figures, who runs the networks, and what changed in 2026. */
export interface Stat {
  value: string;
  unit: string;
  label: string;
  note: string;
  sources?: readonly SourceId[];
  datasets?: readonly DatasetId[];
}

export const STATS: readonly Stat[] = [
  { value: '28.5', unit: 'ميغابت/ث', label: 'سرعة تنزيل الخلوي', note: 'وسيط 2026', datasets: ['isoc'] },
  { value: '4.36', unit: 'ميغابت/ث', label: 'سرعة تنزيل الثابت', note: 'وسيط 2026', datasets: ['isoc'] },
  { value: '9.54', unit: 'مليون', label: 'مستخدمو الإنترنت', note: '35.8% من السكان، أواخر 2026', datasets: ['datareportal'] },
  { value: '17.9', unit: 'مليون', label: 'اشتراكات الخلوي', note: '69.8 لكل 100 شخص، 2025', datasets: ['worldbank'] },
  { value: '1.86', unit: 'مليون', label: 'اشتراكات الإنترنت الثابت', note: '2025', datasets: ['worldbank'] },
  { value: '25%', unit: '', label: 'أبراج موصولة بالألياف', note: 'ونحو 100 برج جيل خامس، تشرين الثاني 2026', sources: ['enab-minister'] },
];

export interface Operator {
  id: string;
  name: string;
  role: string;
  status: { label: string; tone: StatusTone };
  facts: string;
  sources: readonly SourceId[];
}

export const OPERATORS: readonly Operator[] = [
  {
    id: 'syriatel',
    name: 'سيريتل',
    role: 'شبكة خلوية',
    status: { label: 'عاملة', tone: 'done' },
    facts: 'نحو 4500 موقع في 2025، والهدف 9000 بحلول 2030. عادت إلى الرقة في آب 2026 بتفعيل 27 موقعاً.',
    sources: ['obg-ict', 'sana-raqqa-mobile'],
  },
  {
    id: 'zain',
    name: 'زين سوريا',
    role: 'شبكة خلوية، المشغّل الجديد',
    status: { label: 'تنطلق مطلع 2027', tone: 'progress' },
    facts: 'تأسست وتسلّمت رخصتها في 22 كانون الأول 2026: 75% لمجموعة زين و25% للصندوق السيادي. فازت بالمزايدة بقيمة 747 مليون دولار، وترث نحو 6.3 مليون مشترك من MTN.',
    sources: ['sana-zain', 'noonpost-cables'],
  },
  {
    id: 'mtn',
    name: 'MTN سوريا',
    role: 'شبكة خلوية',
    status: { label: 'في مرحلة انتقالية', tone: 'warning' },
    facts: 'وقّعت المجموعة تسوية خروجها في 14 تشرين الثاني 2026. تتسلم زين شبكتها خلال مرحلة انتقالية من ستة أشهر، والخدمة مستمرة للمشتركين.',
    sources: ['devtel-mtn', 'noonpost-cables'],
  },
  {
    id: 'syrian-telecom',
    name: 'الشركة السورية للاتصالات',
    role: 'الشبكة الثابتة والألياف والكابلات',
    status: { label: 'عاملة', tone: 'done' },
    facts: 'شركة حكومية تملك الشبكة الأرضية وتبيع السعات بالجملة لمزوّدي الإنترنت، وتوسّع الألياف إلى المنازل ضمن مشروع «برق نت».',
    sources: ['obg-ict', 'aitnews-2026'],
  },
  {
    id: 'starlink',
    name: 'ستارلينك',
    role: 'إنترنت فضائي',
    status: { label: 'مرخّصة، لم تبدأ تجارياً', tone: 'progress' },
    facts: 'رخصة أربع سنوات قابلة للتجديد منذ 15 كانون الأول 2026. تبدأ بالشركات والمؤسسات بعد نحو ثلاثة أشهر، ويُدرس الاشتراك المنزلي بعد سنة.',
    sources: ['sana-starlink', 'arabhardware-starlink'],
  },
  {
    id: 'silklink',
    name: 'سيلك لينك',
    role: 'شبكة ألياف وطنية، stc والصندوق السيادي',
    status: { label: 'قيد التحضير', tone: 'progress' },
    facts: 'أكثر من 4500 كم مخططة بنحو 800 مليون دولار، وُقّع اتفاقها في شباط 2026. لم يُنشر مسارها ولا ما مُدّ منها، لذلك لا تظهر على الخريطة.',
    sources: ['subnet-silklink', 'aitnews-2026'],
  },
];

export interface Milestone {
  date: string;
  text: string;
  sources: readonly SourceId[];
}

export const MILESTONES: readonly Milestone[] = [
  { date: '2026-12-22', text: 'تأسيس زين سوريا وتسلّمها رخصة المشغّل الخلوي.', sources: ['sana-zain'] },
  { date: '2026-12-15', text: 'ترخيص ستارلينك لأربع سنوات.', sources: ['sana-starlink'] },
  { date: '2026-11-14', text: 'توقيع تسوية خروج MTN من سوريا.', sources: ['devtel-mtn'] },
  { date: '2026-10-30', text: 'عودة الاتصالات إلى دير الزور بعد أن قطعت السيول مساري الألياف إليها.', sources: ['sana-deir-back', 'sana-deir-cut'] },
  { date: '2026-09-13', text: 'إعلان اتفاق كابل إيبلا البحري إلى قبرص.', sources: ['sana-ebla'] },
  { date: '2026-08-25', text: 'عودة سيريتل إلى الرقة بعد 14 عاماً.', sources: ['sana-raqqa-mobile'] },
  { date: '2026-06-15', text: 'قطع الكابل البحري إلى الإسكندرية بعمل تخريبي، وإصلاحه في اليوم التالي.', sources: ['sana-aletar'] },
  { date: '2026-06-03', text: 'إعادة ربط الرقة بالشبكة الوطنية عبر الألياف.', sources: ['sana-raqqa-fibre', 'furat-raqqa'] },
  { date: '2026-03-09', text: 'عودة الخدمة الخلوية إلى الحسكة والقامشلي بعد أكثر من سنة.', sources: ['qamishly-mobile'] },
  { date: '2026-02-07', text: 'توقيع اتفاق سيلك لينك مع stc.', sources: ['noonpost-cables', 'subnet-silklink'] },
];

/** What the drawing leaves out, so a gap is not read as a finding. */
export const NOT_DRAWN: { text: string; sources: readonly SourceId[] } = {
  text: 'لم نجد مساراً منشوراً للألياف إلى الحسكة، ولا مسار الشبكة الوطنية إلى مدينة إدلب، فلم نرسمهما. ولا تنشر أي جهة خريطة تغطية للأبراج.',
  sources: ['aliqtisadiya-idlib'],
};
