import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ArrowLeft,
  Check,
  Copy,
  Flame,
  ImageOff,
  ListRestart,
  Quote,
  RotateCcw,
  Share2,
  SkipForward,
  Trophy,
  UserRound,
  X,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { copyText } from '@/Lib/copy';
import { MEDIA_BASE } from '@/Lib/media';
import { notify } from '@/Lib/notify';
import { shareOrCopy } from '@/Lib/webShare';
import { cn } from '@/Lib/utils';
import {
  ROUNDS,
  VERDICT_LABELS,
  buildDeck,
  buildShareText,
  isRoundPlayable,
  optionLabel,
  portraitSrc,
  roundCandidates,
  summarize,
  type AnswerRecord,
  type OfficialKind,
  type Question,
  type QuizPool,
  type RoundKey,
  type Summary,
} from '../_lib/officialsQuiz';
import { readRecord, recordResult } from '../_lib/scores';

export interface OfficialsProps extends QuizPool {
  counts: Record<OfficialKind, number>;
}

type Mode = 'full' | RoundKey;
type Phase = 'menu' | 'play' | 'done';

const SHARE_URL = 'https://syrian.zone/games/officials';

/** Keys 1 to 4 pick an option; Arabic-Indic digits work too. */
const DIGITS: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, '١': 0, '٢': 1, '٣': 2, '٤': 3 };

function roundTitle(key: RoundKey): string {
  return ROUNDS.find((r) => r.key === key)?.title ?? '';
}

// ---------------------------------------------------------------------------

function Portrait({ question, onFailed }: { question: Question; onFailed: () => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const src = portraitSrc(question.official.portrait, MEDIA_BASE);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[16rem] overflow-hidden rounded-3xl border border-border/60 bg-muted sm:max-w-[18rem]">
      {state !== 'failed' && (
        <img
          key={src}
          src={src}
          alt="صورة المسؤول المطلوب التعرّف عليه"
          className={cn(
            'h-full w-full object-cover object-top transition-opacity duration-200',
            state === 'ready' ? 'opacity-100' : 'opacity-0',
          )}
          decoding="async"
          onLoad={() => setState('ready')}
          onError={() => {
            setState('failed');
            onFailed();
          }}
        />
      )}
      {state === 'loading' && (
        <div className="absolute inset-0 flex animate-pulse items-center justify-center" aria-hidden="true">
          <UserRound className="h-20 w-20 text-muted-foreground/40" />
        </div>
      )}
      {state === 'failed' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
          <ImageOff className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-muted-foreground">تعذّر تحميل الصورة</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Menu({
  pool,
  best,
  onStart,
}: {
  pool: OfficialsProps;
  best: number;
  onStart: (mode: Mode) => void;
}) {
  const fullSize = useMemo(
    () => ROUNDS.filter((r) => isRoundPlayable(pool, r.key)).reduce((n, r) => n + r.size, 0),
    [pool],
  );
  const playable = fullSize > 0;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Card>
        <CardContent className="space-y-4 p-5">
          <p className="text-base leading-relaxed text-foreground">
            هل تعرف وجوه الحكومة؟ أربع جولات: طابق الوزراء مع وزاراتهم، والمحافظين مع محافظاتهم، وميّز
            الوزير من المحافظ من المستشار الرئاسي، ثم سمِّ الوجوه بأسمائها.
          </p>

          <figure className="rounded-2xl border border-border/60 bg-muted/40 p-4">
            <Quote className="mb-2 h-4 w-4 text-primary" aria-hidden="true" />
            <blockquote className="space-y-1 text-sm leading-relaxed text-foreground">
              {ROUNDS.map((r) => (
                <p key={r.key}>«{r.tweet}»</p>
              ))}
            </blockquote>
            <figcaption className="mt-2 text-xs text-muted-foreground">
              من تغريدة بعد صور اجتماع الحكومة مع المحافظين والمستشارين الرئاسيين: «هل هذا أفضل من السوري
              العادي؟». في النهاية نقارن نتيجتك بها.
            </figcaption>
          </figure>

          <Button
            type="button"
            size="lg"
            className="w-full gap-2 font-bold"
            disabled={!playable}
            onClick={() => onStart('full')}
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            <span>ابدأ التحدي الكامل ({fullSize} سؤالاً)</span>
          </Button>
          {best > 0 && (
            <p className="text-center text-sm text-muted-foreground">
              أفضل نتيجة لك في التحدي الكامل: <bdi dir="ltr" className="font-bold text-foreground">{best}%</bdi>
            </p>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="officials-practice-title" className="space-y-2">
        <h2 id="officials-practice-title" className="text-sm font-bold text-foreground">
          أو تدرّب على جولة واحدة
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {ROUNDS.map((r) => {
            const count = roundCandidates(pool, r.key).length;
            return (
              <Button
                key={r.key}
                type="button"
                variant="outline"
                className="h-auto flex-col items-start gap-0.5 whitespace-normal py-3 text-start"
                disabled={count === 0}
                onClick={() => onStart(r.key)}
              >
                <span className="font-bold">{r.title}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {count === 0 ? 'لا تتوفر وجوه كافية' : `${Math.min(count, 10)} أسئلة`}
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      <p className="text-xs leading-relaxed text-muted-foreground">
        الوجوه من{' '}
        <Link href="/govtcvs" className="font-medium text-primary underline-offset-4 hover:underline">
          السير الذاتية للمسؤولين
        </Link>{' '}
        وتُحدَّث معها: {pool.counts.minister} وزيراً، و{pool.counts.governor} محافظاً، و{pool.counts.advisor}{' '}
        من مستشاري رئاسة الجمهورية ممن لهم صورة موثّقة. نتيجتك تبقى على جهازك.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Play({
  deck,
  mode,
  onFinish,
  onQuit,
  onImageFailed,
}: {
  deck: Question[];
  mode: Mode;
  onFinish: (records: AnswerRecord[]) => void;
  onQuit: () => void;
  /** A face that would not load: the next deal leaves it out. */
  onImageFailed: (officialId: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const question = deck[index];
  const round = ROUNDS.find((r) => r.key === question.round)!;
  const answered = chosen !== null;
  const score = records.filter((r) => r.chosen !== null && r.chosen === r.question.correct).length;

  let streak = 0;
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (r.chosen === null) continue;
    if (r.chosen !== r.question.correct) break;
    streak++;
  }

  // The next face starts downloading while this one is on screen.
  useEffect(() => {
    const next = deck[index + 1];
    if (next && typeof Image !== 'undefined') {
      const img = new Image();
      img.src = portraitSrc(next.official.portrait, MEDIA_BASE);
    }
  }, [deck, index]);

  useEffect(() => {
    if (answered) nextRef.current?.focus();
  }, [answered]);

  const advance = useCallback(
    (all: AnswerRecord[]) => {
      if (index + 1 >= deck.length) {
        onFinish(all);
        return;
      }
      setIndex(index + 1);
      setChosen(null);
      setImageFailed(false);
      requestAnimationFrame(() => headingRef.current?.focus());
    },
    [deck.length, index, onFinish],
  );

  const choose = useCallback(
    (option: string) => {
      if (answered) return;
      setChosen(option);
      setRecords((prev) => [...prev, { question, chosen: option }]);
    },
    [answered, question],
  );

  const skip = useCallback(() => {
    const all = [...records, { question, chosen: null }];
    setRecords(all);
    advance(all);
  }, [advance, question, records]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const option = DIGITS[event.key];
      if (option !== undefined && !answered && question.options[option] !== undefined) {
        event.preventDefault();
        choose(question.options[option]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, choose, question.options]);

  const correct = answered && chosen === question.correct;
  const progress = ((index + (answered ? 1 : 0)) / deck.length) * 100;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-bold text-foreground">
            {mode === 'full' ? `${round.title}` : `تدريب: ${round.title}`}
          </span>
          <span className="flex items-center gap-3 text-muted-foreground">
            {streak >= 2 && (
              <span className="inline-flex items-center gap-1 font-bold text-warning">
                <Flame className="h-4 w-4" aria-hidden="true" />
                <span>
                  سلسلة <bdi dir="ltr">{streak}</bdi>
                </span>
              </span>
            )}
            <span>
              النقاط <bdi dir="ltr" className="font-bold text-foreground">{score}</bdi>
            </span>
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="التقدّم في الأسئلة"
          aria-valuemin={0}
          aria-valuemax={deck.length}
          aria-valuenow={index + (answered ? 1 : 0)}
        >
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <Portrait key={question.id} question={question} onFailed={() => {
              setImageFailed(true);
              onImageFailed(question.official.id);
            }}
          />

          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-center font-display text-xl font-extrabold text-foreground focus:outline-none"
          >
            <span className="sr-only">
              السؤال {index + 1} من {deck.length}:{' '}
            </span>
            {round.prompt}
          </h2>

          <div
            className={cn('grid gap-2', question.options.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')}
          >
            {question.options.map((option, i) => {
              const isRight = option === question.correct;
              const isPicked = option === chosen;
              return (
                <button
                  key={option}
                  type="button"
                  disabled={answered || imageFailed}
                  onClick={() => choose(option)}
                  className={cn(
                    'flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-sm font-semibold transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    !answered && 'border-border bg-card text-foreground hover:border-primary/60 hover:bg-primary/5',
                    answered && isRight && 'border-success bg-success/10 text-foreground',
                    answered && isPicked && !isRight && 'border-destructive bg-destructive/10 text-foreground',
                    answered && !isRight && !isPicked && 'border-border/60 bg-card text-muted-foreground',
                    'disabled:cursor-default',
                  )}
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-bold text-muted-foreground"
                    aria-hidden="true"
                  >
                    {answered && isRight ? (
                      <Check className="h-4 w-4 text-success" />
                    ) : answered && isPicked ? (
                      <X className="h-4 w-4 text-destructive" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0 flex-1">{optionLabel(question.round, option)}</span>
                </button>
              );
            })}
          </div>

          <div aria-live="polite" className="min-h-[1.5rem] text-center text-sm">
            {answered && (
              <p className={cn('font-bold', correct ? 'text-success' : 'text-destructive')}>
                {correct ? 'إجابة صحيحة!' : 'إجابة خاطئة.'}{' '}
                <span className="font-medium text-foreground">
                  هذا {question.official.name}
                  {question.round !== 'names' && <>، {describe(question)}</>}.
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onQuit} className="gap-1.5">
              <ListRestart className="h-4 w-4" aria-hidden="true" />
              <span>القائمة</span>
            </Button>
            {answered ? (
              <Button ref={nextRef} type="button" onClick={() => advance(records)} className="gap-1.5 font-bold">
                <span>{index + 1 >= deck.length ? 'النتيجة' : 'التالي'}</span>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : imageFailed ? (
              <Button type="button" variant="secondary" onClick={skip} className="gap-1.5">
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                <span>تخطَّ هذا الوجه دون خسارة</span>
              </Button>
            ) : (
              <span className="hidden text-xs text-muted-foreground sm:inline">
                اختصار: الأرقام <bdi dir="ltr">1-{question.options.length}</bdi>
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** The fact a reveal teaches: «وزير الطاقة», «محافظ حلب», or the advisor's title. */
function describe(question: Question): string {
  const { kind, answer } = question.official;
  if (kind === 'minister') return `وزارة ${answer}`;
  if (kind === 'governor') return `محافظ ${answer}`;
  return answer;
}

// ---------------------------------------------------------------------------

function Results({
  summary,
  mode,
  best,
  improved,
  onReplay,
  onMenu,
}: {
  summary: Summary;
  mode: Mode;
  best: number;
  improved: boolean;
  onReplay: () => void;
  onMenu: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const shareText = buildShareText(summary, SHARE_URL);

  const share = async () => {
    const outcome = await shareOrCopy({ title: 'وجوه الدولة', text: shareText });
    if (outcome === 'copied') notify.copy('نُسخت النتيجة، الصقها حيث تريد');
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card className="overflow-hidden">
        <div className="space-y-2 bg-primary/10 px-5 py-6 text-center">
          <p dir="ltr" className="text-4xl font-extrabold tracking-tight text-foreground">
            {summary.correct}
            <span className="text-xl font-bold text-muted-foreground">/{summary.total}</span>
          </p>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-2xl font-extrabold text-foreground focus:outline-none"
          >
            {summary.rank.title}
          </h2>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">{summary.rank.subtitle}</p>
          <p className="text-sm text-muted-foreground">
            أطول سلسلة إجابات صحيحة: <bdi dir="ltr" className="font-bold text-foreground">{summary.bestStreak}</bdi>
            {mode === 'full' && (
              <>
                {' · '}
                {improved ? 'رقم قياسي جديد على جهازك!' : (
                  <>
                    أفضل نتيجة: <bdi dir="ltr" className="font-bold text-foreground">{best}%</bdi>
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <CardContent className="space-y-2 p-5">
          <Button type="button" size="lg" className="w-full gap-2 font-bold" onClick={share}>
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>شارك نتيجتك</span>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              onClick={() => void copyText(shareText, { successMessage: 'نُسخت النتيجة' })}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>نسخ النتيجة</span>
            </Button>
            <Button type="button" variant="secondary" className="gap-2" onClick={onReplay}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>العب مجدداً</span>
            </Button>
          </div>
          <Button type="button" variant="ghost" className="w-full gap-2" onClick={onMenu}>
            <ListRestart className="h-4 w-4" aria-hidden="true" />
            <span>كل الجولات</span>
          </Button>
        </CardContent>
      </Card>

      <section aria-labelledby="officials-vs-tweet" className="space-y-2">
        <h2 id="officials-vs-tweet" className="text-sm font-bold text-foreground">
          نتيجتك مقارنة بالتغريدة
        </h2>
        <ul className="space-y-2">
          {summary.rounds.map((r) => {
            const you = Math.round(r.share * 100);
            const tweet = Math.round(r.round.benchmark * 100);
            return (
              <li key={r.round.key}>
                <Card>
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-foreground">{r.round.title}</span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs font-bold',
                          r.verdict === 'better' && 'bg-success/15 text-success',
                          r.verdict === 'same' && 'bg-muted text-muted-foreground',
                          r.verdict === 'worse' && 'bg-destructive/15 text-destructive',
                        )}
                      >
                        {VERDICT_LABELS[r.verdict]}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">«{r.round.tweet}»</p>
                    <Bar label="أنت" value={you} detail={`${r.correct}/${r.total}`} tone="bg-primary" />
                    <Bar label="التغريدة" value={tweet} detail={`${tweet}%`} tone="bg-muted-foreground/50" />
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
        <p className="text-xs leading-relaxed text-muted-foreground">
          نسب التغريدة تقديرنا لما كتبته بالكلمات، وليست رقماً قالته.
        </p>
      </section>

      {summary.missed.length > 0 && (
        <section aria-labelledby="officials-missed" className="space-y-2">
          <h2 id="officials-missed" className="text-sm font-bold text-foreground">
            وجوه فاتتك
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {dedupeMissed(summary.missed).map(({ question }) => (
              <li key={question.id}>
                <Link
                  href={`/govtcvs/${question.official.id}`}
                  className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-2.5 no-underline transition-colors hover:border-primary/60"
                >
                  <img
                    src={portraitSrc(question.official.portrait, MEDIA_BASE)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover object-top"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-foreground">{question.official.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{describe(question)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function dedupeMissed(missed: AnswerRecord[]): AnswerRecord[] {
  const seen = new Set<string>();
  return missed.filter((r) => {
    if (seen.has(r.question.official.id)) return false;
    seen.add(r.question.official.id);
    return true;
  });
}

function Bar({ label, value, detail, tone }: { label: string; value: number; detail: string; tone: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${value}%` }} />
      </div>
      <bdi dir="ltr" className="w-10 shrink-0 text-end font-bold text-foreground">
        {detail}
      </bdi>
    </div>
  );
}

// ---------------------------------------------------------------------------

export default function Officials(pool: OfficialsProps) {
  const [phase, setPhase] = useState<Phase>('menu');
  const [mode, setMode] = useState<Mode>('full');
  const [deck, setDeck] = useState<Question[]>([]);
  const [run, setRun] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [best, setBest] = useState(0);
  const [improved, setImproved] = useState(false);
  // Faces whose portrait failed this visit; dealing them again would only ask
  // the player to skip them again.
  const failedIds = useRef<Set<string>>(new Set());

  // The record lives in localStorage, so read it after hydration.
  useEffect(() => setBest(readRecord('officials')), []);

  const start = useCallback(
    (next: Mode) => {
      const usable = { ...pool, officials: pool.officials.filter((o) => !failedIds.current.has(o.id)) };
      const dealt = buildDeck(usable, Math.random, next === 'full' ? undefined : next);
      if (dealt.length === 0) return;
      setMode(next);
      setDeck(dealt);
      setRun((n) => n + 1);
      setSummary(null);
      setPhase('play');
    },
    [pool],
  );

  const finish = useCallback(
    (records: AnswerRecord[]) => {
      const result = summarize(records);
      if (mode === 'full' && result.total > 0) {
        const outcome = recordResult('officials', result.percentage, 'higher');
        setBest(outcome.record);
        setImproved(outcome.improved);
      } else {
        setImproved(false);
      }
      setSummary(result);
      setPhase('done');
    },
    [mode],
  );

  if (phase === 'play') {
    return (
      <Play
        key={run}
        deck={deck}
        mode={mode}
        onFinish={finish}
        onQuit={() => setPhase('menu')}
        onImageFailed={(id) => failedIds.current.add(id)}
      />
    );
  }
  if (phase === 'done' && summary) {
    return (
      <Results
        summary={summary}
        mode={mode}
        best={best}
        improved={improved}
        onReplay={() => start(mode)}
        onMenu={() => setPhase('menu')}
      />
    );
  }
  return <Menu pool={pool} best={best} onStart={start} />;
}

export function OfficialsRules() {
  return (
    <>
      <p>
        تظهر صورة مسؤول سوري حالي، وتختار الإجابة من الخيارات. التحدي الكامل أربع جولات مستوحاة من تغريدة عن
        صور اجتماع الحكومة:
      </p>
      <ul className="list-disc space-y-1 ps-5">
        <li>
          <strong>الوزراء ومناصبهم:</strong> لأيّ وزارة هذا الوجه؟
        </li>
        <li>
          <strong>المحافظون ومحافظاتهم:</strong> محافظ أيّ محافظة؟
        </li>
        <li>
          <strong>وزير أم محافظ أم مستشار؟</strong> ميّز منصب الوجه.
        </li>
        <li>
          <strong>الأسماء:</strong> لمن هذا الوجه؟
        </li>
      </ul>
      <p>
        كل إجابة صحيحة بنقطة، وبعد كل سؤال تظهر الإجابة لتتعلّم. إن لم تُحمَّل صورة يمكنك تخطّيها دون أن تُحسب
        عليك. على الحاسوب اختر بالأرقام 1 إلى 4.
      </p>
      <p>
        في النهاية تُقارن نتيجتك في كل جولة بما كتبته التغريدة، ويُحفظ أفضل رقم لك في التحدي الكامل على جهازك
        فقط.
      </p>
      <p>
        الوجوه والمناصب من قسم السير الذاتية للمسؤولين، وتتحدّث تلقائياً مع كل تعيين جديد.
      </p>
    </>
  );
}
