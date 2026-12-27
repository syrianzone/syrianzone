// What is said over the board: by whoever sits across, and by the two who watch and always know better.
import { oneOf, type Chance } from '../microbus/chance';
import { REST_MS, knownFor, type Heard, type Moment as Known } from '../voices';
import type { Side } from './board';

/** Across the board, or one of the two watchers. */
export type Speaker = 'rival' | Side;

/** The two who watch, in the order they sit. */
export const WATCHER_NAMES = ['أبو صطيف', 'أبو حمدو'] as const;

/** Everything whoever sits across has a word for. */
const RIVAL = {
  hello: ['يلا، الشاي عالخسران!', 'صفّيت الحجار، تفضّلوا', 'جبت زهري معي من البيت', 'بس دور واحد… متل كل يوم', 'المعلّم قال: اللي بيخسر بيدفع'],
  greatThrow: ['يا عيني عالزهر!', 'الزهر بيعرف صاحبو', 'هيك الزهر ولا بلا', 'الزهر مربّى عندي', 'قرقعتو صح، هاد كل السر', 'لبّى الزهر!'],
  poorThrow: ['هاد زهر ولا بزر؟', 'زهري نايم اليوم', 'مين نفخ عالزهر؟', 'غيّرلي هالزهر يا معلّم!', 'الزهر زعلان مني', 'يك؟ عنجد يك؟'],
  holds: ['محبوس، والمفتاح بجيبتي!', 'صار كرسي إلي', 'قعدت عليه، ومرتاح', 'خلّيه يدفّيلي المطرح', 'حطّيت فوقو بلاطة', 'غطّيتو حتى ما يبرد'],
  hits: ['مع السلامة!', 'يلا من أول وجديد', 'لفّة سياحية عالبلد', 'هاد طريقو طويل', 'سلّملي عالبداية', 'طار الحجر!'],
  held: ['مين قعد عليّ؟', 'ضيّعتوا المفتاح؟', 'ماشي، برتاح شوي', 'قوموا عنو، بيختنق!', 'طيب، افتحوا الشبّاك عالقليلة'],
  hit: ['ليش؟ شو عملت؟', 'كنت عم صفّ بس!', 'وقفة دقيقة، وراح الحجر', 'بعرف الطريق، ولا يهمّكن', 'هي عرفت مين علّمكن ياها'],
  freed: ['نفّسنا!', 'هوا نضيف!', 'وأخيراً فتح الباب', 'ضهري وجعني من تحت'],
  stuck: ['مسكّرة من كل الجهات', 'وقفة متل وقفة الكازية', 'بستنى دوري، تعوّدت', 'ولا مطرح دبّوس!'],
  readerStuck: ['ولا خرم إبرة!', 'سكّرت المحل اليوم', 'اشربوا الشاي لبين ما يفتح', 'الدور عندي كمان مرة، مرسي'],
  leaving: ['يلا عالبيت!', 'عم لمّ الغراض', 'اللي بيخلّص بيروح ينام', 'حجر حجر، على مهلنا'],
  ahead: ['شامم ريحة شاي', 'اطلبوا الشاي من هلق', 'السكّر زيادة لو سمحتوا', 'حاسس الشاي عليكن'],
  behind: ['لسا الدور طويل', 'هدّوا شوي علينا', 'خلّوني إلحق', 'الزهر دوّار، بتشوفوا'],
  waiting: ['الشاي برد…', 'عم نفكّر ولا عم ننام؟', 'خدوا راحتكن، بكرا عطلة', 'غفيت وفقت، لسا دوركن؟', 'بجيب مخدّة؟'],
  takenBack: ['هي شفتها!', 'الحجر سخن؟', 'رجّعوا رجّعوا، قلبي طيّب', 'ومين ما بيغلط؟'],
  wonGame: ['كاسة عليكن!', 'سجّل يا معلّم!', 'واحد شاي على حسابكن'],
  wonTwo: ['مارس! كاستين دغري', 'مارس، وما لحقنا نقعد'],
  lostGame: ['الزهر ما وقف معي', 'سجّلوها عالحيط، بدفع بعدين', 'هي كانت بروفا'],
  lostTwo: ['مارس؟ لا تخبّروا حدا!', 'مارس! وين نخبّي وجهنا؟'],
  wonMatch: ['الشاي عليكن، والكعك كمان', 'بكرا نفس الموعد؟', 'اطلبوا الحساب، أنا مستعجل'],
  lostMatch: ['خلص، بدفع… الله يعوّض', 'المعلّم بيعرفني، عالحساب', 'بكرا بجيب زهر تاني'],
} as const satisfies Record<string, readonly string[]>;

type RivalMoment = keyof typeof RIVAL;

/** Where they have words of their own in the other games too. */
const KNOWN: Partial<Record<RivalMoment, Known>> = {
  hello: 'rival',
  greatThrow: 'bigThrow',
  hits: 'ate',
  hit: 'eaten',
  readerStuck: 'blocked',
  waiting: 'waiting',
  wonMatch: 'wonMatch',
  lostMatch: 'lostMatch',
};

/** أبو صطيف has done it all before; أبو حمدو has seen أبو صطيف do it. */
const WATCHERS = {
  advice: [
    ['هي لعبة معلّمين، وعلى ضمانتي', 'من هون، وعلى عيني', 'اسمعوا مني، عمري بالقهوة', 'هيك كنت العبها أيام العزّ', 'حطّوا الحجر هون وادعولي', 'هي مجرّبة من أيام جدّي'],
    ['لا تردّوا عليه، من هون', 'العبوها هيك وشوفوا', 'واضحة متل الشمس', 'أنا ما بحكي كتير: هون', 'جرّبوا كلامي مرة وحدة', 'هون، والحساب عليه'],
  ],
  agree: [
    ['هون منتفق أنا وياه!', 'هي ما بدها سؤال'],
    ['وحدة، ما في غيرها', 'أول مرة بيحكي صح'],
  ],
  praise: [
    ['إي هيك! متل ما علّمتكن', 'يسلمو هالإيدين', 'هي لعبة بتنكتب', 'معلّمين والله!', 'ذكّرتوني بشبابي'],
    ['مرتّبة', 'ولا غلطة', 'هيك الشغل', 'حلوة، ما توقّعتها', 'على راسي هالحركة'],
  ],
  scold: [
    ['لك لأ! ليش هيك؟', 'لو شافها جدّي بيقلب الطاولة', 'كان في أحسن بكتير', 'يا خسارة هالزهر', 'عم توجّعولي قلبي'],
    ['أنا ما شفت شي', 'في أحسن، بس يلا', 'كلنا منتعلّم', 'هي بتغلّي الشاي', 'طيب… خير إن شاء الله'],
  ],
  heeded: [
    ['شايفين؟ سمعوا مني!', 'هلق اطمّنت عالدور', 'قلتلكن أنا'],
    ['قرار حكيم', 'هيك منتفاهم', 'ما رح تندموا'],
  ],
  slighted: [
    ['ردّيتوا عليه؟ الله يعينكن', 'أبو حمدو؟ هاد بيلعب بالبركة', 'طيب، على راحتكن'],
    ['عليه؟ هاد بيعدّ عالأصابيع', 'هلق بتترحّموا على رأيي', 'أنا قلت كلمتي'],
  ],
  gossip: [
    ['أبو حمدو آخر مرة ربح كانت قبل الكهربا', 'أنا علّمت نص الحارة طاولة', 'كاسة شاي يا معلّم، وعلى حساب أبو حمدو', 'هالطاولة صدف، من عمر جدّي', 'كنت غمّض عيوني وألعب', 'الكرسي هاد إلي من تلاتين سنة'],
    ['أبو صطيف علّم نص الحارة، والنص التاني ربح', 'أربعين سنة طاولة، ولسا بيعدّ عالأصابيع', 'لا تسمعوا، بس ابتسموا', 'هاد بيغمّض من النعس، مو من الشطارة', 'أنا هون بس كرمال الشاي', 'نفس القصة كل يوم، وبضحك كل يوم'],
  ],
  greatThrow: [
    ['شو هالإيد!', 'زهر بياكل وبيشرب', 'يا سلام عالزهر!'],
    ['معكن الزهر اليوم', 'هاد زهر معلّمين', 'لا تغيّروا القعدة!'],
  ],
  poorThrow: [
    ['نفخوا عالزهر بعدين ارموا', 'معلش، الزهر غدّار', 'قرقعوه أكتر!'],
    ['بتصير بأحسن العائلات', 'الزهر بدّو قهوة', 'صغير، بس بيمشّي الحال'],
  ],
  readerCaught: [
    ['يا حيف عالحجر!', 'كنت حاسس', 'راح الغالي'],
    ['وحيد كان، يا حرام', 'هيك الدنيا', 'ولا يهمّكن، بيرجع'],
  ],
  rivalCaught: [
    ['مسكتوه!', 'هيك بدّنا!', 'لا ترحموه!'],
    ['وقع بالفخ', 'اقعدوا عليه منيح', 'حقّكن'],
  ],
  mother: [
    ['ديروا بالكن عالحجر الأخير ورا!', 'طلّعوا اللي ضل ورا، بسرعة!'],
    ['الحجر الأخير لحالو، انتبهوا', 'إذا مسكوا هداك، خلص الدور'],
  ],
  revealed: [
    ['قلتلكن من الأول: اسمعوا مني!', 'أربعين سنة خبرة، مو لعب'],
    ['ما بحب أحكي عن حالي… بس أنا', 'هلق عرفتوا مين بيفهم؟'],
  ],
  exposed: [
    ['أنا؟ كنت عم امزح!', 'كان بدّي شوف مين منتبه'],
    ['قلت من الأول: أنا هون كرمال الشاي', 'المهم المشاركة'],
  ],
} as const satisfies Record<string, readonly [readonly string[], readonly string[]]>;

export type WatcherMoment = keyof typeof WATCHERS;
export type Words = { who: 'rival'; moment: RivalMoment } | { who: Side; moment: WatcherMoment };

/** Everything that may be said then; `rival` is the portrait of whoever sits across. */
export function linesFor(words: Words, rival: number): { own: readonly string[]; anyone: readonly string[] } {
  if (words.who !== 'rival') return { own: [], anyone: WATCHERS[words.moment][words.who] };
  const known = KNOWN[words.moment];
  return { own: known ? knownFor(rival, known) : [], anyone: RIVAL[words.moment] };
}

/** One of them that has not been heard lately, or null: better quiet than twice. */
export function lineFor(words: Words, rival: number, heard: Heard, now: number, random: Chance = Math.random): string | null {
  const { own, anyone } = linesFor(words, rival);
  const all = [...own, ...anyone];
  const fresh = all.filter((line) => heard[line] === undefined);
  if (fresh.length > 0) return oneOf(fresh, random);
  const oldest = all.reduce((old, line) => (heard[line] < heard[old] ? line : old));
  return now - heard[oldest] < REST_MS ? null : oldest;
}
