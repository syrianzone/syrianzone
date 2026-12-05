import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Share2, Type } from 'lucide-react';
import { Node } from '@/Components/brand/Node';
import { PageBody, PageHeader } from '@/Components/layout';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { Button } from '@/Components/ui/button';
import { AMAN_CHECKLISTS, getAmanChecklistById } from '@/Domain/aman/checklists';
import { ARABIC_COUNTS, formatArabicCount } from '@/Domain/aman/plural';
import { readChecklistState, writeChecklistState } from '@/Domain/aman/storage';
import { AMAN_SHARE_URLS } from '@/Domain/aman/tracks';
import type { AmanChecklistId } from '@/Domain/aman/types';
import MainLayout from '@/Layouts/MainLayout';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import ChecklistPanel from './_components/checklist/ChecklistPanel';
import { useComfortMode } from './_lib/useComfortMode';

const AmanChecklistShareCard = lazy(() => import('./_components/AmanChecklistShareCard'));

const SHORT_TAB_LABELS: Record<AmanChecklistId, string> = {
  post_sanctions_cleanup: 'ما بعد العقوبات',
  whatsapp_lockdown: 'تحصين واتساب',
  wallet_card_safety: 'شام كاش والبطاقات',
  parents_phone_setup: 'هاتف الوالدين',
};

function getShieldHint(pct: number): string {
  if (pct >= 100) return 'درع كامل — أنهيت جميع خطوات الحماية بنجاح.';
  if (pct >= 60) return 'حماية قوية — بقي القليل للوصول إلى الدرع الكامل.';
  if (pct > 0) return 'تُحفظ خطواتك تلقائياً على جهازك دون الحاجة لتسجيل دخول.';
  return 'خطوات عملية سريعة لتنظيف هاتفك وتحصين واتساب وشام كاش وهاتف العائلة.';
}

interface ChecklistPageProps {
  initialListId?: AmanChecklistId | null;
}

export default function Checklist({ initialListId = null }: ChecklistPageProps) {
  const { comfortMode, toggleComfortMode } = useComfortMode();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<AmanChecklistId>(() =>
    initialListId && getAmanChecklistById(initialListId) ? initialListId : AMAN_CHECKLISTS[0].id,
  );
  const [shareOpen, setShareOpen] = useState(false);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setChecked(readChecklistState());
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const listParam = params.get('list') as AmanChecklistId | null;
      if (listParam && getAmanChecklistById(listParam)) {
        setActiveTab(listParam);
      }
    }
  }, []);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      behavior: 'auto',
    });
  }, [activeTab]);

  const checklistIds = useMemo(() => AMAN_CHECKLISTS.map((list) => list.id), []);

  const handleSelectTab = (nextId: AmanChecklistId) => {
    setActiveTab(nextId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('list', nextId);
      const nextUrl = url.toString();
      if (nextUrl !== window.location.href) {
        window.history.replaceState(null, '', nextUrl);
      }
    }
  };

  const tabs = useTabList<AmanChecklistId>({
    ids: checklistIds,
    active: activeTab,
    onChange: handleSelectTab,
    dir: 'rtl',
  });

  const allItemsTotal = useMemo(
    () => AMAN_CHECKLISTS.reduce((sum, list) => sum + list.items.length, 0),
    [],
  );

  const checkedTotal = useMemo(
    () =>
      AMAN_CHECKLISTS.reduce(
        (sum, list) => sum + list.items.filter((item) => Boolean(checked[item.id])).length,
        0,
      ),
    [checked],
  );

  const overallPct = allItemsTotal > 0 ? Math.round((checkedTotal / allItemsTotal) * 100) : 0;
  const activeChecklist = getAmanChecklistById(activeTab) ?? AMAN_CHECKLISTS[0];

  const handleToggleItem = (itemId: string) => {
    setChecked((prev) => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      writeChecklistState(next);
      return next;
    });
  };

  const handleResetActiveChecklist = async () => {
    const confirmed = await confirmDialog({
      title: `إعادة ضبط قائمة «${activeChecklist.title}»؟`,
      description: 'سيتم إلغاء تحديد جميع الخطوات المنجزة في هذه القائمة فقط.',
      confirmText: 'نعم، أعد الضبط',
      cancelText: 'إلغاء',
      destructive: true,
    });
    if (!confirmed) return;

    setChecked((prev) => {
      const next = { ...prev };
      for (const item of activeChecklist.items) {
        delete next[item.id];
      }
      writeChecklistState(next);
      return next;
    });
    notify.info(`تمت إعادة ضبط قائمة «${activeChecklist.title}»`);
  };

  const checklistDeepUrl = `${AMAN_SHARE_URLS.checklist}?list=${activeChecklist.id}`;
  const shareText = [
    `${activeChecklist.title} | أمان`,
    ...activeChecklist.items.map((item, i) => `${i + 1}. ${item.title}`),
    checklistDeepUrl,
  ].join('\n');

  return (
    <MainLayout>
      <div
        dir="rtl"
        className={cn(
          'min-h-[calc(100svh-var(--sz-navbar-h))] bg-background text-foreground',
          comfortMode && 'text-[17px] leading-8',
        )}
      >
        <PageHeader
          width="narrow"
          title="فحص أمانك في 3 دقائق"
          description={getShieldHint(overallPct)}
          breadcrumbs={[{ label: 'أمان', href: '/aman' }, { label: 'فحص أمانك' }]}
          divider
          actions={
            <>
              <Button
                type="button"
                variant={comfortMode ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={comfortMode}
                onClick={toggleComfortMode}
                title="تكبير الخط وتوسيع المسافات لراحة القراءة"
                className={cn(
                  'h-9 gap-1.5 bg-card',
                  comfortMode && 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15',
                )}
              >
                <Type className="h-4 w-4" aria-hidden="true" />
                <span>{comfortMode ? 'الوضع المريح' : 'خط كبير'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setShareOpen(true)}
                className="h-9 gap-1.5"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>مشاركة القائمة</span>
              </Button>
            </>
          }
        />

        <PageBody width="narrow" className="pt-5 space-y-5">
          {/* Compact Overall Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-muted-foreground">
                التقدّم العام:{' '}
                <strong dir="ltr" className="font-mono font-bold text-foreground tabular-nums">
                  {checkedTotal}/{allItemsTotal}
                </strong>{' '}
                ({formatArabicCount(checkedTotal, ARABIC_COUNTS.step)})
              </span>
              <span
                dir="ltr"
                className="font-mono font-bold text-foreground tabular-nums"
              >
                {overallPct}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="نسبة إنجاز فحص الأمان الرقمي"
              aria-valuemin={0}
              aria-valuemax={allItemsTotal}
              aria-valuenow={checkedTotal}
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  overallPct >= 100 ? 'bg-success' : 'bg-primary',
                )}
                style={{ width: `${overallPct}%` }}
              />
            </div>
          </div>

          {/* Standard Syrian Zone Underline Tabs (Single Scrollable Row on Mobile) */}
          <div className="border-b border-border">
            <div
              {...tabs.tabListProps}
              aria-label="قوائم الفحص السريع"
              className="flex items-center gap-5 overflow-x-auto no-scrollbar"
            >
              {AMAN_CHECKLISTS.map((list) => {
                const isActive = list.id === activeChecklist.id;
                const doneCount = list.items.filter((item) => Boolean(checked[item.id])).length;
                const isComplete = doneCount === list.items.length && list.items.length > 0;
                const { ref: tabRef, ...restTabProps } = tabs.tabProps(list.id);

                return (
                  <button
                    key={list.id}
                    ref={(el) => {
                      tabRef(el);
                      if (isActive) {
                        activeTabRef.current = el;
                      }
                    }}
                    type="button"
                    {...restTabProps}
                    className={cn(
                      'relative inline-flex min-h-11 shrink-0 items-center gap-1.5 pb-2.5 pt-1 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {isActive && <Node size="xs" />}
                    <span>{SHORT_TAB_LABELS[list.id]}</span>
                    <span
                      dir="ltr"
                      className={cn(
                        'font-mono text-xs tabular-nums',
                        isComplete ? 'font-bold text-primary' : 'font-normal text-muted-foreground',
                      )}
                    >
                      {doneCount}/{list.items.length}
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-px h-0.5 bg-primary"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <ChecklistPanel
            checklist={activeChecklist}
            checked={checked}
            onToggleItem={handleToggleItem}
            onResetChecklist={() => {
              void handleResetActiveChecklist();
            }}
            onOpenShare={() => setShareOpen(true)}
            panelProps={tabs.panelProps(activeChecklist.id)}
            comfortMode={comfortMode}
          />

          <ShareImageDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            title="مشاركة بطاقة القائمة"
            description="بطاقة جاهزة للنشر والمشاركة مع العائلة تتضمن خطوات القائمة ورمز QR للرابط المباشر."
            filename={`syrianzone-aman-checklist-${activeChecklist.id}.png`}
            shareTitle={activeChecklist.title}
            shareText={shareText}
            allowFormatToggle
            defaultFormat="story"
            analyticsModule="aman-checklist"
            renderCard={({ themeId, format, cardRef }) => (
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    className="flex h-[360px] w-[360px] items-center justify-center rounded-xl border border-border bg-card text-xs text-muted-foreground"
                  >
                    جاري تجهيز البطاقة...
                  </div>
                }
              >
                <AmanChecklistShareCard
                  ref={cardRef}
                  checklist={activeChecklist}
                  checked={checked}
                  themeKey={themeId}
                  format={format}
                />
              </Suspense>
            )}
          />
        </PageBody>
      </div>
    </MainLayout>
  );
}
