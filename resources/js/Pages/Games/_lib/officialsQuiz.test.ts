import { describe, expect, it } from 'vitest';
import {
  ROLE_LABELS,
  ROUNDS,
  bestStreak,
  buildDeck,
  buildShareText,
  isRoundPlayable,
  optionLabel,
  portraitSrc,
  rankFor,
  seededRng,
  shuffle,
  summarize,
  verdictFor,
  type AnswerRecord,
  type QuizOfficial,
  type QuizPool,
} from './officialsQuiz';

const GOVERNORATES = [
  'دمشق', 'ريف دمشق', 'حلب', 'حمص', 'حماة', 'اللاذقية', 'طرطوس',
  'إدلب', 'درعا', 'السويداء', 'القنيطرة', 'دير الزور', 'الرقة', 'الحسكة',
];

function person(kind: QuizOfficial['kind'], i: number, answer: string): QuizOfficial {
  return { id: `${kind}-${i}`, name: `${kind} ${i}`, portrait: `https://example.test/${kind}-${i}.webp`, kind, answer };
}

const MINISTRIES = ['الطاقة', 'الخارجية والمغتربين', 'الداخلية', 'الدفاع', 'الصحة', 'العدل', 'المالية', 'النقل', 'الإعلام', 'السياحة', 'الثقافة', 'الشؤون الاجتماعية والعمل'];

const POOL: QuizPool = {
  officials: [
    ...MINISTRIES.map((m, i) => person('minister', i, m)),
    ...GOVERNORATES.map((g, i) => person('governor', i, g)),
    person('advisor', 0, 'المستشار الإعلامي لرئيس الجمهورية'),
    person('advisor', 1, 'مستشار رئاسة الجمهورية'),
    person('advisor', 2, 'مستشار للشؤون الاقتصادية والمالية لدى رئاسة الجمهورية'),
  ],
  governorates: GOVERNORATES,
};

describe('seeded randomness', () => {
  it('deals the same deck for the same seed', () => {
    expect(buildDeck(POOL, seededRng(7))).toEqual(buildDeck(POOL, seededRng(7)));
    expect(buildDeck(POOL, seededRng(7))).not.toEqual(buildDeck(POOL, seededRng(8)));
  });

  it('shuffles without losing or duplicating items', () => {
    const items = Array.from({ length: 30 }, (_, i) => i);
    expect([...shuffle(items, seededRng(3))].sort((a, b) => a - b)).toEqual(items);
  });
});

describe('the full challenge', () => {
  const deck = buildDeck(POOL, seededRng(42));

  it('plays the four rounds in order at their sizes', () => {
    const sizes = ROUNDS.map((r) => deck.filter((q) => q.round === r.key).length);
    expect(sizes).toEqual(ROUNDS.map((r) => r.size));
    const order = deck.map((q) => q.round).filter((r, i, all) => all[i - 1] !== r);
    expect(order).toEqual(['positions', 'governorates', 'roles', 'names']);
  });

  it('gives every question its correct answer among distinct options', () => {
    for (const q of deck) {
      expect(q.options).toContain(q.correct);
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.options.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('asks four options for portfolios, governorates and names, three for roles', () => {
    for (const q of deck) expect(q.options.length).toBe(q.round === 'roles' ? 3 : 4);
  });

  it('asks only ministers about portfolios and only governors about governorates', () => {
    expect(deck.filter((q) => q.round === 'positions').every((q) => q.official.kind === 'minister')).toBe(true);
    expect(deck.filter((q) => q.round === 'governorates').every((q) => q.official.kind === 'governor')).toBe(true);
    for (const q of deck.filter((q) => q.round === 'governorates')) {
      for (const option of q.options) expect(GOVERNORATES).toContain(option);
    }
  });

  it('answers the role round with the kind label', () => {
    for (const q of deck.filter((q) => q.round === 'roles')) {
      expect(q.correct).toBe(ROLE_LABELS[q.official.kind]);
      expect(q.options).toEqual(['وزير', 'محافظ', 'مستشار رئاسي']);
    }
  });

  it('mixes kinds in the role round', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const roles = buildDeck(POOL, seededRng(seed)).filter((q) => q.round === 'roles');
      expect(new Set(roles.map((q) => q.official.kind)).size).toBe(3);
    }
  });

  it('does not repeat a face while fresh faces remain', () => {
    const ids = deck.map((q) => q.official.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps question ids unique', () => {
    expect(new Set(deck.map((q) => q.id)).size).toBe(deck.length);
  });
});

describe('practice and thin pools', () => {
  it('deals one round on its own, capped at ten questions', () => {
    const deck = buildDeck(POOL, seededRng(1), 'governorates');
    expect(deck).toHaveLength(10);
    expect(deck.every((q) => q.round === 'governorates')).toBe(true);
  });

  it('deals as many as the pool holds when it is small', () => {
    expect(buildDeck(POOL, seededRng(1), 'positions')).toHaveLength(10);
    const small: QuizPool = { officials: POOL.officials.filter((o) => o.kind !== 'minister' || ['الطاقة', 'الصحة', 'العدل'].includes(o.answer)), governorates: GOVERNORATES };
    const positions = buildDeck(small, seededRng(1), 'positions');
    expect(positions).toHaveLength(3);
    for (const q of positions) expect(q.options).toHaveLength(3);
  });

  it('skips a round the pool cannot fill', () => {
    const noMinisters: QuizPool = { officials: POOL.officials.filter((o) => o.kind !== 'minister'), governorates: GOVERNORATES };
    expect(isRoundPlayable(noMinisters, 'positions')).toBe(false);
    const deck = buildDeck(noMinisters, seededRng(5));
    expect(deck.some((q) => q.round === 'positions')).toBe(false);
    expect(deck.some((q) => q.round === 'governorates')).toBe(true);
  });

  it('deals nothing from an empty pool', () => {
    expect(buildDeck({ officials: [], governorates: GOVERNORATES }, seededRng(1))).toEqual([]);
  });

  it('only offers roles that exist in the pool', () => {
    const noAdvisors: QuizPool = { officials: POOL.officials.filter((o) => o.kind !== 'advisor'), governorates: GOVERNORATES };
    for (const q of buildDeck(noAdvisors, seededRng(9), 'roles')) {
      expect(q.options).toEqual(['وزير', 'محافظ']);
    }
  });
});

describe('scoring', () => {
  const deck = buildDeck(POOL, seededRng(11));
  const wrong = (q: (typeof deck)[number]) => q.options.find((o) => o !== q.correct)!;

  it('counts right answers per round and leaves skipped faces out', () => {
    const records: AnswerRecord[] = deck.map((q, i) => ({
      question: q,
      chosen: i === 0 ? null : i % 2 === 0 ? q.correct : wrong(q),
    }));
    const summary = summarize(records);
    expect(summary.total).toBe(deck.length - 1);
    expect(summary.correct).toBe(records.filter((r) => r.chosen === r.question.correct).length);
    expect(summary.rounds.map((r) => r.round.key)).toEqual(['positions', 'governorates', 'roles', 'names']);
    expect(summary.rounds.reduce((n, r) => n + r.total, 0)).toBe(summary.total);
    expect(summary.missed.every((r) => r.chosen !== null && r.chosen !== r.question.correct)).toBe(true);
  });

  it('gives a perfect run the top rank and a better-than-the-post verdict where it can', () => {
    const summary = summarize(deck.map((q) => ({ question: q, chosen: q.correct })));
    expect(summary.percentage).toBe(100);
    expect(summary.bestStreak).toBe(deck.length);
    expect(summary.rank.title).toBe(rankFor(100).title);
    for (const r of summary.rounds) {
      expect(r.verdict).toBe(r.round.benchmark >= 0.9 ? 'same' : 'better');
    }
  });

  it('compares a share with the post within ten points', () => {
    expect(verdictFor(0.8, 0.8)).toBe('same');
    expect(verdictFor(0.95, 0.8)).toBe('better');
    expect(verdictFor(0.6, 0.8)).toBe('worse');
  });

  it('lets a skipped face neither extend nor break a streak', () => {
    const q = deck[0];
    const right = { question: q, chosen: q.correct };
    const miss = { question: q, chosen: wrong(q) };
    const skip = { question: q, chosen: null };
    expect(bestStreak([right, skip, right, miss, right])).toBe(2);
  });

  it('builds share text with a line per round and the link', () => {
    const summary = summarize(deck.map((q, i) => ({ question: q, chosen: i < 8 ? q.correct : wrong(q) })));
    const text = buildShareText(summary, 'https://syrian.zone/games/officials');
    const lines = text.split('\n');
    expect(lines[0]).toBe(`وجوه الدولة: 8/${deck.length} (${summary.percentage}%)`);
    expect(lines[1]).toBe('الوزراء ومناصبهم: 8/8 🟩🟩🟩🟩🟩🟩🟩🟩');
    expect(lines.at(-1)).toBe('https://syrian.zone/games/officials');
  });
});

describe('labels and portraits', () => {
  it('reads a portfolio as a ministry', () => {
    expect(optionLabel('positions', 'الطاقة')).toBe('وزارة الطاقة');
    expect(optionLabel('governorates', 'حلب')).toBe('حلب');
  });

  it('keeps full URLs and site paths, and puts bare files on R2', () => {
    expect(portraitSrc('https://media.syrian.zone/a.webp', 'https://r2.test')).toBe('https://media.syrian.zone/a.webp');
    expect(portraitSrc('/images/govtcvs/a.webp', 'https://r2.test')).toBe('/images/govtcvs/a.webp');
    expect(portraitSrc('pf-a.webp', 'https://r2.test/')).toBe('https://r2.test/syofficial/entities/pf-a.webp');
  });

  it('ranks from the top down', () => {
    expect(rankFor(100).title).not.toBe(rankFor(0).title);
    expect(rankFor(85).title).toBe(rankFor(80).title);
  });
});
