import { useCallback, useEffect, useMemo, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { AdminLayout } from '@/Components/admin/AdminLayout';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import type {
  MealPlanPreset,
  RecipeAnonymousAuthor,
  RecipeCity,
  RecipeModuleSettings,
  RecipeOverviewCounts,
  RecipeTag,
} from '@/Domain/recipes/types';
import { toWesternDigits } from '@/Domain/recipes/formatters';
import { useCan } from '@/Lib/useCan';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import { AiAndImportTab } from './_components/AiAndImportTab';
import { ListsTab } from './_components/ListsTab';
import { RecipesModerationTab } from './_components/RecipesModerationTab';
import { ReportsTab } from './_components/ReportsTab';
import { TaxonomyTab } from './_components/TaxonomyTab';

type TabId = 'recipes' | 'reports' | 'lists' | 'taxonomy' | 'ai';

const ALL_TABS: readonly TabId[] = ['recipes', 'reports', 'lists', 'taxonomy', 'ai'];

const TAB_LABELS: Record<TabId, string> = {
  recipes: 'الوصفات والمراجعة',
  reports: 'البلاغات',
  lists: 'القوائم',
  taxonomy: 'التصنيفات والإعدادات',
  ai: 'الذكاء الاصطناعي والاستيراد',
};

export interface AdminRecipesPageProps {
  overviewCounts: RecipeOverviewCounts;
  cities: RecipeCity[];
  tags: RecipeTag[];
  anonymousAuthors: RecipeAnonymousAuthor[];
  settings: RecipeModuleSettings;
  presets: MealPlanPreset[];
  pendingCounts?: Record<string, number>;
}

function readInitialTab(allowed: readonly TabId[]): TabId {
  const fallback = allowed[0] ?? 'recipes';
  if (typeof window === 'undefined') return fallback;
  const param = new URLSearchParams(window.location.search).get('tab') as TabId | null;
  return param && allowed.includes(param) ? param : fallback;
}

export default function Index({
  overviewCounts: initialOverviewCounts,
  cities: initialCities,
  tags: initialTags,
  anonymousAuthors: initialAnonymousAuthors,
  settings: initialSettings,
  presets: initialPresets,
  pendingCounts,
}: AdminRecipesPageProps) {
  const can = useCan();
  const canReview = can('recipes.review');
  const canApprove = can('recipes.approve');
  const canDelete = can('recipes.delete');
  const canModerate = canReview || canApprove || canDelete;
  const canEdit = can('recipes.edit');
  const canAi = can('recipes.ai');
  const canImport = can('recipes.import');

  const allowedTabs = useMemo<TabId[]>(() => {
    const list: TabId[] = [];
    if (canModerate) {
      list.push('recipes', 'reports', 'lists');
    }
    if (canReview || canEdit) {
      list.push('taxonomy');
    }
    if (canAi || canImport) {
      list.push('ai');
    }
    return list.length > 0 ? list : [];
  }, [canModerate, canReview, canEdit, canAi, canImport]);

  const [tab, setTab] = useState<TabId>(() => readInitialTab(allowedTabs));

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(tab)) {
      setTab(allowedTabs[0]);
    }
  }, [allowedTabs, tab]);

  const handleTabChange = useCallback((next: TabId) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', next);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, []);

  const tabs = useTabList({
    ids: allowedTabs.length > 0 ? allowedTabs : ALL_TABS,
    active: tab,
    onChange: handleTabChange,
  });

  // Stateful module data so taxonomy & settings updates reflect immediately across tabs
  const [overviewCounts, setOverviewCounts] = useState<RecipeOverviewCounts>(initialOverviewCounts);
  const [cities, setCities] = useState<RecipeCity[]>(initialCities);
  const [tags, setTags] = useState<RecipeTag[]>(initialTags);
  const [anonymousAuthors, setAnonymousAuthors] = useState<RecipeAnonymousAuthor[]>(
    initialAnonymousAuthors,
  );
  const [settings, setSettings] = useState<RecipeModuleSettings>(initialSettings);
  const [presets, setPresets] = useState<MealPlanPreset[]>(initialPresets);

  useEffect(() => {
    setOverviewCounts(initialOverviewCounts);
  }, [initialOverviewCounts]);

  useEffect(() => {
    setCities(initialCities);
  }, [initialCities]);

  useEffect(() => {
    setTags(initialTags);
  }, [initialTags]);

  useEffect(() => {
    setAnonymousAuthors(initialAnonymousAuthors);
  }, [initialAnonymousAuthors]);

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    setPresets(initialPresets);
  }, [initialPresets]);

  const refreshCounts = useCallback(() => {
    router.reload({ only: ['overviewCounts', 'pendingCounts'] });
  }, []);

  const kpiItems: Array<{
    key: keyof RecipeOverviewCounts;
    label: string;
    tone?: 'warning' | 'destructive' | 'success' | 'default';
  }> = [
    { key: 'pending', label: 'بانتظار المراجعة', tone: 'warning' },
    { key: 'needs_reapproval', label: 'تحتاج إعادة موافقة', tone: 'warning' },
    { key: 'pending_reports', label: 'بلاغات مفتوحة', tone: 'destructive' },
    { key: 'pending_lists', label: 'قوائم للمراجعة', tone: 'default' },
    { key: 'approved', label: 'وصفات منشورة', tone: 'success' },
  ];

  const badgeCountForTab = (id: TabId): number => {
    if (id === 'reports') return overviewCounts.pending_reports;
    if (id === 'lists') return overviewCounts.pending_lists;
    return 0;
  };

  return (
    <AdminLayout
      title="إدارة وصفاتنا"
      subtitle="مراجعة الوصفات، معالجة البلاغات، إدارة القوائم والتصنيفات، وأدوات الذكاء الاصطناعي."
      activeSection="recipes"
      publicHref="/recipes"
      publicLabel="عرض وصفاتنا"
      pendingCounts={pendingCounts}
    >
      <Head title="إدارة وصفاتنا" />

      {canModerate && (
        <section aria-label="ملخص حالة وصفاتنا" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {kpiItems.map((item, idx) => {
            const count = overviewCounts[item.key] ?? 0;
            return (
              <div
                key={item.key}
                className={cn(
                  'rounded-[calc(var(--radius)+2px)] border border-border bg-card p-3.5',
                  idx === kpiItems.length - 1 && 'col-span-2 sm:col-span-1',
                )}
              >
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p
                  className={cn(
                    'mt-1.5 font-display text-2xl font-extrabold leading-none tabular-nums',
                    item.tone === 'destructive' && count > 0
                      ? 'text-destructive'
                      : item.tone === 'warning' && count > 0
                        ? 'text-warning'
                        : item.tone === 'success'
                          ? 'text-success'
                          : 'text-foreground',
                  )}
                >
                  {toWesternDigits(count)}
                </p>
              </div>
            );
          })}
        </section>
      )}

      {allowedTabs.length === 0 ? (
        <Alert variant="destructive">
          <AlertDescription>لا تملك صلاحيات كافية لعرض أقسام إدارة وصفاتنا.</AlertDescription>
        </Alert>
      ) : (
        <>
          <div
            {...tabs.tabListProps}
            aria-label="أقسام إدارة وصفاتنا"
            className="flex flex-wrap gap-1 border-b border-border"
          >
            {allowedTabs.map((id) => {
              const badgeCount = badgeCountForTab(id);
              return (
                <button
                  key={id}
                  type="button"
                  {...tabs.tabProps(id)}
                  className={cn(
                    '-mb-px inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    tab === id
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>{TAB_LABELS[id]}</span>
                  {badgeCount > 0 && (
                    <Badge
                      variant={tab === id ? 'default' : 'secondary'}
                      className="h-5 min-w-5 justify-center px-1.5 text-[11px] tabular-nums"
                    >
                      {toWesternDigits(badgeCount)}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>

          {tab === 'recipes' && canModerate && (
            <div {...tabs.panelProps('recipes')}>
              <RecipesModerationTab
                cities={cities}
                tags={tags}
                onDataChanged={refreshCounts}
              />
            </div>
          )}

          {tab === 'reports' && canModerate && (
            <div {...tabs.panelProps('reports')}>
              <ReportsTab
                initialPendingCount={overviewCounts.pending_reports}
                onDataChanged={refreshCounts}
              />
            </div>
          )}

          {tab === 'lists' && canModerate && (
            <div {...tabs.panelProps('lists')}>
              <ListsTab
                initialPendingCount={overviewCounts.pending_lists}
                onDataChanged={refreshCounts}
              />
            </div>
          )}

          {tab === 'taxonomy' && (canReview || canEdit) && (
            <div {...tabs.panelProps('taxonomy')}>
              <TaxonomyTab
                cities={cities}
                tags={tags}
                anonymousAuthors={anonymousAuthors}
                presets={presets}
                settings={settings}
                onCitiesChange={setCities}
                onTagsChange={setTags}
                onAnonymousAuthorsChange={setAnonymousAuthors}
                onPresetsChange={setPresets}
                onSettingsChange={setSettings}
              />
            </div>
          )}

          {tab === 'ai' && (canAi || canImport) && (
            <div {...tabs.panelProps('ai')}>
              <AiAndImportTab
                settings={settings}
                onSettingsChange={setSettings}
                onDataChanged={refreshCounts}
              />
            </div>
          )}
        </>
      )}
    </AdminLayout>
  );
}
