import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  EyeOff,
  Globe2,
  Lightbulb,
  Link2,
  Map as MapIcon,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Waves,
  XCircle,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import { Label } from '@/Components/ui/label';
import { Switch } from '@/Components/ui/switch';
import { cn } from '@/Lib/utils';
import { DIFFICULTY_CONFIG, DIFFICULTY_LIST } from '../../_lib/jisr/engine';
import { ENTITY_BY_ID, START_ID, TARGETS, getTargetsForDifficulty } from '../../_lib/jisr/graph';
import type { Difficulty, JisrPrefs, JisrStats, MapMode, RoundState } from '../../_lib/jisr/types';
import CountryFlag from './CountryFlag';

const TOTAL_TARGETS = Object.keys(TARGETS).length;

interface JisrLobbyProps {
  selectedDifficulty: Difficulty;
  onStartRound: (difficulty: Difficulty) => void;
  savedActiveRound: RoundState | null;
  onResumeRound: () => void;
  stats: JisrStats;
  prefs: JisrPrefs;
  onMapModeChange: (mode: MapMode) => void;
  onColorBlindChange: (enabled: boolean) => void;
}

export default function JisrLobby({
  selectedDifficulty,
  onStartRound,
  savedActiveRound,
  onResumeRound,
  stats,
  prefs,
  onMapModeChange,
  onColorBlindChange,
}: JisrLobbyProps) {
  const [difficultyModalOpen, setDifficultyModalOpen] = useState(false);
  const difficultyOpenerRef = useRef<HTMLButtonElement>(null);

  const resumeTarget = savedActiveRound ? ENTITY_BY_ID.get(savedActiveRound.targetId) : null;
  const explorationPct = Math.min(100, Math.round((stats.reachedTargets.length / TOTAL_TARGETS) * 100));

  const handleChooseDifficulty = (diff: Difficulty) => {
    setDifficultyModalOpen(false);
    onStartRound(diff);
  };

  return (
    <div className="space-y-6 pb-8">
      <section
        aria-label="ترحيب لعبة جسر"
        className="relative overflow-hidden rounded-3xl border border-border/80 bg-card p-6 shadow-sm sm:p-8"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 600 180"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 w-full opacity-[0.07] text-primary"
          preserveAspectRatio="none"
        >
          <path
            d="M0 150 Q150 25 300 150 T600 150"
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            strokeDasharray="10 10"
          />
          <path
            d="M0 168 Q150 68 300 168 T600 168"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
          />
        </svg>

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <h2 className="sz-display text-2xl font-extrabold text-foreground sm:text-3xl">
              مدّ جسراً من سوريا إلى أي دولة في العالم
            </h2>

            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              انطلق دائماً من <strong>سوريا</strong> وابنِ مساراً جغرافياً متصلاً نحو الوجهة المستهدفة
              عبر الحدود البرية والمعابر البحرية المعتمدة. كلما كان جسرك أقصر وأدق، حصدت نقاطاً أعلى.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs font-bold text-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 py-1.5">
                <CountryFlag code={START_ID} size="sm" />
                <span>سوريا</span>
              </span>
              <svg
                aria-hidden="true"
                width="30"
                height="14"
                viewBox="0 0 30 14"
                fill="none"
                className="shrink-0 text-primary"
              >
                <path
                  d="M28 7H2M8 2L2 7L8 12"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-3 py-1.5 text-primary">
                <Waves className="h-3.5 w-3.5" aria-hidden="true" />
                <span>حدود برية ومعابر بحرية</span>
              </span>
              <svg
                aria-hidden="true"
                width="30"
                height="14"
                viewBox="0 0 30 14"
                fill="none"
                className="shrink-0 text-primary"
              >
                <path
                  d="M28 7H2M8 2L2 7L8 12"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 py-1.5">
                <Globe2 className="h-3.5 w-3.5 text-info" aria-hidden="true" />
                <span>الوجهة المستهدفة</span>
              </span>
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-col gap-2.5 lg:w-72">
            {savedActiveRound && !savedActiveRound.won && !savedActiveRound.gaveUp && resumeTarget && (
              <div className="rounded-2xl border border-primary/35 bg-primary/5 p-3.5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-bold text-primary">جولة قيد التقدم</span>
                  <span className="rounded-md bg-card px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                    {DIFFICULTY_CONFIG[savedActiveRound.difficulty].labelAr}
                  </span>
                </div>
                <div className="mb-3 flex items-center gap-2 text-sm font-extrabold text-foreground">
                  <CountryFlag code={START_ID} size="sm" />
                  <span>سوريا</span>
                  <ArrowLeft className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <CountryFlag code={resumeTarget.id} size="sm" />
                  <span className="truncate">{resumeTarget.nameAr}</span>
                </div>
                <Button
                  type="button"
                  onClick={onResumeRound}
                  className="w-full gap-2 font-bold"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  متابعة الجولة (<span dir="ltr">{savedActiveRound.guesses.length}</span> تخمينات)
                </Button>
              </div>
            )}

            <Button
              ref={difficultyOpenerRef}
              type="button"
              size="lg"
              variant={savedActiveRound && !savedActiveRound.won && !savedActiveRound.gaveUp ? 'outline' : 'default'}
              onClick={() => setDifficultyModalOpen(true)}
              className="h-12 w-full gap-2 rounded-2xl text-sm font-extrabold shadow-xs"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>ابدأ اللعب</span>
            </Button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Until there is a bridge to count, a phone shows how to play first. */}
        <section
          aria-label="إحصائياتك في جسر"
          className={cn(
            'flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs lg:col-span-5',
            stats.roundsCompleted === 0 && 'max-lg:order-last',
          )}
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-base font-extrabold text-foreground">إحصائياتك</h2>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-border bg-muted/35 p-3">
                <div className="text-[11px] text-muted-foreground">إجمالي النقاط</div>
                <div dir="ltr" className="mt-1 text-xl font-extrabold tabular-nums text-primary">
                  {stats.totalPoints.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/35 p-3">
                <div className="text-[11px] text-muted-foreground">الجولات</div>
                <div dir="ltr" className="mt-1 text-xl font-extrabold tabular-nums text-foreground">
                  {stats.roundsCompleted}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/35 p-3">
                <div className="text-[11px] text-muted-foreground">جسور مثالية</div>
                <div dir="ltr" className="mt-1 text-xl font-extrabold tabular-nums text-success">
                  {stats.perfectBridges}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-background/60 p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span className="text-foreground">استكشاف العالم من سوريا</span>
                <span dir="ltr" className="tabular-nums text-primary">
                  {stats.reachedTargets.length} / {TOTAL_TARGETS} ({explorationPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${explorationPct}%` }}
                />
              </div>
            </div>

            {stats.recentHistory.length > 0 ? (
              <div className="space-y-2">
                <div className="text-xs font-bold text-muted-foreground">أحدث الجولات المكتملة</div>
                <ul className="space-y-1.5">
                  {stats.recentHistory.slice(0, 4).map((item) => {
                    const ent = ENTITY_BY_ID.get(item.targetId);
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/25 px-3 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-bold">
                          <CountryFlag code={item.targetId} size="sm" />
                          <span className="truncate">{ent?.nameAr ?? item.targetId}</span>
                          <span className="shrink-0 rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {DIFFICULTY_CONFIG[item.difficulty].labelAr}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                          {item.perfectBridge && (
                            <Trophy className="h-3.5 w-3.5 text-warning" aria-label="جسر مثالي" />
                          )}
                          <span dir="ltr" className="font-extrabold text-foreground">
                            {item.score}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
                لم تُكمل أي جولة بعد — اضغط «ابدأ اللعب» لبناء أول جسر لك!
              </div>
            )}
          </div>

          <div className="space-y-2.5 border-t border-border/70 pt-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <Label htmlFor="lobby-map-3d" className="font-bold text-foreground">
                عرض الخريطة ثلاثي الأبعاد (<span dir="ltr">3D</span>)
              </Label>
              <Switch
                id="lobby-map-3d"
                checked={prefs.mapMode === '3d'}
                onCheckedChange={(checked) => onMapModeChange(checked ? '3d' : '2d')}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <Label htmlFor="lobby-colorblind" className="font-bold text-foreground">
                ألوان مهيأة لعمى الألوان
              </Label>
              <Switch
                id="lobby-colorblind"
                checked={prefs.colorBlindMode}
                onCheckedChange={onColorBlindChange}
              />
            </div>
          </div>
        </section>

        <section
          aria-label="شرح طريقة اللعب"
          className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs lg:col-span-7"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-foreground">كيف تلعب جسر؟</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold text-foreground">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
                  1
                </span>
                <span>خمّن الدول بأي ترتيب</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                اكتب اسم الدولة بالعربية أو الإنجليزية في مربع البحث. لا يُشترط البدء من جيران سوريا
                مباشرة؛ يمكنك بناء أجزاء متفرقة وربطها لاحقاً.
              </p>
            </div>

            <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold text-foreground">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
                  2
                </span>
                <span>اعبر الجسور البحرية</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                الأقواس المضيئة فوق البحر تربط الجزر والقارات المنعزلة وتظهر منذ البداية في كل المستويات.
                يكتمل الجسر البحري وتشتعل أضواؤه عند اكتشاف طرفيه.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-border/70 bg-background/60 p-4">
            <div className="text-xs font-extrabold text-foreground">معاني الألوان وحالة الاتصال</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-2.5 py-2 text-xs">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <div>
                  <div className="font-bold text-foreground">مسار مثالي</div>
                  <div className="text-[11px] text-muted-foreground">أقصر طريق · دون خصم</div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-2 text-xs">
                <Link2 className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <div>
                  <div className="font-bold text-foreground">مسار بديل</div>
                  <div className="text-[11px] text-muted-foreground">طريق معقول · خصم بسيط</div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs">
                <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                <div>
                  <div className="font-bold text-foreground">غير ذي صلة</div>
                  <div className="text-[11px] text-muted-foreground">بعيد أو مسدود · خصم أكبر</div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-border/50 pt-2.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3.5 w-5 rounded-xs border border-success bg-success/80" aria-hidden="true" />
                <span>تعبئة صلبة = مرتبطة بسوريا</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-3.5 w-5 rounded-xs border border-dashed border-warning bg-warning/20"
                  aria-hidden="true"
                />
                <span>تخطيط متقطع = غير مرتبطة بعد</span>
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-3.5 text-xs text-muted-foreground">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="text-foreground">التلميح:</strong> يكشف دولة من المسار المثالي مقابل خصم نقاط.
              يمكنك استخدامه من بداية الجولة.
            </p>
          </div>
        </section>
      </div>

      <Dialog open={difficultyModalOpen} onOpenChange={setDifficultyModalOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            difficultyOpenerRef.current?.focus();
          }}
        >
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>اختر مستوى الصعوبة</DialogTitle>
            <DialogDescription>
              اختر المستوى المناسب لبدء جولة جديدة من سوريا نحو وجهة عشوائية.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {DIFFICULTY_LIST.map((diff) => {
              const cfg = DIFFICULTY_CONFIG[diff];
              const isSelected = selectedDifficulty === diff;
              const poolCount = getTargetsForDifficulty(diff).length;
              const bestScore = stats.bestScoreByDifficulty[diff];
              const completed = stats.completedByDifficulty[diff];

              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => handleChooseDifficulty(diff)}
                  className={cn(
                    'flex w-full flex-col gap-2.5 rounded-2xl border p-4 text-start transition-all hover:border-primary/60 hover:bg-accent/40',
                    isSelected
                      ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/25'
                      : 'border-border bg-card',
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold text-foreground">{cfg.labelAr}</span>
                      <span
                        dir="ltr"
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums',
                          isSelected
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        ×{cfg.multiplier}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-primary">
                      <span dir="ltr" className="tabular-nums">{cfg.baseScore}</span> نقطة
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {cfg.descriptionAr}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-muted/70 px-2 py-0.5">
                        {cfg.hideUndiscovered ? (
                          <>
                            <EyeOff className="h-3 w-3 text-warning" aria-hidden="true" />
                            <span>حدود مخفية</span>
                          </>
                        ) : (
                          <>
                            <MapIcon className="h-3 w-3 text-success" aria-hidden="true" />
                            <span>خريطة ظاهرة</span>
                          </>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-muted/70 px-2 py-0.5">
                        <span dir="ltr" className="tabular-nums">{poolCount}</span>
                        <span>وجهة</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-muted/70 px-2 py-0.5">
                        <Sparkles className="h-3 w-3 text-success" aria-hidden="true" />
                        <span>
                          مثالي <span dir="ltr" className="tabular-nums">+{cfg.perfectBonus}</span>
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="text-foreground">
                        الأفضل:{' '}
                        <strong dir="ltr" className="tabular-nums text-foreground">
                          {bestScore}
                        </strong>
                      </span>
                      <span className="text-foreground">
                        مكتملة:{' '}
                        <strong dir="ltr" className="tabular-nums text-foreground">
                          {completed}
                        </strong>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
