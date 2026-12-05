import { useEffect, useId, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ChefHat,
  Clock,
  Loader2,
  MapPin,
  RotateCcw,
  Share2,
  Shuffle,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { recipesApi } from '@/Domain/recipes/api';
import {
  formatIngredientLine,
  formatTimeNeeded,
  getDifficultyMeta,
  isDisplayableCity,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type {
  RecipeCity,
  RecipeDetail,
  RecipeDifficulty,
  RecipeIngredientOption,
  RecipeStats,
  RecipeTag,
} from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import ShareRecipeDialog from './_components/ShareRecipeDialog';

export interface RecipeRandomizerProps {
  cities: RecipeCity[];
  tags: RecipeTag[];
  difficulties: RecipeDifficulty[];
  stats: RecipeStats;
}

const ALL_VALUE = '__all__';

export default function RecipeRandomizer({
  cities,
  tags,
  difficulties,
  stats,
}: RecipeRandomizerProps) {
  const formId = useId();
  const displayableCities = cities.filter((c) => isDisplayableCity(c));

  const [citySlug, setCitySlug] = useState<string>(ALL_VALUE);
  const [difficulty, setDifficulty] = useState<string>(ALL_VALUE);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [includeIngredients, setIncludeIngredients] = useState<string[]>([]);
  const [excludeIngredients, setExcludeIngredients] = useState<string[]>([]);

  const [includeQuery, setIncludeQuery] = useState('');
  const [includeSuggestions, setIncludeSuggestions] = useState<RecipeIngredientOption[]>([]);
  const [excludeQuery, setExcludeQuery] = useState('');
  const [excludeSuggestions, setExcludeSuggestions] = useState<RecipeIngredientOption[]>([]);

  const [seenIds, setSeenIds] = useState<number[]>([]);
  const [picking, setPicking] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [poolCount, setPoolCount] = useState<number>(stats.recipes_count);
  const [pickedRecipe, setPickedRecipe] = useState<RecipeDetail | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    const trimmed = includeQuery.trim();
    if (trimmed.length < 1) {
      setIncludeSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      recipesApi
        .searchIngredients(trimmed, 8)
        .then((opts) => {
          if (!cancelled) setIncludeSuggestions(opts);
        })
        .catch(() => {
          if (!cancelled) setIncludeSuggestions([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [includeQuery]);

  useEffect(() => {
    const trimmed = excludeQuery.trim();
    if (trimmed.length < 1) {
      setExcludeSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      recipesApi
        .searchIngredients(trimmed, 8)
        .then((opts) => {
          if (!cancelled) setExcludeSuggestions(opts);
        })
        .catch(() => {
          if (!cancelled) setExcludeSuggestions([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [excludeQuery]);

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const addIncludeIngredient = (name: string) => {
    const clean = name.trim();
    if (!clean || includeIngredients.includes(clean)) return;
    setIncludeIngredients((prev) => [...prev, clean]);
    setIncludeQuery('');
    setIncludeSuggestions([]);
  };

  const addExcludeIngredient = (name: string) => {
    const clean = name.trim();
    if (!clean || excludeIngredients.includes(clean)) return;
    setExcludeIngredients((prev) => [...prev, clean]);
    setExcludeQuery('');
    setExcludeSuggestions([]);
  };

  const pickRecipe = async (resetSeen = false) => {
    const nextExcludeIds = resetSeen ? [] : seenIds;
    setPicking(true);
    try {
      const result = await recipesApi.random({
        city: citySlug !== ALL_VALUE ? citySlug : undefined,
        difficulty: difficulty !== ALL_VALUE ? (difficulty as RecipeDifficulty) : undefined,
        tag_ids: selectedTagIds.length > 0 ? selectedTagIds : undefined,
        include_ingredients: includeIngredients.length > 0 ? includeIngredients : undefined,
        exclude_ingredients: excludeIngredients.length > 0 ? excludeIngredients : undefined,
        exclude_recipe_ids: nextExcludeIds.length > 0 ? nextExcludeIds : undefined,
      });

      setHasSearched(true);
      setPoolCount(result.pool_count);
      setPickedRecipe(result.recipe);

      if (result.recipe) {
        setSeenIds((prev) =>
          resetSeen ? [result.recipe!.id] : Array.from(new Set([...prev, result.recipe!.id])),
        );
      } else if (resetSeen) {
        setSeenIds([]);
      }
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر اقتراح وصفة حالياً'));
    } finally {
      setPicking(false);
    }
  };

  const resetAll = () => {
    setCitySlug(ALL_VALUE);
    setDifficulty(ALL_VALUE);
    setSelectedTagIds([]);
    setIncludeIngredients([]);
    setExcludeIngredients([]);
    setSeenIds([]);
    setPickedRecipe(null);
    setHasSearched(false);
    setPoolCount(stats.recipes_count);
  };

  const pickedTime = pickedRecipe ? formatTimeNeeded(pickedRecipe.time_needed) : '';
  const pickedDifficulty = pickedRecipe ? getDifficultyMeta(pickedRecipe.difficulty) : null;
  const previewIngredients = pickedRecipe
    ? pickedRecipe.ingredient_groups.flatMap((g) => g.items).slice(0, 8)
    : [];

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title="شو نطبخ اليوم؟"
          description="حدّد المدينة أو مستوى الصعوبة أو المكوّنات المتوفرة لديك، ودعنا نقترح لك وصفة سورية عشوائية."
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'شو نطبخ اليوم؟' },
          ]}
        />

        <PageBody width="default" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
            <Card className="h-fit">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">تفضيلات الاقتراح</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor={`${formId}-city`}>المدينة</Label>
                  <Select value={citySlug} onValueChange={setCitySlug}>
                    <SelectTrigger id={`${formId}-city`}>
                      <SelectValue placeholder="كل المدن" />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      <SelectItem value={ALL_VALUE}>كل المدن السورية</SelectItem>
                      {displayableCities.map((city) => (
                        <SelectItem key={city.id} value={city.slug}>
                          {city.name} ({toWesternDigits(city.recipes_count)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`${formId}-difficulty`}>مستوى الصعوبة</Label>
                  <Select value={difficulty} onValueChange={setDifficulty}>
                    <SelectTrigger id={`${formId}-difficulty`}>
                      <SelectValue placeholder="أي مستوى" />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      <SelectItem value={ALL_VALUE}>أي مستوى</SelectItem>
                      {difficulties.map((diff) => (
                        <SelectItem key={diff} value={diff}>
                          {diff}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {tags.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-sm font-medium text-foreground">الوسوم</span>
                    <div role="group" aria-label="تصفية بالوسوم" className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => (
                        <FilterChip
                          key={tag.id}
                          active={selectedTagIds.includes(tag.id)}
                          onClick={() => toggleTag(tag.id)}
                          className="h-7 rounded-full px-2.5 text-xs"
                        >
                          {tag.name}
                        </FilterChip>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor={`${formId}-include`}>مكوّنات متوفرة (تضمين)</Label>
                  <div className="flex gap-1.5">
                    <Input
                      id={`${formId}-include`}
                      value={includeQuery}
                      onChange={(e) => setIncludeQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addIncludeIngredient(includeQuery);
                        }
                      }}
                      placeholder="مثال: باذنجان، حمص..."
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => addIncludeIngredient(includeQuery)}
                      disabled={!includeQuery.trim()}
                    >
                      إضافة
                    </Button>
                  </div>

                  {includeSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-popover p-2">
                      {includeSuggestions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => addIncludeIngredient(opt.name)}
                          className="rounded-md bg-secondary px-2 py-1 text-xs text-secondary-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                        >
                          + {opt.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {includeIngredients.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {includeIngredients.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
                        >
                          <span>{item}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setIncludeIngredients((prev) => prev.filter((x) => x !== item))
                            }
                            aria-label={`إزالة ${item}`}
                            className="rounded-full p-0.5 hover:bg-primary/20"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${formId}-exclude`}>مكوّنات مستبعدة (استثناء)</Label>
                  <div className="flex gap-1.5">
                    <Input
                      id={`${formId}-exclude`}
                      value={excludeQuery}
                      onChange={(e) => setExcludeQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addExcludeIngredient(excludeQuery);
                        }
                      }}
                      placeholder="مثال: لحم، مكسرات..."
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => addExcludeIngredient(excludeQuery)}
                      disabled={!excludeQuery.trim()}
                    >
                      استثناء
                    </Button>
                  </div>

                  {excludeSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-popover p-2">
                      {excludeSuggestions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => addExcludeIngredient(opt.name)}
                          className="rounded-md bg-secondary px-2 py-1 text-xs text-secondary-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground"
                        >
                          - {opt.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {excludeIngredients.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {excludeIngredients.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive"
                        >
                          <span>{item}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setExcludeIngredients((prev) => prev.filter((x) => x !== item))
                            }
                            aria-label={`إزالة ${item}`}
                            className="rounded-full p-0.5 hover:bg-destructive/20"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    type="button"
                    onClick={() => void pickRecipe(false)}
                    disabled={picking}
                    className="flex-1 gap-2"
                  >
                    {picking ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Shuffle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {pickedRecipe ? 'اقتراح آخر' : 'اقترح لي وصفة!'}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetAll}
                    disabled={picking}
                    aria-label="إعادة ضبط التفضيلات"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div aria-live="polite" className="space-y-4">
              {!hasSearched ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Sparkles className="h-8 w-8" aria-hidden="true" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-xl font-extrabold text-foreground">
                        محتار شو تطبخ اليوم؟
                      </h2>
                      <p className="max-w-md text-sm text-muted-foreground">
                        اضغط على «اقترح لي وصفة!» لنختار لك طبقاً سورياً من أصل{' '}
                        {toWesternDigits(stats.recipes_count)} وصفة متاحة.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => void pickRecipe(false)}
                      disabled={picking}
                      className="gap-2"
                    >
                      {picking ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Shuffle className="h-4 w-4" aria-hidden="true" />
                      )}
                      اقترح لي وصفة!
                    </Button>
                  </CardContent>
                </Card>
              ) : !pickedRecipe ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
                    <UtensilsCrossed
                      className="h-10 w-10 text-muted-foreground/60"
                      aria-hidden="true"
                    />
                    <h2 className="font-display text-lg font-extrabold text-foreground">
                      {seenIds.length > 0 && poolCount > 0
                        ? 'شاهدت جميع الوصفات المطابقة!'
                        : 'لا توجد وصفات مطابقة لهذه التفضيلات'}
                    </h2>
                    <p className="max-w-md text-sm text-muted-foreground">
                      {seenIds.length > 0 && poolCount > 0
                        ? `يوجد ${toWesternDigits(poolCount)} وصفة مطابقة وقد تم اقتراحها جميعاً في هذه الجلسة.`
                        : 'جرّب تخفيف بعض القيود أو إزالة المكوّنات المستبعدة.'}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      {seenIds.length > 0 && poolCount > 0 && (
                        <Button type="button" onClick={() => void pickRecipe(true)}>
                          ابدأ جولة اقتراح جديدة
                        </Button>
                      )}
                      <Button type="button" variant="outline" onClick={resetAll}>
                        إعادة ضبط التفضيلات
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card
                  className={cn(
                    'overflow-hidden transition-all duration-300 motion-reduce:transition-none',
                    picking && 'opacity-70',
                  )}
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                    {pickedRecipe.image_url || pickedRecipe.image_thumb_url ? (
                      <img
                        src={pickedRecipe.image_url || pickedRecipe.image_thumb_url || ''}
                        alt={pickedRecipe.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground/40">
                        <UtensilsCrossed className="h-14 w-14" aria-hidden="true" />
                      </div>
                    )}
                    <div className="absolute start-3 top-3">
                      <Badge variant="saffron" className="shadow-xs">
                        من أصل {toWesternDigits(poolCount)} وصفة مطابقة
                      </Badge>
                    </div>
                  </div>

                  <CardContent className="space-y-5 p-5 sm:p-6">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {isDisplayableCity(pickedRecipe.city) && pickedRecipe.city && (
                          <Badge variant="outline" className="gap-1">
                            <MapPin className="h-3 w-3 text-primary" aria-hidden="true" />
                            {pickedRecipe.city.name}
                          </Badge>
                        )}
                        {pickedDifficulty && (
                          <Badge variant={pickedDifficulty.variant}>
                            {pickedDifficulty.label}
                          </Badge>
                        )}
                      </div>

                      <h2 className="font-display text-2xl font-extrabold text-foreground">
                        <Link
                          href={pickedRecipe.url}
                          className="transition-colors hover:text-primary"
                        >
                          {pickedRecipe.name}
                        </Link>
                      </h2>

                      {pickedRecipe.description && (
                        <p className="text-sm leading-relaxed text-muted-foreground">
                          {pickedRecipe.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                      {pickedTime && (
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-primary/80" aria-hidden="true" />
                          {pickedTime}
                        </span>
                      )}
                      {pickedRecipe.servings && (
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="h-4 w-4 text-primary/80" aria-hidden="true" />
                          {toWesternDigits(pickedRecipe.servings)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <ChefHat className="h-4 w-4 text-primary/80" aria-hidden="true" />
                        {pickedRecipe.author_name}
                      </span>
                    </div>

                    {previewIngredients.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4">
                        <h3 className="text-xs font-bold text-muted-foreground">
                          أبرز المكوّنات
                        </h3>
                        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                          {previewIngredients.map((item, idx) => (
                            <li key={item.id ?? idx} className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                              />
                              <span className="truncate">{formatIngredientLine(item)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <Button asChild className="gap-1.5">
                        <Link href={pickedRecipe.url}>عرض الوصفة الكاملة</Link>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void pickRecipe(false)}
                        disabled={picking}
                        className="gap-1.5"
                      >
                        <Shuffle className="h-4 w-4" aria-hidden="true" />
                        اقتراح آخر
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShareOpen(true)}
                        className="gap-1.5"
                      >
                        <Share2 className="h-4 w-4" aria-hidden="true" />
                        مشاركة
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </PageBody>
      </div>

      {pickedRecipe && (
        <ShareRecipeDialog
          recipe={pickedRecipe}
          open={shareOpen}
          onOpenChange={setShareOpen}
        />
      )}
    </MainLayout>
  );
}
