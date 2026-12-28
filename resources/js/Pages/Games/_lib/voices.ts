/** Moments at a table that a computer player may have something to say about. */
export type Moment =
  | 'hello'
  | 'rival'
  | 'boldBid'
  | 'cut'
  | 'robbed'
  | 'praise'
  | 'made'
  | 'reached'
  | 'madePartner'
  | 'fell'
  | 'fellPartner'
  | 'sweep'
  | 'sheikh'
  | 'queen'
  | 'done'
  | 'doubled'
  | 'stuck'
  | 'waiting'
  | 'ate'
  | 'eaten'
  | 'blocked'
  | 'bigThrow'
  | 'six'
  | 'pieceHome'
  | 'kitchen'
  | 'check'
  | 'checked'
  | 'crowned'
  | 'takenBack'
  | 'wonMatch'
  | 'wonTogether'
  | 'lostMatch';

/** Said by any of them. The reader may be a man or a woman, so no line here or below depends on it. */
const ANYONE: Record<Moment, readonly string[]> = {
  hello: ['أنا معك، يلا!'],
  rival: ['يلا نبلّش!', 'اليوم يومي!'],
  boldBid: ['اليوم يومي!', 'إيدي نار!', 'اتفرّجوا!'],
  cut: ['هي إلي!', 'الطرنيب بيحكي', 'طارت!'],
  robbed: ['راحت عليّ!', 'حرام والله!', 'لك ليش؟', 'بسيطة، الجاي إلي'],
  praise: ['كفو!', 'هيك اللعب!', 'نار!', 'ضربة معلّم!'],
  made: ['هاد هو اللعب!', 'شو رأيكن؟', 'ولا أسهل!'],
  reached: ['وصلت!', 'طلبي بالجيب!', 'هيك صرنا تمام'],
  madePartner: ['قلتلك منعملها!', 'يا سلام علينا!'],
  fell: ['ما زبطت…', 'طمعنا شوي', 'الورق ما ساعد'],
  fellPartner: ['ولا يهمك، منعوّضها', 'بسيطة، لسا بكير'],
  sweep: ['كبوت!', 'كلّن إلنا!'],
  sheikh: ['لك الشيخ إلي!', 'يا ويلي، الشيخ!'],
  queen: ['يا ساتر!', 'أهلا بالبنت!'],
  done: ['خلّصت!', 'سبقتكن!'],
  doubled: ['دبل!', 'حلّيناها شوي!', 'مين بدو ياكلها؟'],
  stuck: ['ما معي شي', 'سكّرتوها عليّ!'],
  waiting: ['يلا، برد الشاي!', 'على مهلك…', 'نمنا؟'],
  ate: ['صحتين إلي!', 'عالباب!', 'إجت لعندي لحالها!', 'لا زعل!'],
  blocked: ['لوين؟', 'سكّرتها!', 'شايفها من زمان!'],
  eaten: ['حرام، كنت واصل!', 'من الأول؟!', 'بترجعلي بترجعلي!', 'لك ليش أنا؟'],
  bigThrow: ['الودع بيحبني!', 'شفتوا هالرمية؟', 'إيدي خضرا اليوم!'],
  six: ['ستة، وكمان مرة!', 'النرد معي!'],
  pieceHome: ['وصلت حبّة!', 'هي وحدة، والباقي عالطريق'],
  kitchen: ['حبّة عالمطبخ!', 'هي وحدة، والباقي عالطريق'],
  check: ['كش!', 'وين رايح الملك؟', 'الملك ما رح ينام اليوم!'],
  checked: ['الملك بخير!', 'لسا في مهرب!', 'عالملك دغري؟'],
  crowned: ['البيدق كبر!', 'صار عندي وزير!'],
  takenBack: ['رجعنا لورا؟', 'هي مرة، وخلص!', 'ما شفت شي…'],
  wonMatch: ['مباراة تانية؟', 'الشاي عليكن اليوم!'],
  wonTogether: ['الشاي عليهن اليوم!', 'يا سلام علينا!'],
  lostMatch: ['ما زبطت…', 'بسيطة، الجاي إلي', 'مرة تانية!'],
};

type Voice = Partial<Record<Moment, readonly string[]>>;

const HADI_WINS = ['الطريق للعالمية بدا!', 'وين شهادة الشكر والكنزة؟'];
const HADI: Voice = {
  rival: ['خلص، ثقة!'],
  boldBid: ['الأمور تحت السيطرة', 'خلص، ثقة!'],
  cut: ['من هالعين قبل هالعين!'],
  robbed: ['لا تبلشولي من هلأ!'],
  made: ['لك خلّي الناس تتسلّى'],
  fell: ['أنا خرجي أعمل اللعبة، مو ألعبها', 'بالتحديث القادم إن شاء الله'],
  sweep: ['طفرة ولا مو طفرة؟'],
  sheikh: ['معاليه…'],
  queen: ['أهلين وسهلين'],
  done: ['سبقناهن هالمرة!'],
  doubled: ['خلص، ثقة!'],
  stuck: ['صعبة، بدها تحقّق يدوي'],
  waiting: ['معاليك…', 'فيها راتب ولا ببلاش؟'],
  ate: ['من هالعين قبل هالعين!'],
  eaten: ['لا تبلشولي من هلأ!'],
  blocked: ['الأمور تحت السيطرة'],
  bigThrow: ['طفرة ولا مو طفرة؟'],
  six: ['طفرة ولا مو طفرة؟'],
  pieceHome: ['سبقناهن هالمرة!'],
  kitchen: ['سبقناهن هالمرة!'],
  check: ['من هالعين قبل هالعين!'],
  checked: ['لا تبلشولي من هلأ!'],
  takenBack: ['التراجع بموافقة الطرفين!'],
  wonMatch: HADI_WINS,
  wonTogether: HADI_WINS,
  lostMatch: ['أنا خرجي أعمل اللعبة، مو ألعبها', 'بالتحديث القادم إن شاء الله'],
};

const MAKDOUS_WINS = ['يتصلون بكم من المكتب غداً.', 'يتصلون بكم من المكتب حالاً.', 'يتصلون بكم من البيت غداً.'];
const MAKDOUS: Voice = {
  rival: ['أبشر معاليك!'],
  hello: ['أبشر معاليك!', 'كله بالسليم، يلا!'],
  boldBid: ['توكّلنا على الله'],
  cut: ['رفقاً بكم.'],
  robbed: ['ياما بالمكتب مظاليم'],
  praise: ['بالزبط، تماماً.'],
  made: ['المكتب في خدمة الشعب.'],
  reached: ['تم، مشي الحال.'],
  madePartner: ['كله بالسليم، الأمور طيبة.'],
  fell: ['أخطاء لوجستية.'],
  fellPartner: ['معوّضة إن شاء الله'],
  sweep: ['يتصلون يتصلون.'],
  sheikh: ['ادعيلنا يا شيخ!'],
  queen: ['أحزنني.'],
  done: ['صرنا بعصر السرعة.'],
  doubled: ['أبشر معاليك!'],
  stuck: ['ما دخلنا، ما إلنا علاقة'],
  waiting: ['صرنا بعصر السرعة!'],
  ate: ['رفقاً بكم.'],
  eaten: ['رفقاً بي!', 'ياما بالمكتب مظاليم'],
  blocked: ['رفقاً بكم.'],
  bigThrow: ['المكتب في خدمة الشعب.'],
  pieceHome: ['كله بالسليم، الأمور طيبة.'],
  kitchen: ['يتصلون بكم من المطبخ.'],
  check: ['يتصلون بالملك من المكتب.'],
  checked: ['رفقاً بالملك!'],
  crowned: ['صار معالي الوزير!'],
  takenBack: ['أخطاء لوجستية؟'],
  wonMatch: MAKDOUS_WINS,
  wonTogether: MAKDOUS_WINS,
  lostMatch: ['أخطاء لوجستية.'],
};

const NOUR_WINS = ['كل حركاتنا مدروسة.', 'براءة اختراع pending'];
const NOUR: Voice = {
  rival: ['من عيوني!'],
  boldBid: ['من عيوني!'],
  cut: ['راحت عليك!'],
  robbed: ['ظلم!'],
  made: ['كل حركاتنا مدروسة.'],
  fell: ['حصل…'],
  sweep: ['كل حركاتنا مدروسة.'],
  sheikh: ['لك تقبرني يا شيخ!'],
  queen: ['صورة كتير حلوة!'],
  doubled: ['من عيوني!'],
  stuck: ['المشكلة من طرف تالت'],
  waiting: ['يومين بحد أقصى', 'قريباً إن شاء الله؟'],
  ate: ['توصل بالسلامة!'],
  eaten: ['تحمّصنا!', 'ظلم!'],
  blocked: ['كل حركاتنا مدروسة.'],
  bigThrow: ['ببلاش هي؟'],
  six: ['ببلاش هي؟'],
  pieceHome: ['وصلت بالسلامة!'],
  kitchen: ['وصلت بالسلامة!'],
  check: ['كل حركاتنا مدروسة.'],
  crowned: ['براءة اختراع!'],
  wonMatch: NOUR_WINS,
  wonTogether: NOUR_WINS,
  lostMatch: ['حصل…'],
};

/** What each of them is known for saying, in the order of `castName`. Karam only plays online, where nobody talks. */
const OWN: readonly Voice[] = [{}, HADI, MAKDOUS, NOUR];

/** What one of them is known for saying at a moment, for a game with talk of its own. */
export const knownFor = (who: number, moment: Moment): readonly string[] => OWN[who][moment] ?? [];

/** Lines somebody else at the table cannot leave alone. */
const ANSWERS: Record<string, { who: number; text: string }> = {
  [MAKDOUS_WINS[0]]: { who: 1, text: 'راح المكتب لعندك شخصياً!' },
  [HADI_WINS[0]]: { who: 2, text: 'محد شاف، محد شاف.' },
  [NOUR_WINS[0]]: { who: 1, text: 'طفرة ولا مو طفرة؟' },
};

/** Moments that go against whoever speaks. */
const SOUR: ReadonlySet<Moment> = new Set(['robbed', 'fell', 'fellPartner', 'sheikh', 'queen', 'stuck', 'eaten', 'checked', 'lostMatch']);

export interface Talk {
  seat: number;
  moment: Moment;
  /** How likely it is to be said, 0 to 1. */
  chance: number;
}

export interface Line {
  seat: number;
  text: string;
  sour: boolean;
  /** What another player says to it. */
  answer?: Line;
}

/** Who sits where at a table of cards, as the places in `castName`. */
export const FULL_TABLE: readonly number[] = [0, 1, 2, 3];

/** When each line was last said, in milliseconds. */
export type Heard = Readonly<Record<string, number>>;

/** A line is not said again for as long as a match lasts: better quiet than twice. */
export const REST_MS = 30 * 60_000;

/**
 * The first moment that wins its draw, in words: first the ones that player is
 * known for, then anyone's, then the one not heard for longest. Null when the
 * draw is lost, or when all of it was said too recently.
 */
export function pickLine(talks: readonly Talk[], heard: Heard, now: number, cast = FULL_TABLE, random: () => number = Math.random): Line | null {
  const talk = talks.find(({ chance }) => random() < chance);
  if (!talk) return null;
  const { seat, moment } = talk;
  const isNew = (line: string): boolean => heard[line] === undefined;
  const own = OWN[cast[seat]][moment] ?? [];
  const fresh = ANYONE[moment].filter(isNew);
  const text =
    own.find(isNew) ??
    fresh[Math.floor(random() * fresh.length)] ??
    [...own, ...ANYONE[moment]].toSorted((a, b) => heard[a] - heard[b])[0];
  if (now - (heard[text] ?? -Infinity) < REST_MS) return null;
  const reply = ANSWERS[text];
  const from = reply ? cast.indexOf(reply.who) : -1;
  return { seat, text, sour: SOUR.has(moment), ...(from > 0 && { answer: { seat: from, text: reply.text, sour: false } }) };
}
