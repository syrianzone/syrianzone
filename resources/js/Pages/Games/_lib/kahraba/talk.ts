// What the family says: words every Syrian house has heard. What somebody must understand to play is shown as well.
import type { ThingId } from './things';

/** Everybody in the house, the neighbour at the door, and the aunt in the lift. */
export const PEOPLE = ['grandma', 'sister', 'mother', 'father', 'neighbour', 'brother', 'aunt'] as const;
export type PersonId = (typeof PEOPLE)[number];

export type Line = readonly [who: PersonId, text: string];

const LINES = {
  /** The power is back. */
  came: [
    ['mother', 'الغسالة! الغسالة!'], ['mother', 'يلا قبل ما تقطع!'], ['mother', 'نوّر البيت!'], ['mother', 'حدا يشغّل القاظان!'],
    ['mother', 'بسم الله، كلّو يشتغل!'], ['father', 'أهلاً بالغالية!'], ['father', 'دوري بالحمّام!'], ['father', 'إجت مع إنو ما وعدت!'],
    ['father', 'الحمد لله عالسلامة!'], ['grandma', 'إجت العروس!'], ['grandma', 'اللهم صلِّ عالنبي!'], ['grandma', 'نوّرتونا والله!'],
    ['grandma', 'يا هلا ومرحبا!'], ['sister', 'السشوار إلي!'], ['sister', 'شعري بالأول!'], ['sister', 'يا فرحة ما تمّت… تمّت!'],
    ['brother', 'الشاحن! وين الشاحن؟'], ['brother', 'رجع النت!'], ['brother', 'إجت عالحارة كلها!'], ['brother', 'صفّقوا يا شباب!'],
    ['neighbour', 'إجت عندكم كمان؟'], ['neighbour', 'سمعتوا الزلغوطة؟'],
  ],
  /** It is gone. */
  went: [
    ['mother', 'الغسيل علق بالنص!'], ['mother', 'ما لحقنا نفرح!'], ['mother', 'والطبخة عالنار!'], ['mother', 'يا فرحة ما تمّت!'],
    ['father', 'راحت بلا وداع!'], ['father', 'والصابون بعيوني!'], ['father', 'عمرها قصير!'], ['father', 'كنت حاسس!'],
    ['grandma', 'قلتلكم رح تقطع!'], ['grandma', 'رزق الله عالقنديل!'], ['grandma', 'ضوّوا الشمعة!'], ['grandma', 'كل شي وإلو آخر!'],
    ['sister', 'نص شعري بس!'], ['sister', 'لاااا، مو هلق!'], ['sister', 'مين رح يشوفني هيك؟'],
    ['brother', 'ضل 2% بس!'], ['brother', 'كنت رح أربح!'], ['brother', 'راح النت!'], ['brother', 'مين دعس عالسلك؟'],
    ['neighbour', 'قطعت عندكم كمان؟'], ['neighbour', 'عندي بس ولا الكل؟'],
  ],
  /** The lamp trembles. */
  trembles: [
    ['grandma', 'ركبتي وجعتني، رح تقطع!'], ['grandma', 'اللمبة عم ترقص!'], ['grandma', 'قلبي حاسسني!'], ['grandma', 'عم تغمز، ما بتبشّر!'],
    ['grandma', 'شكلها مودّعة!'], ['grandma', 'ضرسي ما بيكذب!'], ['grandma', 'حضّروا الشمعات!'], ['grandma', 'فنجاني قال رح تقطع!'],
    ['father', 'لحقوا حالكم!'], ['mother', 'يا لطيف، عم ترجف!'], ['brother', 'عم تودّعنا!'],
  ],
  /** It trembled for nothing. */
  teased: [
    ['grandma', 'ركبتي غلطت!'], ['father', 'عم تمزح معنا!'], ['mother', 'وقّفت قلبي!'], ['brother', 'غمزتنا وضلّت!'], ['sister', 'الله ستر!'], ['father', 'كذبة نيسان!'],
  ],
  /** Sitting in the dark. */
  dark: [
    ['mother', 'لا حدا يفتح البراد!'], ['mother', 'وين حطّينا الكبريت؟'], ['mother', 'مين دعس على رجلي؟'], ['mother', 'لا تنفخوا عالشمعة!'],
    ['father', 'هلق بتجي، عدّوا للعشرة!'], ['father', 'قالوا بتجي عالتسعة!'], ['father', 'ليش الحمّام صار أبعد؟'], ['father', 'الصبر مفتاح الفرج!'],
    ['grandma', 'تعوا أحكيلكم حكاية!'], ['grandma', 'كان يا ما كان…'], ['grandma', 'هيك بتحلى السهرة!'], ['grandma', 'أيامنا ما كان في لمبة!'],
    ['sister', 'ضوّولي بالموبايل!'], ['sister', 'حدا شاف المشط؟'], ['sister', 'هاد شبح ولا أخي؟'], ['sister', 'الظل عالحيط بيخوّف!'],
    ['brother', 'مين أكل حصتي؟'], ['brother', 'هالصوت من بطني!'], ['brother', 'تعوا نلعب برجيس!'], ['brother', 'الناموس شايفنا!'],
    ['neighbour', 'معكم كبريت؟'], ['neighbour', 'الضو عالشارع التاني!'], ['neighbour', 'أنا داخل ولا طالع؟'],
  ],
  /** There is power and nobody uses it. */
  idle: [
    ['mother', 'الكهربا رايحة عالفاضي!'], ['father', 'شو ناطرين؟ يلا!'], ['grandma', 'الوقت من دهب!'], ['mother', 'شغّلوا شي يا جماعة!'], ['brother', 'حرام تروح هدر!'],
  ],
  /** The house hums. */
  busy: [
    ['father', 'طفّوا الضو اللي ما بيلزم!'], ['father', 'الفاتورة عم تكبر!'], ['father', 'مين نسي ضو الممر؟'], ['father', 'مي سخنة؟ يا سلام!'],
    ['mother', 'سكّروا البراد، عم يبرد الحي!'], ['mother', 'بالدور يا جماعة!'], ['mother', 'مين حط الأحمر مع الأبيض؟'], ['mother', 'لا تلمسوا الفيش بإيد مبلولة!'],
    ['grandma', 'خلّوها عالبركة!'], ['grandma', 'شو هالنغم الحلو!'], ['grandma', 'علّوا صوت التلفزيون!'], ['grandma', 'صار البيت عرس!'],
    ['sister', 'المراية بتقول أنا!'], ['sister', 'خمس دقايق وبخلص!'], ['sister', 'من الخمس دقايق الطويلة!'], ['brother', 'في فيش فاضي؟'],
    ['brother', 'الوصلة بدها وصلة!'], ['brother', 'الدينمو صوتو موسيقا!'], ['neighbour', 'بيتكم منوّر!'], ['neighbour', 'سامع صوت الغسالة!'],
  ],
  trip: [
    ['father', 'مين شغّل كل شي سوا؟!'], ['father', 'بيتنا مو محطة!'], ['father', 'حبّة حبّة يا جماعة!'], ['mother', 'مين شغّل السشوار؟!'],
    ['mother', 'عالهدا يا عالم!'], ['grandma', 'اللي بدّو الكل، خسر الكل!'], ['grandma', 'شوي شوي عالسلك!'], ['sister', 'مو أنا!'], ['brother', 'والله ما لمست شي!'], ['neighbour', 'هالطقّة من عندكم؟'],
  ],
  lifted: [['father', 'يا معلّم الكهربا!'], ['mother', 'تسلم هالإيدين!'], ['brother', 'رجعنا عالخط!'], ['grandma', 'الله يعطيكم العافية!'], ['sister', 'وأخيراً!']],
  stillHot: [['father', 'لسّا حامي!'], ['brother', 'بيلسوع! ثواني!'], ['mother', 'خلّوه يبرد!']],
  water: [['brother', 'إجت المي! الدينمو!'], ['brother', 'المي وصلت!'], ['brother', 'الدينمو! الدينمو!'], ['mother', 'إجت المي! يا سلام!'], ['mother', 'المي والكهربا سوا؟ حلم!']],
  waterGone: [['brother', 'راحت المي!'], ['mother', 'المي والكهربا ما بيجوا سوا!'], ['brother', 'خلصت المي!'], ['father', 'وصلت لنص الخزان!']],
  dry: [['brother', 'عم يسحب هوا!'], ['brother', 'الدينمو عطشان!'], ['brother', 'ما في مي! طفّوه!']],
  surge: [['father', 'الكهربا عالية! شيلوا الفيش!'], ['father', 'اللمبة صارت شمس!'], ['father', 'شيلوا التلفزيون والبراد!'], ['mother', 'رح يحترق كل شي!'], ['brother', 'هي 220 ولا مليون؟!']],
  passed: [['father', 'مرقت عخير!'], ['mother', 'الحمد لله، سلّمت!'], ['grandma', 'عين وما صابت!'], ['brother', 'هيك السرعة!']],
  burnt: [['father', 'ريحة شياط!'], ['mother', 'لسّا عليه أقساط!'], ['grandma', 'فدا البيت كلّو!'], ['brother', 'صار شوّاية!']],
  smokes: [['sister', 'شيلوا المكوى!'], ['mother', 'القميص! القميص!'], ['sister', 'المكوى لسّا شغّالة!'], ['mother', 'في ريحة شي عم يحترق!']],
  shirt: [['father', 'هاد قميصي الوحيد!'], ['sister', 'صار القميص شبّاك!'], ['mother', 'قلت شيلوا المكوى!'], ['grandma', 'موضة جديدة!']],
  rides: [['aunt', 'يلا، طالعة!'], ['aunt', 'عالخامس لو سمحتوا!'], ['aunt', 'معي كياس تقيلة!'], ['aunt', 'الله يستر!']],
  stuck: [['aunt', 'علقانة بالأسانسير!'], ['aunt', 'طلعوني من هون!'], ['aunt', 'في حدا سامعني؟'], ['aunt', 'والبوظة بالكيس!'], ['aunt', 'شدّوا الحبل!']],
  pull: [['aunt', 'شدّوا كمان!'], ['aunt', 'قرّبنا!'], ['aunt', 'هيلا هيلا!'], ['aunt', 'لا تتركوا الحبل!']],
  freed: [['aunt', 'الله يخليلي ياكم!'], ['aunt', 'من اليوم عالدرج!'], ['aunt', 'وحياتكم البوظة دابت!']],
  gaveUp: [['aunt', 'طلعت من الشبّاك!'], ['aunt', 'ما عاد زوركم!'], ['aunt', 'كبرت سنة جوّا!']],
  out: [['aunt', 'نزلت بالتالت، أحسن!'], ['aunt', 'الهريبة تلتين المراجل!'], ['aunt', 'بستنى شوي!']],
  knock: [['neighbour', 'وصلة زغيرة بس!'], ['neighbour', 'معكم كهربا لجاركم؟'], ['neighbour', 'الجار قبل الدار!'], ['neighbour', 'سلك رفيع، ما بيبيّن!'], ['neighbour', 'بس لأشحن الموبايل!']],
  cable: [['neighbour', 'الله يكتّر خيركم!'], ['neighbour', 'هيك الجيران ولا بلا!'], ['neighbour', 'دقيقة وبردّو!']],
  offended: [['neighbour', 'ولو يا جيران؟'], ['neighbour', 'هيك صارت؟'], ['neighbour', 'لحقت شحنت 3%!']],
  leaves: [['neighbour', 'بدقّ باب تاني!'], ['neighbour', 'ماشي الحال!'], ['neighbour', 'بكرا بتعوزوني!']],
  gift: [['neighbour', 'هالشمعة هدية!'], ['neighbour', 'دوقوا هالكبّة!'], ['neighbour', 'هديّة من جاركم!']],
  won: [
    ['mother', 'خلّصنا كل شي!'], ['mother', 'هلق فيني نام!'], ['father', 'أسرع من الكهربا!'], ['father', 'عفارم عليكم!'], ['grandma', 'الله يرضى عليكم!'],
    ['grandma', 'تقبروني شو شاطرين!'], ['sister', 'طلعت بجنّن!'], ['brother', 'كلنا 100%!'],
  ],
  /** Everything is done, but something burnt. */
  ended: [['mother', 'المهم سلامتكم!'], ['brother', 'ليلة وعدّت!'], ['father', 'بكرا منصلّح كل شي!']],
  lost: [['mother', 'بكرا منكمّل… إذا إجت!'], ['father', 'طلع الضو والشغل ما خلص!'], ['grandma', 'الصباح رباح!'], ['brother', 'بدنا ليل أطول!']],
  over: [['grandma', 'خلصت الشمعات!'], ['father', 'تصبحوا على خير!'], ['mother', 'كلنا ننام أحسن!']],
  strike: [['grandma', 'راحت شمعة!'], ['mother', 'طفت الشمعة!'], ['brother', 'زادت العتمة!']],
} satisfies Record<string, readonly Line[]>;

const DONE: Readonly<Record<ThingId, readonly Line[]>> = {
  phones: [['brother', '100%! يا عيني!'], ['brother', 'صار فينا نحكي!'], ['grandma', 'رنّوا لخالتكم!'], ['sister', 'وين كنتوا من زمان؟']],
  tv: [['grandma', 'غوووول!'], ['grandma', 'طلع هو الحرامي!'], ['grandma', 'خلصت وما فهمت شي!'], ['father', 'صفّر الحكم، ربحنا!']],
  washer: [['mother', 'غسيل متل الفل!'], ['mother', 'انشروه قبل ما تشتي!'], ['mother', 'وين فردة الجراب؟']],
  heater: [['father', 'المي نار! دوري!'], ['father', 'نعيماً إلي!'], ['father', 'لا حدا يفتح الحنفية!']],
  kettle: [['mother', 'الشاي جاهز!'], ['mother', 'مين بدّو شاي؟'], ['grandma', 'كترولي السكّر!'], ['mother', 'خمّروه شوي!']],
  fridge: [['mother', 'بردت البطيخة!'], ['mother', 'نجت اللبنة!'], ['brother', 'صار في مي باردة!']],
  iron: [['sister', 'كوية عالسكّين!'], ['father', 'قميصي عم يلمع!'], ['sister', 'ولا كسرة!']],
  dryer: [['sister', 'نعومة حرير!'], ['sister', 'هلق صرت أنا!'], ['sister', 'صوّروني!']],
  lift: [['aunt', 'وصلت بالسلامة!'], ['aunt', 'أسرع طلعة بحياتي!'], ['aunt', 'حدا يحمل الكياس؟']],
  battery: [['neighbour', 'بطاريتكم فل!'], ['brother', 'هلق خلّيها تقطع!'], ['father', 'صار عنّا ضو احتياط!'], ['grandma', 'خبّوها لوقت الشدّة!']],
  pump: [['brother', 'طفح الخزان!'], ['brother', 'تحمّموا يا عالم!'], ['mother', 'في مي! في مي!']],
};

export type Occasion = keyof typeof LINES;
export const TALK: Readonly<Record<Occasion, readonly Line[]>> = LINES;
export const DONE_TALK = DONE;
