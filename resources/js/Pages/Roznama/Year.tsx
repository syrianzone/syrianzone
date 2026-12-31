import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Node } from '@/Components/brand/Node';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { PageBody, PageHeader } from '@/Components/layout';
import { todayKey } from '@/Domain/settings/prefs';
import MainLayout from '@/Layouts/MainLayout';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import DateForm, { draftForDay, draftFromDate, type DateDraft } from './_components/DateForm';
import DateList from './_components/DateList';
import DayCard from './_components/DayCard';
import PersonalDates from './_components/PersonalDates';
import SharePanel from './_components/SharePanel';
import WheelStage from './_components/WheelStage';
import WheelToolbar from './_components/WheelToolbar';
import {
  CATEGORIES, CATEGORY_IDS, MAX_PERSONAL_DATES, SOURCES, dayOf, personalStarts, viewRange, wheelEvents,
  type CategoryId, type HijriOffset, type PersonalDate, type ViewId,
} from './_lib/yearWheel';
import { angleOf } from './_lib/yearWheelSvg';
import { useWheelZoom } from './_lib/useWheelZoom';
import { useYearWheel } from './_lib/useYearWheel';
import './yearWheel.css';

type TabId = 'all' | 'mine' | 'share';
const TABS: Array<[TabId, string]> = [['all', 'كل التواريخ'], ['mine', 'مواعيدي'], ['share', 'اطبع أو شارك']];

const inRange = (day: number, [from, to]: [number, number]) => day >= from && day <= to;
/** The day to open a period on: today when it is inside, else the first. */
const openingDay = (view: ViewId, today: number) => {
  const range = viewRange(view);
  return inRange(today, range) ? today : range[0];
};

/** Milliseconds until the next midnight in Damascus time (+1s buffer). */
const msUntilDamascusMidnight = () => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Damascus',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date()).map((p) => [p.type, Number(p.value)]),
  );
  const elapsedMs = ((parts.hour % 24) * 3600 + parts.minute * 60 + parts.second) * 1000;
  return Math.max(1000, 86_400_000 - elapsedMs + 1000);
};

export default function RoznamaYear({ serverToday }: { serverToday: { iso: string } }) {
  const [today, setToday] = useState(() => dayOf(serverToday.iso));
  const { state, isShared, update, updateOwn, keepShared, leaveShared } = useYearWheel();
  const [chosen, setChosen] = useState<number | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<CategoryId>>(new Set());
  const [tab, setTab] = useState<TabId>('all');
  const [editing, setEditing] = useState<{ index: number; baseline: string } | null>(null);
  const [form, setForm] = useState<{ key: number; draft: DateDraft; focus: boolean }>(() => ({
    key: 0, draft: draftForDay(openingDay('y', dayOf(serverToday.iso)), 0), focus: false,
  }));

  // Refresh today on mount, tab visibility change, and Damascus midnight rollover.
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => setToday(dayOf(todayKey()));
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        refresh();
        schedule();
      }, msUntilDamascusMidnight());
    };
    refresh();
    schedule();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const range = useMemo(() => viewRange(state.v), [state.v]);
  const [from, to] = range;
  const selected = chosen !== null && inRange(chosen, range) ? chosen : openingDay(state.v, today);

  const events = useMemo(() => wheelEvents(state), [state]);
  // Numbers come from the whole list, so hiding a category leaves the others' alone.
  const visible = useMemo(() => events.filter((e) => !hidden.has(e.category)), [events, hidden]);

  const stageRef = useRef<HTMLDivElement>(null);
  const zoom = useWheelZoom(stageRef, useCallback(() => {
    const angle = angleOf(selected + 0.5, range);
    return { x: 0.5 + 0.38 * Math.sin(angle), y: (550 - 380 * Math.cos(angle)) / 1050 };
  }, [selected, range]));

  const showOnWheel = (day: number) => {
    setChosen(day);
    // On desktop the sticky wheel is already visible beside the list; only scroll on stacked viewports.
    if (window.matchMedia('(min-width: 1024px)').matches) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stageRef.current?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  };
  const changeView = (view: ViewId) => {
    setChosen(selected);
    update({ v: view });
  };
  const goToToday = () => {
    if (!inRange(today, range)) {
      const other: ViewId = state.v === 'y' ? 's' : 'y';
      if (!inRange(today, viewRange(other))) return void notify.info('اليوم خارج الفترتين المعروضتين');
      update({ v: other });
    }
    setChosen(today);
  };
  const toggleCategory = (id: CategoryId) => setHidden((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const openForm = (draft: DateDraft, target: { index: number; baseline: string } | null, focus = true) => {
    setEditing(target);
    setForm((current) => ({ key: current.key + 1, draft, focus }));
  };
  const addHere = () => {
    setTab('mine');
    openForm(draftForDay(selected, state.off), null);
  };
  const save = (date: PersonalDate) => {
    let outcome = 'saved' as 'saved' | 'overLimit' | 'stale';
    updateOwn((current) => {
      if (editing === null) {
        if (current.p.length >= MAX_PERSONAL_DATES) {
          outcome = 'overLimit';
          return current;
        }
        return { ...current, p: [...current.p, date] };
      }
      const directMatch = current.p[editing.index] && JSON.stringify(current.p[editing.index]) === editing.baseline
        ? editing.index
        : current.p.findIndex((p) => JSON.stringify(p) === editing.baseline);
      if (directMatch === -1) {
        outcome = 'stale';
        return current;
      }
      return { ...current, p: current.p.map((p, i) => (i === directMatch ? date : p)) };
    });
    if (outcome === 'overLimit') {
      return void notify.error(`تتسع الدائرة لـ${MAX_PERSONAL_DATES} موعداً. احذف موعداً لتضيف غيره.`);
    }
    if (outcome === 'stale') {
      setEditing(null);
      return void notify.warning('تغيّر هذا الموعد في تبويب آخر. يمكنك حفظ المسودة كموعد جديد.');
    }
    const shown = personalStarts(date, state.off).find((s) => s + date.l > from && s <= to);
    if (shown !== undefined) setChosen(Math.max(from, shown));
    openForm(draftForDay(shown ?? selected, state.off), null, false);
    if (shown === undefined) notify.info('حُفظ الموعد، وهو خارج الفترة المعروضة');
    else notify.success(editing === null ? 'أضيف الموعد إلى الدائرة' : 'حُفظ التعديل');
  };
  const remove = (index: number) => {
    let removed: PersonalDate | undefined;
    updateOwn((current) => {
      if (index < 0 || index >= current.p.length) return current;
      removed = current.p[index];
      return { ...current, p: current.p.filter((_, i) => i !== index) };
    });
    if (!removed) return;
    const restoredDate = removed;
    openForm(draftForDay(selected, state.off), null, false);
    notify.success('حُذف الموعد', {
      duration: 8000,
      action: { label: 'تراجع', onClick: () => undoRef.current(restoredDate, index) },
    });
  };
  // The toast outlives this render: undo restores into the visitor's own wheel,
  // enforces the capacity cap, and shifts any active edit index if needed.
  const undoRef = useRef<(date: PersonalDate, index: number) => void>(() => {});
  useEffect(() => {
    undoRef.current = (date, index) => {
      let restoredAt: number | null = null;
      updateOwn((current) => {
        if (current.p.length >= MAX_PERSONAL_DATES) return current;
        const insertAt = Math.min(index, current.p.length);
        restoredAt = insertAt;
        return { ...current, p: [...current.p.slice(0, insertAt), date, ...current.p.slice(insertAt)] };
      });
      if (restoredAt === null) {
        notify.error(`تتسع الدائرة لـ${MAX_PERSONAL_DATES} موعداً. لم يُستعد الموعد.`);
        return;
      }
      const insertedIndex = restoredAt;
      setEditing((currentEdit) => (
        currentEdit !== null && insertedIndex <= currentEdit.index
          ? { ...currentEdit, index: currentEdit.index + 1 }
          : currentEdit
      ));
    };
  });

  return (
    <MainLayout>
      <PageHeader
        title="دائرة السنة السورية"
        description="العطل والمدارس ورمضان والأعياد وفصول السنة بالتاريخين الميلادي والهجري. اضغط أي يوم، أضف مواعيدك، ثم اطبعها أو شاركها."
        breadcrumbs={[{ label: 'الروزنامة السورية', href: '/roznama' }, { label: 'دائرة السنة' }]}
      />
      <PageBody>
        <div className="yw grid grid-cols-1 gap-8">
          {isShared && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/70 p-4 text-sm text-secondary-foreground">
              <p>تشاهد دائرة شاركها معك شخص آخر. دائرتك المحفوظة لم تتغير.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="h-11" onClick={keepShared}>أضفها إلى دائرتي</Button>
                <Button type="button" variant="outline" className="h-11" onClick={leaveShared}>عد إلى دائرتي</Button>
              </div>
            </div>
          )}

          {/* Split workspace: sticky interactive wheel on desktop start, editorial inspector & tabs on end */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            <div className="grid gap-4 lg:sticky lg:top-20 lg:col-span-7">
              <WheelStage
                stageRef={stageRef} state={state} events={visible} ramadan={!hidden.has('r')}
                selected={selected} today={today} onSelect={setChosen} zoom={zoom}
              />
              <WheelToolbar
                view={state.v} onView={changeView} zoom={zoom} onToday={goToToday}
                onPrevious={selected > from ? () => setChosen(selected - 1) : null}
                onNext={selected < to ? () => setChosen(selected + 1) : null}
              />
            </div>

            <div className="min-w-0 grid gap-6 lg:col-span-5 lg:border-s lg:border-border lg:ps-8">
              <DayCard day={selected} today={today} off={state.off} events={visible} onAdd={isShared ? null : addHere} />

              <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)} dir="rtl">
                <TabsList aria-label="محتوى الدائرة" className="flex h-auto w-full justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
                  {TABS.map(([id, label]) => (
                    <TabsTrigger
                      key={id} value={id}
                      className="min-h-11 flex-1 rounded-none border-b-2 border-transparent bg-transparent px-2 text-[15px] font-bold text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none sm:flex-none sm:px-4"
                    >
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>

                {/* Every panel stays mounted: a half-written date survives a look at another tab. */}
                <TabsContent value="all" forceMount className="mt-0 pt-5 data-[state=inactive]:hidden">
                  <h2 className="sr-only">كل التواريخ</h2>
                  <div role="group" aria-label="إظهار الفئات وإخفاؤها" className="mb-5 flex flex-wrap gap-2">
                    {CATEGORY_IDS.map((id) => {
                      const on = !hidden.has(id);
                      return (
                        <FilterChip
                          key={id}
                          active={on}
                          variant="outline"
                          activeVariant="outline"
                          onClick={() => toggleCategory(id)}
                          className={cn(
                            'min-h-10 gap-2 rounded-full px-3 text-xs font-semibold sm:text-sm',
                            on ? 'border-foreground/30 bg-card text-foreground' : 'border-dashed border-input bg-transparent text-muted-foreground line-through',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn('h-2.5 w-2.5 rounded-full border border-foreground/20', !on && 'opacity-30')}
                            style={{ background: `hsl(var(${CATEGORIES[id].fill}))` }}
                          />
                          {CATEGORIES[id].label}
                        </FilterChip>
                      );
                    })}
                  </div>
                  <DateList events={visible} from={from} off={state.off} onSelect={showOnWheel} />
                </TabsContent>

                <TabsContent value="mine" forceMount className="mt-0 pt-5 data-[state=inactive]:hidden">
                  <h2 className="sr-only">مواعيدي</h2>
                  <div className="grid gap-7">
                    <PersonalDates
                      dates={state.p} off={state.off} from={from} to={to} readOnly={isShared} onSelect={showOnWheel} onDelete={remove}
                      onEdit={(i) => openForm(draftFromDate(state.p[i], selected, state.off), { index: i, baseline: JSON.stringify(state.p[i]) })}
                    />
                    {!isShared && (
                      <div className={cn(state.p.length > 0 && 'border-t border-border pt-6')}>
                        <DateForm
                          key={form.key} initial={form.draft} focusName={form.focus} editing={editing !== null} onSave={save}
                          onCancel={() => openForm(draftForDay(selected, state.off), null, false)}
                        />
                      </div>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="share" forceMount className="mt-0 pt-5 data-[state=inactive]:hidden">
                  <h2 className="sr-only">الطباعة والمشاركة</h2>
                  <SharePanel state={state} />
                </TabsContent>
              </Tabs>
            </div>
          </div>

          {/* Open Al-Madar editorial footer band: notes & sources separated by hairlines */}
          <section aria-label="ملاحظات ومصادر" className="grid grid-cols-1 gap-8 border-t border-border pt-8 lg:grid-cols-12 lg:gap-10">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Node size="xs" />
                <span>تنبيهات التقويم</span>
              </div>
              <SectionHeading as="h2">قبل أن تعتمد عليها</SectionHeading>
              <ul className="max-w-[70ch] list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-muted-foreground">
                <li>التاريخ الهجري حسب تقويم أم القرى. رمضان والعيدان ورأس السنة الهجرية والمولد مواعيد متوقعة تثبت بالرؤية والبلاغات الرسمية.</li>
                <li>عطلة الفطر 3 أيام والأضحى 4 أيام وفق المرسوم 188. قد تمدد البلاغات العطل أو تدمجها.</li>
                <li>نهاية الدوام في 13 أيار من مصدر غير رسمي. لم نجد موعداً معلناً لامتحانات الفصل الثاني ولا للشهادات العامة ولا لبدء العام 2027–2028.</li>
                <li>حدود الفصول الأربعة فلكية: الاعتدالان والانقلابان بتوقيت دمشق.</li>
              </ul>
              <label className="flex flex-wrap items-center gap-3 pt-1 text-sm font-medium text-foreground">
                <span>تعديل الهجري حسب الرؤية</span>
                <select
                  value={state.off} disabled={isShared}
                  onChange={(e) => update({ off: Number(e.target.value) as HijriOffset })}
                  className="h-11 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <option value={-1}>يوم أبكر</option>
                  <option value={0}>أم القرى</option>
                  <option value={1}>يوم أبعد</option>
                </select>
              </label>
            </div>

            <div className="space-y-4 border-t border-border pt-6 lg:col-span-5 lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Node size="xs" />
                <span>المراجع الرسمية</span>
              </div>
              <SectionHeading as="h2">المصادر</SectionHeading>
              <ul className="divide-y divide-border/60 text-sm">
                {SOURCES.map((source) => (
                  <li key={source.url}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-primary underline underline-offset-4 hover:text-primary/80">
                      {source.label}
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </PageBody>
    </MainLayout>
  );
}
