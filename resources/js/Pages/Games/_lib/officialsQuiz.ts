// «وجوه الدولة» (/games/officials): a face quiz on the current ministers,
// governors and presidential advisors. The pool comes from the server (the
// Government CVs tracker); everything here is pure, so the deck a seed deals
// is the same in a test and in the browser.
//
// The four rounds follow the post that inspired the game: match a minister's
// face to the portfolio, a governor's face to the governorate, tell a minister
// from a governor from an advisor, and name the face.

export type OfficialKind = 'minister' | 'governor' | 'advisor';

export interface QuizOfficial {
  /** The official's /govtcvs slug. */
  id: string;
  name: string;
  portrait: string;
  kind: OfficialKind;
  /** Portfolio (minister), governorate (governor) or role title (advisor). */
  answer: string;
}

export interface QuizPool {
  officials: QuizOfficial[];
  /** All 14 governorates, so a governor question always has distractors. */
  governorates: string[];
}

export type RoundKey = 'positions' | 'governorates' | 'roles' | 'names';

export interface RoundDef {
  key: RoundKey;
  title: string;
  /** The question asked under each face. */
  prompt: string;
  /** Questions in the full challenge. */
  size: number;
  /** The post's line this round tests, in Arabic. */
  tweet: string;
  /** Our reading of that line as a share of right answers, 0 to 1. */
  benchmark: number;
}

export const ROUNDS: readonly RoundDef[] = [
  {
    key: 'positions',
    title: 'الوزراء ومناصبهم',
    prompt: 'لأيّ وزارة هذا الوجه؟',
    size: 8,
    tweet: 'أطابق وجوه الوزراء مع مناصبهم، إلا قليلاً منهم',
    benchmark: 0.8,
  },
  {
    key: 'governorates',
    title: 'المحافظون ومحافظاتهم',
    prompt: 'محافظ أيّ محافظة؟',
    size: 6,
    tweet: 'أعرف أيّ الوجوه للمحافظين، لكن لا أتذكّر محافظاتهم كلها',
    benchmark: 0.35,
  },
  {
    key: 'roles',
    title: 'وزير أم محافظ أم مستشار؟',
    prompt: 'ما منصب هذا الوجه؟',
    size: 5,
    tweet: 'أعرف 4 من المستشارين الرئاسيين الخمسة',
    benchmark: 0.8,
  },
  {
    key: 'names',
    title: 'الأسماء',
    prompt: 'لمن هذا الوجه؟',
    size: 6,
    tweet: 'أتذكّر أقل من 10 أسماء، فالأسماء ليست نقطة قوّتي',
    benchmark: 0.25,
  },
];

export const ROLE_LABELS: Record<OfficialKind, string> = {
  minister: 'وزير',
  governor: 'محافظ',
  advisor: 'مستشار رئاسي',
};

/** Questions in a single-round practice run, when the pool has that many. */
export const PRACTICE_SIZE = 10;

export interface Question {
  /** Unique within a deck: round and official. */
  id: string;
  round: RoundKey;
  official: QuizOfficial;
  options: string[];
  correct: string;
}

/** How an option reads on screen: a portfolio becomes «وزارة …». */
export function optionLabel(round: RoundKey, option: string): string {
  return round === 'positions' ? `وزارة ${option}` : option;
}

// ---------------------------------------------------------------------------
// Randomness

export type Rng = () => number;

/** mulberry32: a small seeded generator, so tests can pin a deal. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dealing

function byKind(pool: QuizPool, kind: OfficialKind): QuizOfficial[] {
  return pool.officials.filter((o) => o.kind === kind);
}

/** The correct answer and up to `count - 1` distinct distractors, shuffled. */
function withDistractors(correct: string, candidates: readonly string[], count: number, rng: Rng): string[] {
  const others = shuffle(
    [...new Set(candidates)].filter((c) => c !== correct),
    rng,
  ).slice(0, count - 1);
  return shuffle([correct, ...others], rng);
}

/** People a round can ask about: a question needs at least two options. */
export function roundCandidates(pool: QuizPool, round: RoundKey): QuizOfficial[] {
  switch (round) {
    case 'positions': {
      const ministers = byKind(pool, 'minister');
      return new Set(ministers.map((m) => m.answer)).size >= 2 ? ministers : [];
    }
    case 'governorates':
      return pool.governorates.length >= 2 ? byKind(pool, 'governor') : [];
    case 'roles': {
      const kinds = new Set(pool.officials.map((o) => o.kind));
      return kinds.size >= 2 ? pool.officials : [];
    }
    case 'names':
      return pool.officials.length >= 2 ? pool.officials : [];
  }
}

export function isRoundPlayable(pool: QuizPool, round: RoundKey): boolean {
  return roundCandidates(pool, round).length > 0;
}

/**
 * Pick `size` people for a round. Faces already shown in an earlier round go
 * last, so a full challenge repeats a face only when the pool runs out. The
 * role round deals kinds in turn, so it never turns into «all ministers».
 */
function pickPeople(
  candidates: readonly QuizOfficial[],
  round: RoundKey,
  size: number,
  used: ReadonlySet<string>,
  rng: Rng,
): QuizOfficial[] {
  const fresh = shuffle(candidates.filter((c) => !used.has(c.id)), rng);
  const seen = shuffle(candidates.filter((c) => used.has(c.id)), rng);
  const ordered = [...fresh, ...seen];

  if (round !== 'roles') return ordered.slice(0, size);

  const queues = new Map<OfficialKind, QuizOfficial[]>();
  for (const person of ordered) {
    const queue = queues.get(person.kind) ?? [];
    queue.push(person);
    queues.set(person.kind, queue);
  }
  const kinds = shuffle([...queues.keys()], rng);
  const picked: QuizOfficial[] = [];
  while (picked.length < size && kinds.some((k) => (queues.get(k)?.length ?? 0) > 0)) {
    for (const kind of kinds) {
      const next = queues.get(kind)?.shift();
      if (next && picked.length < size) picked.push(next);
    }
  }
  return shuffle(picked, rng);
}

function questionFor(pool: QuizPool, round: RoundKey, official: QuizOfficial, rng: Rng): Question {
  let correct: string;
  let options: string[];

  switch (round) {
    case 'positions':
      correct = official.answer;
      options = withDistractors(correct, byKind(pool, 'minister').map((m) => m.answer), 4, rng);
      break;
    case 'governorates':
      correct = official.answer;
      options = withDistractors(correct, pool.governorates, 4, rng);
      break;
    case 'roles': {
      correct = ROLE_LABELS[official.kind];
      const present = (Object.keys(ROLE_LABELS) as OfficialKind[]).filter((k) =>
        pool.officials.some((o) => o.kind === k),
      );
      // A fixed order reads better than a shuffled one for three short labels.
      options = present.map((k) => ROLE_LABELS[k]);
      break;
    }
    case 'names': {
      correct = official.name;
      const sameKind = byKind(pool, official.kind).map((o) => o.name);
      const everyone = pool.officials.map((o) => o.name);
      const distinctSame = new Set(sameKind.filter((n) => n !== correct)).size;
      options = withDistractors(correct, distinctSame >= 3 ? sameKind : everyone, 4, rng);
      break;
    }
  }

  return { id: `${round}:${official.id}`, round, official, options, correct };
}

/**
 * Deal a deck: the full challenge (every playable round at its size, in order)
 * or one round on its own (`only`) for practice.
 */
export function buildDeck(pool: QuizPool, rng: Rng, only?: RoundKey): Question[] {
  const rounds = only ? ROUNDS.filter((r) => r.key === only) : ROUNDS;
  const used = new Set<string>();
  const deck: Question[] = [];

  for (const round of rounds) {
    const candidates = roundCandidates(pool, round.key);
    if (candidates.length === 0) continue;
    const size = only ? Math.min(PRACTICE_SIZE, candidates.length) : round.size;
    for (const person of pickPeople(candidates, round.key, size, used, rng)) {
      used.add(person.id);
      deck.push(questionFor(pool, round.key, person, rng));
    }
  }

  return deck;
}

// ---------------------------------------------------------------------------
// Scoring

export interface AnswerRecord {
  question: Question;
  /** The option chosen; null when the face would not load and was skipped. */
  chosen: string | null;
}

export function isCorrect(record: AnswerRecord): boolean {
  return record.chosen !== null && record.chosen === record.question.correct;
}

export type Verdict = 'better' | 'same' | 'worse';

export interface RoundResult {
  round: RoundDef;
  correct: number;
  total: number;
  /** 0 to 1. */
  share: number;
  verdict: Verdict;
}

export interface Summary {
  correct: number;
  total: number;
  percentage: number;
  bestStreak: number;
  rounds: RoundResult[];
  missed: AnswerRecord[];
  rank: { title: string; subtitle: string };
}

/** Within ten points of the post counts as level with it. */
export function verdictFor(share: number, benchmark: number): Verdict {
  if (share >= benchmark + 0.1) return 'better';
  if (share <= benchmark - 0.1) return 'worse';
  return 'same';
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  better: 'أفضل من التغريدة',
  same: 'مثل التغريدة تقريباً',
  worse: 'دون التغريدة',
};

/** Longest run of right answers; a skipped face neither extends nor breaks it. */
export function bestStreak(records: readonly AnswerRecord[]): number {
  let best = 0;
  let run = 0;
  for (const record of records) {
    if (record.chosen === null) continue;
    run = isCorrect(record) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export function rankFor(percentage: number): { title: string; subtitle: string } {
  if (percentage >= 95) {
    return { title: 'تعرف الحكومة أكثر من الحكومة', subtitle: 'كل وجه، كل منصب، كل اسم. هل تعمل في رئاسة مجلس الوزراء؟' };
  }
  if (percentage >= 80) {
    return { title: 'متابع من الصف الأول', subtitle: 'تعرف الوجوه والمناصب والأسماء أفضل من معظم الناس.' };
  }
  if (percentage >= 60) {
    return { title: 'متابع جيد للشأن العام', subtitle: 'تعرف أغلب الوجوه، وتخونك بعض الأسماء والمحافظات.' };
  }
  if (percentage >= 40) {
    return { title: 'الوجه مألوف، والاسم على طرف اللسان', subtitle: 'تعرف أنك رأيتهم، لكن أين ومتى؟' };
  }
  return { title: 'وقت نشرة الأخبار', subtitle: 'الحكومة جديدة والوجوه كثيرة. جرّب مرة أخرى بعد جولة على السير الذاتية.' };
}

export function summarize(records: readonly AnswerRecord[]): Summary {
  const answered = records.filter((r) => r.chosen !== null);
  const correct = answered.filter(isCorrect).length;
  const total = answered.length;
  const percentage = total === 0 ? 0 : Math.round((correct / total) * 100);

  const rounds: RoundResult[] = [];
  for (const round of ROUNDS) {
    const inRound = answered.filter((r) => r.question.round === round.key);
    if (inRound.length === 0) continue;
    const right = inRound.filter(isCorrect).length;
    const share = right / inRound.length;
    rounds.push({
      round,
      correct: right,
      total: inRound.length,
      share,
      verdict: verdictFor(share, round.benchmark),
    });
  }

  return {
    correct,
    total,
    percentage,
    bestStreak: bestStreak(records),
    rounds,
    missed: answered.filter((r) => !isCorrect(r)),
    rank: rankFor(percentage),
  };
}

/** The plain-text result a player pastes on X or WhatsApp. */
export function buildShareText(summary: Summary, url: string): string {
  const lines = [`وجوه الدولة: ${summary.correct}/${summary.total} (${summary.percentage}%)`];
  for (const r of summary.rounds) {
    const cells = Array.from({ length: r.total }, (_, i) => (i < r.correct ? '🟩' : '⬜')).join('');
    lines.push(`${r.round.title}: ${r.correct}/${r.total} ${cells}`);
  }
  lines.push(summary.rank.title);
  lines.push(url);
  return lines.join('\n');
}

/**
 * A portrait as stored in the tracker: a full URL, a site path, or a bare R2
 * filename under the officials directory.
 */
export function portraitSrc(portrait: string, r2Base: string): string {
  if (/^(https?:)?\/\//.test(portrait) || portrait.startsWith('/')) return portrait;
  const file = portrait.split('/').pop() || portrait;
  return `${r2Base.replace(/\/+$/, '')}/syofficial/entities/${file}`;
}
