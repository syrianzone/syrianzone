import { useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
  AlertTriangle,
  BookmarkPlus,
  ChefHat,
  Clock,
  FileText,
  Flag,
  GitFork,
  History,
  MapPin,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { PageBody, PageHeader, SplitLayout } from '@/Components/layout';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Badge, badgeVariants } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { recipesApi } from '@/Domain/recipes/api';
import {
  formatIngredientLine,
  getDifficultyMeta,
  isDisplayableCity,
  RECIPE_STATUS_META,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type { RecipeDetail, RecipeSummary } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import AddToListDialog from './_components/AddToListDialog';
import RecipeGrid from './_components/RecipeGrid';
import RecipeRevisionsDialog from './_components/RecipeRevisionsDialog';
import ReportRecipeDialog from './_components/ReportRecipeDialog';
import ShareRecipeDialog from './_components/ShareRecipeDialog';

export interface RecipeShowProps {
  recipe: RecipeDetail;
  variations: {
    same_name: RecipeSummary[];
    similar_ingredients: RecipeSummary[];
  };
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
  markdownUrl: string | null;
}

export default function RecipeShow({
  recipe,
  variations,
  canEdit,
  canDelete,
  canApprove,
  markdownUrl,
}: RecipeShowProps) {
  const { auth } = usePage<{ auth?: { user?: { id: number } | null } }>().props;
  const isAuthenticated = Boolean(auth?.user);

  const [addToListOpen, setAddToListOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const imageSrc = recipe.image_url || recipe.image_thumb_url;
  const showCity = isDisplayableCity(recipe.city);
  const difficultyMeta = getDifficultyMeta(recipe.difficulty);
  const statusMeta = RECIPE_STATUS_META[recipe.status];
  const checkedCount = Object.values(checkedItems).filter(Boolean).length;

  const breadcrumbs = [
    { label: 'الرئيسية', href: '/' },
    { label: 'وصفاتنا', href: '/recipes' },
    ...(showCity && recipe.city
      ? [{ label: recipe.city.name, href: `/recipes/cities/${recipe.city.slug}` }]
      : []),
    { label: recipe.name },
  ];

  const handleDelete = async () => {
    const confirmed = await confirmDialog({
      title: 'حذف الوصفة؟',
      description: `هل أنت متأكد من حذف وصفة «${recipe.name}»؟ لا يمكن التراجع عن هذا الإجراء.`,
      confirmText: 'حذف الوصفة',
      cancelText: 'إلغاء',
      destructive: true,
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      await recipesApi.remove(recipe.id);
      notify.success('تم حذف الوصفة بنجاح.');
      router.visit('/recipes');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف الوصفة'));
      setDeleting(false);
    }
  };

  const toggleIngredient = (key: string) => {
    setCheckedItems((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const hasVariations =
    variations.same_name.length > 0 || variations.similar_ingredients.length > 0;

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title={recipe.name}
          description={recipe.description ?? undefined}
          breadcrumbs={breadcrumbs}
          divider
          actions={
            <>
              {isAuthenticated ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAddToListOpen(true)}
                  className="gap-1.5"
                >
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                  حفظ في قائمة
                </Button>
              ) : (
                <Button asChild size="sm" variant="default" className="gap-1.5">
                  <a href="/auth/google">
                    <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                    سجّل لحفظ الوصفة
                  </a>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShareOpen(true)}
                className="gap-1.5"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                مشاركة
              </Button>

              {isAuthenticated && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReportOpen(true)}
                  className="gap-1.5"
                >
                  <Flag className="h-4 w-4" aria-hidden="true" />
                  إبلاغ
                </Button>
              )}

              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href={`/recipes/${recipe.slug}/variations`}>
                  <GitFork className="h-4 w-4" aria-hidden="true" />
                  نسخ أخرى
                </Link>
              </Button>

              {canEdit && (
                <>
                  <Button asChild variant="outline" size="sm" className="gap-1.5">
                    <Link href={`/recipes/${recipe.slug}/edit`}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      تعديل
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRevisionsOpen(true)}
                    className="gap-1.5"
                  >
                    <History className="h-4 w-4" aria-hidden="true" />
                    سجل التعديلات
                  </Button>
                </>
              )}

              {canDelete && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="gap-1.5"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  حذف
                </Button>
              )}
            </>
          }
        />

        <PageBody width="default" className="space-y-8 pt-6">
          {(recipe.status !== 'approved' || recipe.needs_reapproval) && (
            <Alert variant={recipe.status === 'rejected' ? 'destructive' : 'warning'}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <AlertTitle>
                  {recipe.status !== 'approved'
                    ? `حالة الوصفة: ${statusMeta.label}`
                    : 'تعديل قيد المراجعة'}
                </AlertTitle>
                <AlertDescription>
                  {recipe.status === 'rejected' && recipe.rejection_reason ? (
                    <span>سبب الرفض: {recipe.rejection_reason}</span>
                  ) : recipe.needs_reapproval ? (
                    <span>هذه الوصفة منشورة حالياً، وهناك تعديلات أحدث بانتظار موافقة فريق التحرير.</span>
                  ) : (
                    <span>هذه الوصفة غير منشورة للعامة حالياً وتظهر لك فقط بحسب صلاحياتك.</span>
                  )}
                </AlertDescription>
              </div>
            </Alert>
          )}

          <SplitLayout
            sticky
            aside={
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <h2>بطاقة الوصفة</h2>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={difficultyMeta.variant}>{difficultyMeta.label}</Badge>
                      {showCity && recipe.city && (
                        <Link
                          href={`/recipes/cities/${recipe.city.slug}`}
                          className={cn(
                            badgeVariants({ variant: 'outline' }),
                            'gap-1 transition-colors hover:border-primary/50 hover:text-primary',
                          )}
                        >
                          <MapPin className="h-3 w-3 text-primary" aria-hidden="true" />
                          {recipe.city.name}
                        </Link>
                      )}
                    </div>

                    {recipe.servings && (
                      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <Users className="h-4 w-4 text-primary/80" aria-hidden="true" />
                          الحصص
                        </span>
                        <span className="font-medium text-foreground">
                          {toWesternDigits(recipe.servings)}
                        </span>
                      </div>
                    )}

                    {recipe.time_needed.length > 0 && (
                      <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <Clock className="h-4 w-4 text-primary/80" aria-hidden="true" />
                          الوقت اللازم
                        </span>
                        <ul className="space-y-1">
                          {recipe.time_needed.map((entry, idx) => (
                            <li
                              key={idx}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-muted-foreground">
                                {entry.label || 'الوقت'}
                              </span>
                              <span className="font-medium text-foreground">
                                {toWesternDigits(entry.value)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <ChefHat className="h-4 w-4 text-primary/80" aria-hidden="true" />
                        بواسطة
                      </span>
                      {!recipe.is_anonymous && recipe.author_id ? (
                        <Link
                          href={`/recipes/authors/${recipe.author_id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {recipe.author_name}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">{recipe.author_name}</span>
                      )}
                    </div>

                    {recipe.tags.length > 0 && (
                      <div className="space-y-2 border-t border-border/60 pt-2.5">
                        <span className="block text-xs text-muted-foreground">الوسوم</span>
                        <div className="flex flex-wrap gap-1.5">
                          {recipe.tags.map((tag) => (
                            <Link
                              key={tag.id}
                              href={`/recipes?tag=${encodeURIComponent(tag.slug)}`}
                              className={cn(
                                badgeVariants({ variant: 'secondary' }),
                                'text-xs transition-colors hover:bg-secondary/80',
                              )}
                            >
                              {tag.name}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {markdownUrl && (
                      <div className="border-t border-border/60 pt-2.5">
                        <a
                          href={markdownUrl}
                          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-primary"
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          نسخة Markdown
                        </a>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            }
          >
            <div className="overflow-hidden rounded-xl border border-border bg-muted">
              {imageSrc ? (
                <img
                  src={imageSrc}
                  alt={recipe.name}
                  className="aspect-[16/9] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[16/9] w-full items-center justify-center text-muted-foreground/40">
                  <UtensilsCrossed className="h-14 w-14" aria-hidden="true" />
                </div>
              )}
            </div>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <CardTitle className="text-lg">
                  <h2>المكوّنات</h2>
                </CardTitle>
                {checkedCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCheckedItems({})}
                    className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    إعادة ضبط ({toWesternDigits(checkedCount)})
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-5">
                {recipe.ingredient_groups.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لم تُدرج مكونات لهذه الوصفة.</p>
                ) : (
                  recipe.ingredient_groups.map((group, groupIdx) => (
                    <div key={groupIdx} className="space-y-2.5">
                      {group.name && (
                        <h3 className="text-sm font-bold text-foreground">{group.name}</h3>
                      )}
                      <ul className="space-y-2">
                        {group.items.map((item, itemIdx) => {
                          const key = `${groupIdx}-${item.id ?? itemIdx}`;
                          const isChecked = Boolean(checkedItems[key]);
                          const labelText = formatIngredientLine(item);

                          return (
                            <li key={key}>
                              <label
                                className={cn(
                                  'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
                                  isChecked
                                    ? 'border-border/60 bg-muted/40 text-muted-foreground'
                                    : 'border-border bg-card text-foreground hover:border-primary/40',
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleIngredient(key)}
                                  className="mt-1 h-4 w-4 shrink-0 rounded border-input accent-primary"
                                />
                                <span className={cn('leading-relaxed', isChecked && 'line-through')}>
                                  {labelText}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">
                  <h2>طريقة التحضير</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {recipe.step_groups.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لم تُدرج خطوات تحضير لهذه الوصفة.</p>
                ) : (
                  recipe.step_groups.map((group, groupIdx) => (
                    <div key={groupIdx} className="space-y-3">
                      {group.name && (
                        <h3 className="text-sm font-bold text-foreground">{group.name}</h3>
                      )}
                      <ol className="space-y-3">
                        {group.items.map((step, stepIdx) => (
                          <li
                            key={stepIdx}
                            className="flex items-start gap-3 rounded-lg border border-border/70 bg-card p-3.5"
                          >
                            <span
                              aria-hidden="true"
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary"
                            >
                              {toWesternDigits(stepIdx + 1)}
                            </span>
                            <p className="pt-0.5 text-sm leading-relaxed text-foreground">{step}</p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </SplitLayout>

          {hasVariations && (
            <section aria-labelledby="recipe-variations-heading" className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="recipe-variations-heading"
                  className="font-display text-xl font-extrabold text-foreground"
                >
                  وصفات مشابهة ونسخ أخرى
                </h2>
                <Button asChild variant="outline" size="sm" className="gap-1.5">
                  <Link href={`/recipes/${recipe.slug}/variations`}>
                    <GitFork className="h-4 w-4" aria-hidden="true" />
                    عرض كل النسخ
                  </Link>
                </Button>
              </div>

              {variations.same_name.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-muted-foreground">وصفات بنفس الاسم</h3>
                  <RecipeGrid recipes={variations.same_name} />
                </div>
              )}

              {variations.similar_ingredients.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-muted-foreground">
                    وصفات بمكونات مشابهة
                  </h3>
                  <RecipeGrid recipes={variations.similar_ingredients} />
                </div>
              )}
            </section>
          )}
        </PageBody>
      </div>

      {isAuthenticated && (
        <AddToListDialog
          recipeId={recipe.id}
          recipeName={recipe.name}
          open={addToListOpen}
          onOpenChange={setAddToListOpen}
        />
      )}

      <ShareRecipeDialog recipe={recipe} open={shareOpen} onOpenChange={setShareOpen} />

      {isAuthenticated && (
        <ReportRecipeDialog
          targetType="recipe"
          targetId={recipe.id}
          targetName={recipe.name}
          open={reportOpen}
          onOpenChange={setReportOpen}
        />
      )}

      {canEdit && (
        <RecipeRevisionsDialog
          recipeId={recipe.id}
          recipeName={recipe.name}
          open={revisionsOpen}
          onOpenChange={setRevisionsOpen}
          canClear={canApprove}
        />
      )}
    </MainLayout>
  );
}
