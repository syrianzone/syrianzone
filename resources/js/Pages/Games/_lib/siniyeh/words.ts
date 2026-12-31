import type { Mode } from './game';
import type { Want } from './orders';
import { SHAPES, type Kind } from './tray';

// Everything «صينية الحلو» says. The customers talk as in their own towns, to
// whoever sells, in the plural.

/** The seven sweets, in the order of their pictures. */
export const SWEET_NAMES = ['بقلاوة', 'مبرومة', 'راحة', 'نابلسية', 'حلاوة جبن', 'ملبّس', 'شعيبيات'] as const;

export const MODES: readonly { value: Mode; label: string }[] = [
  { value: 'shop', label: 'المحل' },
  { value: 'classic', label: 'كلاسيك' },
  { value: 'today', label: 'صينية اليوم' },
];

/** Whoever comes in: somebody from each governorate, and four from around the corner. */
export type CustomerId =
  | 'damascus' | 'aleppo' | 'homs' | 'hama' | 'idlib' | 'latakia' | 'deir-ezzor' | 'hasakah' | 'daraa' | 'suwayda'
  | 'raqqa' | 'tartus' | 'quneitra' | 'rural-damascus' | 'grandmother' | 'mother' | 'girl' | 'boy';

export interface Customer {
  id: CustomerId;
  /** For a screen reader: who is it? */
  who: string;
  /** Arabic asks: he took his box, or she took hers. */
  she: boolean;
  asks: readonly string[];
  thanks: readonly string[];
}

/** As many women as men, by turns. */
export const CUSTOMERS: readonly Customer[] = [
  { id: 'grandmother', who: 'ستّ كبيرة', she: true, asks: ['يا تقبروني، شي طري لسناني!', 'السكّر عالي، بس لا تقولوا لحدا!'], thanks: ['الله يرضى عليكم!', 'إذا سأل الحكيم، ما شفتوني!'] },
  { id: 'aleppo', who: 'زبون من حلب', she: false, asks: ['خيو، شقد الكيلو؟', 'خيو، العزيمة كبيرة اليوم!', 'نانتي بدها شي طري!', 'إشبكم؟ ما شفتوني؟', 'بدنا نبيّض وجّنا قدّام الضيوف!'], thanks: ['علوّا هالطعمة!', 'ميت السلامة!', 'إي خيو، هيك الشغل!'] },
  { id: 'suwayda', who: 'زبونة من السويداء', she: true, asks: ['يا نشامى، علبة مرتّبة!', 'جايينا ضيوف عالجبل!', 'ما تتعوّقوش عليي!'], thanks: ['كفّيتوا ووفّيتوا!', 'هيّب شو طيبة!', 'صرت مترمخة!', 'جوّدوا مليح بهالصنعة!'] },
  { id: 'homs', who: 'زبون من حمص', she: false, asks: ['حلاوة الجبن أصلها حمصي!', 'مكرزن! بدي شي شلافيط!', 'ريحتها واصلة لعنّا يا خيّو!', 'كمشة بس، وبمشي!'], thanks: ['كفوووو يا معلمين!', 'أطيب من عمنوّل!', 'هي بتتاكل عالواقف!'] },
  { id: 'mother', who: 'أم العروس', she: true, asks: ['جايين يخطبوا بنتي!', 'بدي شي بيرفع الراس!'], thanks: ['إذا تمّت، إلكم أول علبة!', 'بيّضتوا وجّي!'] },
  { id: 'latakia', who: 'زبون من اللاذقية', she: false, asks: ['عيّنوا، شو هالألوان!', 'فا عندكم شي عالبحر؟', 'كتّولي علبة تليانة!', 'زتّولي علبة، مستعجل!'], thanks: ['أحلى من نسمة البحر!', 'عيّنوا عالعلبة!'] },
  { id: 'idlib', who: 'زبونة من إدلب', she: true, asks: ['أشو طالع من الفرن اليوم؟', 'لاشو العلبة زغيرة؟', 'صنينعة عالعلبة!'], thanks: ['هلق صرت مأنّشة!', 'اكعشوا وحدة معي!', 'هي بدها إبريق شاي!'] },
  { id: 'boy', who: 'ولد راجع من المدرسة', she: false, asks: ['معي علامة تامة بالحساب!', 'أمي قالت علبة، وأنا قلت تنتين!'], thanks: ['رح خلّصها قبل ما أوصل!', 'رح خبّي وحدة لأختي!'] },
  { id: 'hasakah', who: 'زبونة من الحسكة', she: true, asks: ['مرحبا! شلاما! روجباش!', 'شنو عدكم زين اليوم؟', 'العرس غاد، وآني بعدني هين!', 'أريد علبة للعجيان!', 'بحّروا شنو هالحلو!', 'الكليجة علينا، والحلو عليكم!'], thanks: ['شكراً! تودي! سباس!', 'مبخوت اللي ياكل منو!', 'حبابتي رح تفرح بيه!', 'أرجع نوبة ثانية!'] },
  { id: 'daraa', who: 'زبون من درعا', she: false, asks: ['هاظ كلو حلو؟ من وين أبدا؟', 'عنّا تعليلة الليلة!', 'ريحة قطر زيادة، بس!'], thanks: ['جخّة هالعلبة!', 'مزيونة وطيبة!', 'هاي إلها سولافة!'] },
  { id: 'hama', who: 'زبونة من حماة', she: true, asks: ['حلاوة الجبن حموية، صعي؟', 'أتورة بس، وبمشي!', 'في شلكات طازة اليوم؟', 'عالحارك، الضيوف وصلوا!', 'طسّوا هالصينية!'], thanks: ['أكوس حلو بالبلد!', 'صعي إنكم معلمين!'] },
  { id: 'damascus', who: 'زبون من دمشق', she: false, asks: ['بركي بتدوّقوني شأفة؟', 'تكّة، لسّا عم بختار!'], thanks: ['علبة مرستأة!', 'صرنا خوش بوش!', 'الله يسلّم هالإيدين!'] },
  { id: 'raqqa', who: 'زبونة من الرقة', she: true, asks: ['انطوني من كل نوع حبّة!', 'الولف ناطر، لا تتعوّقوا!', 'عدكم سياييل، ولا بس هاد؟'], thanks: ['البخت اليوم إلي!', 'حلوة متل الفرات!'] },
  { id: 'tartus', who: 'زبون من طرطوس', she: false, asks: ['خيتي موصّيتني عالراحة!', 'تخّروا شوي، خلّوني شوف!', 'شدّوق واحد بس!'], thanks: ['كيّس هالحلو!', 'هكّيا الحلو ولا بلا!', 'علوّاه نفتح متلو عنّا!'] },
  { id: 'quneitra', who: 'زبونة من القنيطرة', she: true, asks: ['لدّوا شو في حلو هان!', 'خوذوا وقتكم، بس بساع!'], thanks: ['مابو أطيب من هيك!', 'علبة للجولان، ووحدة إلي!'] },
  { id: 'rural-damascus', who: 'زبون من ريف دمشق', she: false, asks: ['اشتلقتوا عالتفاح اللي معي؟', 'أوام، السرفيس ماشي!', 'استوى الحلو ولا لسّا؟'], thanks: ['اصطهجنا والله!', 'استنغصت لولادي، رح دوّقهم!'] },
  { id: 'girl', who: 'بنت صغيرة', she: true, asks: ['اليوم عيد ميلادي!', 'بدي من كل شي!'], thanks: ['رح طعمي كل رفقاتي!', 'يا سلااام!'] },
  { id: 'deir-ezzor', who: 'زبون من دير الزور', she: false, asks: ['شلونكم؟ عدكم شي حلو؟', 'هسع العيال يستنّون!', 'شكون هاد الأحمر؟', 'دحّقوا شقد طيب!'], thanks: ['عفية عليكم!', 'خوش حلو والله!', 'بحيل طيب!', 'جخا! وحدة كمان!'] },
];

export const customerOf = (who: number): Customer => CUSTOMERS[who % CUSTOMERS.length];

/** What this customer says now: another line on their next visit. */
export const lineOf = (lines: readonly string[], who: number): string => lines[Math.floor(who / CUSTOMERS.length) % lines.length];

/** What somebody waits for, and that they have it, for a screen reader. */
export const asksText = (who: number, want: Want): string => `${customerOf(who).who} ${customerOf(who).she ? 'بدها' : 'بدو'} ${wantText(want)}`;
export const tookText = (who: number): string => `${customerOf(who).who} ${customerOf(who).she ? 'أخدت علبتها' : 'أخد علبتو'}`;

/** An order as a sentence. */
export function wantText(want: Want): string {
  if (want.of === 'sweet') return `خط فيه ${want.count} ${SWEET_NAMES[want.kind]} أو أكتر`;
  if (want.of === 'mixed') return `خط مشكّل من ${want.count} أنواع`;
  return 'خطين بنفس الوقت';
}

/** What is called out over the tray for a combo; from the last one on it is always that. */
const CHEERS = ['يا سلام!', 'تسلم إيدكم!', 'شو هالشطارة!', 'معلمين!', 'ولّعت الصينية!'];
export const cheerFor = (streak: number): string | null => (streak < 2 ? null : CHEERS[Math.min(streak - 2, CHEERS.length - 1)]);

const cells = (count: number): string => (count === 1 ? 'خانة وحدة' : count === 2 ? 'خانتين' : `${count} خانات`);

/** A piece of the shelf by name: what it is, how large, and whether there is room for it. */
export function pieceText(shape: number, kind: Kind, mode: Mode, fits: boolean): string {
  const { cells: all, rows, cols } = SHAPES[shape];
  return `${mode === 'classic' ? '' : `${SWEET_NAMES[kind]}، `}${cells(all.length)}، ${cols} بالعرض و${rows} بالطول${fits ? '' : '، ما إلها مطرح'}`;
}

/** What lies in one cell of the tray. */
export const cellText = (kind: Kind | null, mode: Mode): string => (kind === null ? 'فاضية' : mode === 'classic' ? 'مليانة' : SWEET_NAMES[kind]);

export const boxesText = (count: number): string => (count === 1 ? 'خط واحد' : count === 2 ? 'خطين' : `${count} خطوط`);
