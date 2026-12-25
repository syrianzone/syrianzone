import React, { useRef, useState } from 'react';
import { notify } from '@/Lib/notify';
import { copyText } from '@/Lib/copy';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import PrioritiesShareCard from './_components/PrioritiesShareCard';
import TwoPlansShareCard from './_components/TwoPlansShareCard';

// recharts draws nothing on the server (ResponsiveContainer has no size there)
// and is the page's heaviest dependency, so the radar loads on demand inside
// its fixed-height box.
const PrioritiesRadar = React.lazy(() => import('./_components/PrioritiesRadar'));
import {
  RotateCcw,
  Share2,
  Copy,
  ImageDown,
  Link as LinkIcon,
  SlidersHorizontal,
  GitFork,
  Info,
  AlertCircle,
  CheckCircle2,
  Plus,
  Undo2
} from 'lucide-react';
import { Instagram } from '@/Components/ui/icons';

import { Card } from "@/Components/ui/card";
import { Button } from "@/Components/ui/button";

import { INITIAL_TOPICS, COMPARISONS, MAX_SUBFILES_CHECKED } from './data';
import { agreement, encodePlan, isComplete, needs, personaOf, pointsOf, remaining, stepped, tangle, toggledSubFile, withPoints } from './_lib/plan';
import { tileColor } from './_lib/tiles';
import { usePlan } from './_lib/usePlan';
import { shareStateUrl } from './shareState';
import PointsCounter from './_components/PointsCounter';
import TopicCard from './_components/TopicCard';
import { TOPIC_ICONS } from './_components/topicIcons';
import './_components/priorities.css';

const SPENT_WARNING = 'لقد استنفدت نقاطك المتاحة. لزيادة نقاط هذا الملف، يرجى تقليل نقاط ملف آخر أولاً.';
const SENDER_TITLE = 'أولويات من أرسل لك الرابط';

export default function PrioritiesApp() {
  const { plan, shared, viewingShared, canRestore, change, reset, restore, startOwn } = usePlan();
  const [comparisonKey, setComparisonKey] = useState('average');
  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);
  const [pictureOfBoth, setPictureOfBoth] = useState(false);
  const planHeading = useRef<HTMLHeadingElement>(null);

  const topics = INITIAL_TOPICS.map((topic) => ({ ...topic, points: pointsOf(plan, topic.id) }));
  const isBalanced = isComplete(plan);
  const persona = personaOf(plan);
  const PersonaIcon = persona && TOPIC_ICONS[persona.id];
  const complexity = tangle(plan);
  const complexityColor = complexity.value >= 70 ? 'text-destructive' : complexity.value >= 35 ? 'text-warning' : 'text-success';
  const chosen = needs(plan);

  const comparisons = shared && !viewingShared
    ? { shared: { title: SENDER_TITLE, points: shared.points }, ...COMPARISONS }
    : COMPARISONS;
  const comparison = comparisons[comparisonKey];
  const other = { points: comparison.points, subFiles: [] };
  const agreed = isBalanced && isComplete(other) ? agreement(plan, other) : null;
  const currentTitle = viewingShared ? SENDER_TITLE : 'نقاط موازنتك الحالية';
  const chartData = topics.map((topic) => ({
    topic: topic.shortName,
    current: topic.points,
    comparison: comparison.points[topic.id] ?? 0,
  }));

  // One toast, renewed: a slider pushed against the limit reports every pixel.
  const warnSpent = () => notify.warning(SPENT_WARNING, { id: 'sz-priorities-spent' });

  const setPoints = (id: string, value: number) => {
    if (value > pointsOf(plan, id) + remaining(plan)) warnSpent();
    change((current) => withPoints(current, id, value));
  };

  const stepPoints = (id: string, direction: 1 | -1) => {
    if (direction === 1 && isBalanced) warnSpent();
    else change((current) => stepped(current, id, direction));
  };

  const toggleSubFile = (id: string) => {
    if (toggledSubFile(plan, id) === plan) {
      notify.warning(`⚠️ اخترت ${MAX_SUBFILES_CHECKED} ملفات فرعية، وهو الحد الأقصى. ألغِ أحدها أولاً لضمان التركيز.`);
      return;
    }
    change((current) => toggledSubFile(current, id));
  };

  // The button goes once pressed: focus stays with the result it changed.
  const addMissing = (id: string, button: HTMLButtonElement) => {
    if (chosen.length < MAX_SUBFILES_CHECKED) button.closest<HTMLElement>('[tabindex="-1"]')?.focus();
    toggleSubFile(id);
  };

  const startOwnPlan = () => {
    startOwn();
    setComparisonKey('shared');
    planHeading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  };

  const shareUrl = () => shareStateUrl(window.location, encodePlan(plan));

  const handleCopyText = () => {
    if (!isBalanced) {
      notify.warning("⚠️ يرجى إتمام موازنة الـ 100 نقطة كاملة قبل النسخ!");
      return;
    }

    const personaName = persona?.title || "";
    let textToCopy = `🇸🇾 *بروفايل أولوياتي التوافقية لمستقبل سوريا ما بعد التحرير* 🇸🇾\n`;
    textToCopy += `لقد قمت بموازنة الـ 100 نقطة اهتمام، وحصلت على بروفايل: *"${personaName}"*\n\n`;
    textToCopy += `💡 *ترتيب الأولويات الثلاث الكبرى لدي:* \n`;

    const sortedTopics = topics.filter((t) => t.points > 0).toSorted((a, b) => b.points - a.points);
    sortedTopics.slice(0, 3).forEach((t, i) => {
      textToCopy += `${i + 1}. ${t.emoji} ${t.name}: %${t.points} \n`;
    });

    if (chosen.length > 0) {
      textToCopy += `\n🎯 *الملفات الفرعية الأكثر إلحاحاً في خطتي:* \n`;
      chosen.forEach(({ sub }) => {
        textToCopy += ` - ${sub.name}\n`;
      });
    }

    textToCopy += `\n📊 *مقياس تداخل وتعقيد رؤيتي التخطيطية:* ${complexity.label}\n`;
    textToCopy += `\n🔗 قم بموازنة أولوياتك وفك شفرة تداخل الملفات السيادية والتنموية معنا:\n${shareUrl()}`;

    void copyText(textToCopy, {
      successMessage: "✅ تم نسخ النص الإحصائي بنجاح! يمكنك الآن لصقه ومشاركته فوراً على مجموعات فيسبوك أو تيليغرام لنشر النقاش العقلاني.",
      failureMessage: "⚠️ فشل في نسخ النص.",
    });
  };

  const handleCopyLink = () => {
    if (!isBalanced) {
      notify.warning("⚠️ يرجى توزيع الـ 100 نقطة كاملة أولاً لنسخ رابطك!");
      return;
    }

    void copyText(shareUrl(), {
      successMessage: "🔗 تم نسخ رابط بروفايلك بنجاح! من يفتحه يرى اختياراتك ويقارنها باختياراته.",
      failureMessage: "⚠️ فشل في نسخ الرابط.",
    });
  };

  const openStoryModal = (ofBoth = false) => {
    if (!isBalanced) {
      notify.warning("⚠️ الرجاء موازنة الـ 100 نقطة كاملة أولاً لتتمكن من إنشاء بطاقة قصة إنستغرام جميلة ومكتملة!");
      return;
    }
    setPictureOfBoth(ofBoth);
    setIsStoryModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <p role="status" className="sr-only">النقاط المتبقية: {remaining(plan)}</p>

      {viewingShared && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border border-border p-4 sm:px-6">
          <p className="font-bold text-foreground">هذه أولويات من أرسل لك الرابط.</p>
          <Button size="lg" className="w-full font-bold sm:w-auto" onClick={startOwnPlan}>رتّب أولوياتك وقارن</Button>
        </Card>
      )}

      <div className="relative overflow-hidden bg-card text-card-foreground border border-border p-4 sm:p-6 rounded-2xl shadow-sm transition-all duration-300">
        <div className="absolute top-0 start-0 w-32 h-32 bg-primary/5 rounded-full -ms-16 -mt-16 -z-10 opacity-60"></div>
        <div className="absolute bottom-0 end-0 w-48 h-48 bg-muted/20 rounded-full -me-24 -mb-24 -z-10 opacity-60"></div>

        <div className="max-w-4xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-muted rounded-lg text-xs font-bold mb-3">
            <GitFork className="w-4 h-4 text-primary" />
            نظام التخطيط المتكامل
          </div>
          <h2 className="text-lg md:text-2xl font-extrabold mb-2 text-foreground text-balance">أثر القرارات المتداخلة ومحدودية الموارد</h2>
          <p className="text-muted-foreground leading-relaxed text-sm md:text-base">
            في مرحلة ما بعد التحرير، ليست الصعوبة في سرد الاحتياجات بل في فهم أن <span className="font-bold text-foreground">كل خيار تصنعه له متطلبات مسبقة وتبعات معقدة</span>.
            وزع <span className="bg-primary/10 text-primary font-bold px-1.5 py-0.5 rounded">100 نقطة تركيز</span> على الملفات الكبرى، ثم حدد <span className="bg-muted text-foreground font-bold px-1.5 py-0.5 rounded">الملفات الفرعية الأكثر إلحاحاً</span> لترى كيف تتداخل القرارات والضغوطات السيادية والتنموية معاً.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

        <Card className="lg:col-span-7 bg-card text-card-foreground border-border border shadow-sm p-4 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-4 mb-4 lg:mb-6 border-b border-border">
            <div>
              <h3 ref={planHeading} tabIndex={-1} className="font-bold text-lg text-foreground flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-primary" />
                1. حدد نقاط الاهتمام والتفاصيل
              </h3>
              <p className="text-sm text-muted-foreground mt-1">وزّع النقاط بحكمة واكتشف الملفات المتشعبة بداخلها</p>
            </div>

            <PointsCounter plan={plan} className="hidden shrink-0 bg-muted/45 lg:flex" />
          </div>

          {/* On a phone the count and, once it is spent, the way to the picture stay in sight. */}
          <PointsCounter plan={plan} className="sticky top-[calc(var(--sz-navbar-h)+0.5rem)] z-20 mb-4 flex border border-border bg-card/95 shadow-sm backdrop-blur lg:hidden">
            {isBalanced && !viewingShared && (
              <Button size="lg" className="flex-1 font-bold" onClick={() => openStoryModal()}>
                <ImageDown aria-hidden="true" />
                احفظ الصورة
              </Button>
            )}
          </PointsCounter>

          <div className="space-y-3">
            {topics.map((topic) => (
              <TopicCard
                key={topic.id}
                topic={topic}
                selected={plan.subFiles}
                readOnly={viewingShared}
                onStep={(direction) => stepPoints(topic.id, direction)}
                onPoints={(value) => setPoints(topic.id, value)}
                onToggleSubFile={toggleSubFile}
              />
            ))}
          </div>

          <div className="mt-6 pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            {!viewingShared && (
              <Button variant="outline" onClick={canRestore ? restore : reset} className="font-semibold">
                {canRestore ? <Undo2 aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                {canRestore ? 'تراجع عن إعادة التعيين' : 'إعادة تعيين كافة النقاط والخيارات'}
              </Button>
            )}
            <span className="text-sm text-muted-foreground flex items-center gap-1.5">
              <Info className="w-4 h-4 text-primary" />
              الحد الأقصى للملفات الفرعية المحددة هو {MAX_SUBFILES_CHECKED} لضمان التركيز
            </span>
          </div>
        </Card>

        <div className="lg:col-span-5 lg:sticky lg:top-[calc(var(--sz-navbar-h)+1rem)] space-y-6">

          <Card className="bg-card text-card-foreground border-border border shadow-sm p-4 sm:p-6">
            <div className="mb-4">
              <h3 className="font-bold text-lg text-foreground flex items-center gap-2">
                <GitFork className="w-5 h-5 text-primary" />
                2. خريطة الترابط والتعقيد الانتقالي
              </h3>
              <p className="text-sm text-muted-foreground mt-1">تتبع كيف تؤثر خياراتك الفرعية على الملفات السيادية والأمنية الأخرى</p>
            </div>

            <div className="mb-4 border-t border-border/60 pt-4">
              <p id="priorities-comparison-label" className="text-sm font-bold text-foreground block mb-2">{viewingShared ? 'مقارنة هذه الأولويات مع:' : 'مقارنة بروفايلك الخاص مع:'}</p>
              <div role="group" aria-labelledby="priorities-comparison-label" className="grid grid-cols-2 gap-1 p-1 bg-muted/50 rounded-xl text-[13px] leading-snug font-medium">
                {Object.entries(comparisons).map(([key, comp]) => {
                  const isActive = comparisonKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setComparisonKey(key)}
                      className={`min-h-11 rounded-lg px-2 py-1.5 text-center text-balance transition-colors ${key === 'shared' ? 'col-span-2' : ''} ${isActive
                        ? 'bg-card text-foreground shadow-xs font-bold'
                        : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                      {comp.title}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sr-only"><table>
              <caption>مقارنة {currentTitle} مع {comparison.title}</caption>
              <thead>
                <tr>
                  <th scope="col">الملف</th>
                  <th scope="col">{currentTitle}</th>
                  <th scope="col">{comparison.title}</th>
                </tr>
              </thead>
              <tbody>
                {chartData.map(row => (
                  <tr key={row.topic}>
                    <th scope="row">{row.topic}</th>
                    <td>{row.current}%</td>
                    <td>{row.comparison}%</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <div aria-hidden="true" className="relative w-full h-[320px] bg-muted/35 rounded-xl py-3 sm:px-3 mb-4">
              <React.Suspense fallback={null}>
                <PrioritiesRadar
                  data={chartData}
                  currentTitle={currentTitle}
                  comparisonTitle={comparison.title}
                />
              </React.Suspense>
            </div>

            {agreed !== null && (
              <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="flex items-baseline gap-2 text-sm font-bold text-foreground">
                  نسبة التطابق <span dir="ltr" className="sz-display text-2xl leading-none tabular-nums">{agreed}%</span>
                </p>
                {comparisonKey === 'shared' && (
                  <Button variant="outline" size="lg" className="grow font-bold" onClick={() => openStoryModal(true)}>
                    <ImageDown aria-hidden="true" />
                    احفظ أولوياتكما في صورة
                  </Button>
                )}
              </div>
            )}

            <div className="p-4 bg-muted/35 rounded-xl flex items-start gap-3.5 mb-4">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center flex-shrink-0 p-2.5" style={persona ? { color: tileColor(persona.id) } : undefined}>
                {PersonaIcon ? <PersonaIcon className="w-full h-full" aria-hidden="true" /> : <span className="text-xl" aria-hidden="true">🤔</span>}
              </div>
              <div>
                <span className="text-[13px] font-semibold text-muted-foreground">
                  {persona ? persona.tag : 'بانتظار توزيع النقاط'}
                </span>
                <h4 className="font-bold text-foreground mt-0.5 text-lg leading-snug text-balance">
                  {persona ? persona.title : 'لم تحدد أولوياتك الكبرى بعد'}
                </h4>
                <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
                  {persona ? persona.desc : 'قم بتوزيع نقاط الاهتمام الـ 100 بالكامل واختيار ملفاتك الفرعية للحصول على تصنيفك التوافقي الدقيق.'}
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-muted/35 rounded-xl mb-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 mb-1.5">
                <span className="text-sm font-bold text-foreground">مقياس تداخل وتعقيد رؤيتك:</span>
                <span className={`text-sm font-bold ${chosen.length > 0 ? complexityColor : 'text-muted-foreground'}`}>{complexity.label}</span>
              </div>
              <div className="w-full bg-border h-2.5 rounded-full overflow-hidden mb-1">
                <div
                  className="bg-primary h-full transition-all duration-300"
                  style={{ width: `${complexity.value}%` }}
                ></div>
              </div>
              <p className="text-[13px] text-muted-foreground leading-relaxed mt-1.5">
                {complexity.explanation}
              </p>
            </div>

            <div className="space-y-3">
              {chosen.length === 0 ? (
                <div className="text-center py-4 text-muted-foreground text-sm leading-relaxed">
                  قم باختيار "الملفات الفرعية الأكثر إلحاحاً" داخل المحاور لتفعيل خريطة الترابط وفك التشابك السوري.
                </div>
              ) : (
                chosen.map((need) => {
                  const isFulfilled = need.missing.length === 0;
                  const Icon = TOPIC_ICONS[need.topic.id];
                  return (
                    <div key={need.sub.id} className="p-3.5 bg-muted/35 rounded-xl transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-bold text-foreground flex items-start gap-2">
                          <Icon className="w-4 h-4 mt-0.5 shrink-0" style={{ color: tileColor(need.topic.id) }} aria-hidden="true" />
                          {need.sub.name}
                        </span>
                        <span className="shrink-0 text-xs bg-muted text-muted-foreground font-bold px-2 py-0.5 rounded-full">
                          {need.topic.shortName}
                        </span>
                      </div>

                      {need.dependent && (
                        <div tabIndex={-1} className={`mt-2.5 p-3 rounded-lg text-[13px] leading-relaxed text-foreground ${isFulfilled ? 'bg-success/10' : 'bg-warning/10'}`}>
                          <span className="font-bold flex items-center gap-1.5 mb-1">
                            {isFulfilled ? (
                              <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="w-4 h-4 text-warning flex-shrink-0" aria-hidden="true" />
                            )}
                            {isFulfilled ? 'تكامل مثالي واستيفاء العلاقة:' : 'عقبة وعلاقة حرجة غير مستوفاة:'}
                          </span>
                          {isFulfilled ? 'خيارك منسجم ومدروس، المتطلبات المتبادلة للتطبيق جاهزة تقنياً وأمنياً.' : need.warning}

                          {!isFulfilled && (
                            <div className="mt-2.5 flex gap-2 items-center flex-wrap">
                              <span className="font-bold text-muted-foreground">يتطلب تفعيل:</span>
                              {need.missing.map((sub) => viewingShared ? (
                                <span key={sub.id} className="bg-warning/15 font-bold px-2 py-1 rounded">{sub.name}</span>
                              ) : (
                                <Button key={sub.id} variant="outline" size="sm" className="h-auto min-h-10 whitespace-normal py-1.5 text-start text-[13px]"
                                  aria-label={`أضف ${sub.name}`} onClick={(event) => addMissing(sub.id, event.currentTarget)}>
                                  <Plus aria-hidden="true" />
                                  {sub.name}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {!viewingShared && <div className="border-t border-border/60 pt-5 mt-5">
              <div className="mb-4">
                <h3 className="font-bold text-lg text-foreground flex items-center gap-2">
                  <Share2 className="w-5 h-5 text-primary" />
                  3. تصدير البطاقة ومشاركة الرؤية
                </h3>
                <p className="text-sm text-muted-foreground mt-1">انشر بروفايلك الفريد بصورة مخصصة كستوري إنستغرام أو انسخ الرابط</p>
              </div>

              <div className="space-y-2">
                <Button
                  onClick={() => openStoryModal()}
                  className="w-full font-bold text-sm sm:text-base h-auto min-h-12 whitespace-normal px-3 py-2 shadow-md shadow-primary/10"
                >
                  <Instagram className="w-5 h-5" />
                  تصميم وتنزيل صورة لـ ستوري إنستغرام / سناب
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={handleCopyText}
                    variant="secondary"
                    className="w-full font-bold text-[13px] sm:text-sm h-auto min-h-11 whitespace-normal px-3 py-2"
                  >
                    <Copy className="w-4 h-4" />
                    نسخ ملخص الأولويات للنشر
                  </Button>

                  <Button
                    onClick={handleCopyLink}
                    variant="outline"
                    className="w-full font-bold text-[13px] sm:text-sm h-auto min-h-11 whitespace-normal px-3 py-2"
                  >
                    <LinkIcon className="w-4 h-4" />
                    نسخ رابط البروفايل الذكي
                  </Button>
                </div>
              </div>
            </div>}
          </Card>

        </div>
      </div>

      <ShareImageDialog
        open={isStoryModalOpen}
        onOpenChange={setIsStoryModalOpen}
        title="مشاركة بطاقة الأولويات"
        description="معاينة بطاقة أولوياتك الوطنية بصيغة قصة أو منشور."
        filename={`syrian-priorities-${Date.now()}.png`}
        shareTitle={persona?.title ?? 'أولوياتي لمستقبل سوريا'}
        shareText={isStoryModalOpen ? `${pictureOfBoth ? `اتفقنا على ${agreed}% في أولوياتنا لسوريا` : `أولوياتي لسوريا: ${persona?.title}`}\nرتّب أولوياتك وقارنها بأولوياتي:\n${shareUrl()}` : undefined}
        allowPostOnX
        allowFormatToggle
        defaultFormat="story"
        renderCard={({ themeId, format, cardRef }) => pictureOfBoth ? (
          <TwoPlansShareCard ref={cardRef} mine={plan} theirs={other} themeId={themeId} format={format} />
        ) : (
          <PrioritiesShareCard ref={cardRef} plan={plan} themeId={themeId} format={format} />
        )}
      />
    </div>
  );
}
