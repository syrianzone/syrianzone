import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/Components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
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
import { Switch } from '@/Components/ui/switch';
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { PRESET_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  MealPlanPreset,
  MealPlanPresetType,
  RecipeAnonymousAuthor,
  RecipeCity,
  RecipeModuleSettings,
  RecipeTag,
} from '@/Domain/recipes/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';

export interface TaxonomyTabProps {
  cities: RecipeCity[];
  tags: RecipeTag[];
  anonymousAuthors: RecipeAnonymousAuthor[];
  presets: MealPlanPreset[];
  settings: RecipeModuleSettings;
  onCitiesChange: (cities: RecipeCity[]) => void;
  onTagsChange: (tags: RecipeTag[]) => void;
  onAnonymousAuthorsChange: (authors: RecipeAnonymousAuthor[]) => void;
  onPresetsChange: (presets: MealPlanPreset[]) => void;
  onSettingsChange: (settings: RecipeModuleSettings) => void;
}

type SectionKey = 'cities' | 'tags' | 'authors' | 'presets' | 'settings';

export function TaxonomyTab({
  cities,
  tags,
  anonymousAuthors,
  presets,
  settings,
  onCitiesChange,
  onTagsChange,
  onAnonymousAuthorsChange,
  onPresetsChange,
  onSettingsChange,
}: TaxonomyTabProps) {
  const can = useCan();
  const canEdit = can('recipes.edit');
  const canDelete = can('recipes.delete');
  const canAi = can('recipes.ai');

  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    cities: true,
    tags: true,
    authors: false,
    presets: true,
    settings: true,
  });

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // City dialog state
  const [cityDialogOpen, setCityDialogOpen] = useState(false);
  const [editingCity, setEditingCity] = useState<RecipeCity | null>(null);
  const [cityForm, setCityForm] = useState({
    name: '',
    slug: '',
    governorate_id: '',
    description: '',
  });
  const [cityErrors, setCityErrors] = useState<Record<string, string>>({});
  const [citySaving, setCitySaving] = useState(false);

  // Tag dialog state
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<RecipeTag | null>(null);
  const [tagForm, setTagForm] = useState({ name: '', slug: '' });
  const [tagErrors, setTagErrors] = useState<Record<string, string>>({});
  const [tagSaving, setTagSaving] = useState(false);

  // Anonymous author dialog state
  const [authorDialogOpen, setAuthorDialogOpen] = useState(false);
  const [authorForm, setAuthorForm] = useState({ name: '', bio: '' });
  const [authorErrors, setAuthorErrors] = useState<Record<string, string>>({});
  const [authorSaving, setAuthorSaving] = useState(false);

  // Preset dialog state
  const [presetDialogOpen, setPresetDialogOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<MealPlanPreset | null>(null);
  const [presetForm, setPresetForm] = useState({
    name: '',
    slug: '',
    description: '',
    start_date: '',
    end_date: '',
    type: 'custom' as MealPlanPresetType,
    is_active: true,
  });
  const [presetErrors, setPresetErrors] = useState<Record<string, string>>({});
  const [presetSaving, setPresetSaving] = useState(false);

  // Settings form state (synced when parent settings update)
  const [defaultCityId, setDefaultCityId] = useState<string>(
    settings.default_city_id !== null ? String(settings.default_city_id) : 'none',
  );
  const [randomizerTagIds, setRandomizerTagIds] = useState<number[]>(settings.randomizer_tag_ids);
  const [geminiModel, setGeminiModel] = useState<string>(settings.gemini_model);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsErrors, setSettingsErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setDefaultCityId(settings.default_city_id !== null ? String(settings.default_city_id) : 'none');
    setRandomizerTagIds(settings.randomizer_tag_ids);
    setGeminiModel(settings.gemini_model);
  }, [settings]);

  // ---------------------------------------------------------------------------
  // City Handlers
  // ---------------------------------------------------------------------------
  const openCreateCity = () => {
    setEditingCity(null);
    setCityForm({ name: '', slug: '', governorate_id: '', description: '' });
    setCityErrors({});
    setCityDialogOpen(true);
  };

  const openEditCity = (city: RecipeCity) => {
    setEditingCity(city);
    setCityForm({
      name: city.name,
      slug: city.slug,
      governorate_id: city.governorate_id ?? '',
      description: city.description ?? '',
    });
    setCityErrors({});
    setCityDialogOpen(true);
  };

  const handleSaveCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityForm.name.trim()) {
      setCityErrors({ name: 'يرجى إدخال اسم المدينة.' });
      return;
    }

    setCitySaving(true);
    setCityErrors({});
    try {
      const payload = {
        name: cityForm.name.trim(),
        slug: cityForm.slug.trim() || null,
        governorate_id: cityForm.governorate_id.trim() || null,
        description: cityForm.description.trim() || null,
      };
      if (editingCity) {
        const updated = await recipesApi.adminUpdateCity(editingCity.id, payload);
        onCitiesChange(cities.map((c) => (c.id === updated.id ? updated : c)));
        notify.success('تم تحديث المدينة بنجاح.');
      } else {
        const created = await recipesApi.adminCreateCity(payload);
        onCitiesChange([...cities, created]);
        notify.success('تمت إضافة المدينة بنجاح.');
      }
      setCityDialogOpen(false);
    } catch (err) {
      setCityErrors(apiFieldErrors(err, { arabicOnly: true }));
      notify.error(apiErrorMessage(err, 'تعذّر حفظ المدينة.'));
    } finally {
      setCitySaving(false);
    }
  };

  const handleDeleteCity = async (city: RecipeCity) => {
    const ok = await confirmDialog({
      title: `حذف مدينة «${city.name}»؟`,
      description: 'لن يتمكن المساهمون من اختيار هذه المدينة بعد حذفها.',
      destructive: true,
      confirmText: 'حذف',
    });
    if (!ok) return;

    try {
      await recipesApi.adminDeleteCity(city.id);
      onCitiesChange(cities.filter((c) => c.id !== city.id));
      notify.success('تم حذف المدينة بنجاح.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف المدينة.'));
    }
  };

  // ---------------------------------------------------------------------------
  // Tag Handlers
  // ---------------------------------------------------------------------------
  const openCreateTag = () => {
    setEditingTag(null);
    setTagForm({ name: '', slug: '' });
    setTagErrors({});
    setTagDialogOpen(true);
  };

  const openEditTag = (tag: RecipeTag) => {
    setEditingTag(tag);
    setTagForm({ name: tag.name, slug: tag.slug });
    setTagErrors({});
    setTagDialogOpen(true);
  };

  const handleSaveTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tagForm.name.trim()) {
      setTagErrors({ name: 'يرجى إدخال اسم الوسم.' });
      return;
    }

    setTagSaving(true);
    setTagErrors({});
    try {
      const payload = {
        name: tagForm.name.trim(),
        slug: tagForm.slug.trim() || null,
      };
      if (editingTag) {
        const updated = await recipesApi.adminUpdateTag(editingTag.id, payload);
        onTagsChange(tags.map((t) => (t.id === updated.id ? updated : t)));
        notify.success('تم تحديث الوسم بنجاح.');
      } else {
        const created = await recipesApi.adminCreateTag(payload);
        onTagsChange([...tags, created]);
        notify.success('تمت إضافة الوسم بنجاح.');
      }
      setTagDialogOpen(false);
    } catch (err) {
      setTagErrors(apiFieldErrors(err, { arabicOnly: true }));
      notify.error(apiErrorMessage(err, 'تعذّر حفظ الوسم.'));
    } finally {
      setTagSaving(false);
    }
  };

  const handleDeleteTag = async (tag: RecipeTag) => {
    const ok = await confirmDialog({
      title: `حذف الوسم «${tag.name}»؟`,
      description: 'سيُزال هذا الوسم من جميع الوصفات المرتبطة به.',
      destructive: true,
      confirmText: 'حذف',
    });
    if (!ok) return;

    try {
      await recipesApi.adminDeleteTag(tag.id);
      onTagsChange(tags.filter((t) => t.id !== tag.id));
      notify.success('تم حذف الوسم بنجاح.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف الوسم.'));
    }
  };

  // ---------------------------------------------------------------------------
  // Anonymous Author Handlers
  // ---------------------------------------------------------------------------
  const openCreateAuthor = () => {
    setAuthorForm({ name: '', bio: '' });
    setAuthorErrors({});
    setAuthorDialogOpen(true);
  };

  const handleSaveAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorForm.name.trim()) {
      setAuthorErrors({ name: 'يرجى إدخال اسم المؤلف المجهول.' });
      return;
    }

    setAuthorSaving(true);
    setAuthorErrors({});
    try {
      const created = await recipesApi.adminCreateAnonymousAuthor({
        name: authorForm.name.trim(),
        bio: authorForm.bio.trim() || null,
      });
      onAnonymousAuthorsChange([...anonymousAuthors, created]);
      notify.success('تمت إضافة المؤلف المجهول بنجاح.');
      setAuthorDialogOpen(false);
    } catch (err) {
      setAuthorErrors(apiFieldErrors(err, { arabicOnly: true }));
      notify.error(apiErrorMessage(err, 'تعذّر إضافة المؤلف المجهول.'));
    } finally {
      setAuthorSaving(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Preset Handlers
  // ---------------------------------------------------------------------------
  const openCreatePreset = () => {
    setEditingPreset(null);
    setPresetForm({
      name: '',
      slug: '',
      description: '',
      start_date: '',
      end_date: '',
      type: 'custom',
      is_active: true,
    });
    setPresetErrors({});
    setPresetDialogOpen(true);
  };

  const openEditPreset = (preset: MealPlanPreset) => {
    setEditingPreset(preset);
    setPresetForm({
      name: preset.name,
      slug: preset.slug,
      description: preset.description ?? '',
      start_date: preset.start_date,
      end_date: preset.end_date,
      type: preset.type,
      is_active: preset.is_active,
    });
    setPresetErrors({});
    setPresetDialogOpen(true);
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const localErrors: Record<string, string> = {};
    if (!presetForm.name.trim()) localErrors.name = 'يرجى إدخال اسم القالب.';
    if (!presetForm.start_date) localErrors.start_date = 'يرجى تحديد تاريخ البداية.';
    if (!presetForm.end_date) localErrors.end_date = 'يرجى تحديد تاريخ النهاية.';
    if (presetForm.start_date && presetForm.end_date && presetForm.end_date < presetForm.start_date) {
      localErrors.end_date = 'تاريخ النهاية يجب أن يكون مساوياً لتاريخ البداية أو بعده.';
    }
    if (Object.keys(localErrors).length > 0) {
      setPresetErrors(localErrors);
      return;
    }

    setPresetSaving(true);
    setPresetErrors({});
    try {
      const payload = {
        name: presetForm.name.trim(),
        slug: presetForm.slug.trim() || null,
        description: presetForm.description.trim() || null,
        start_date: presetForm.start_date,
        end_date: presetForm.end_date,
        type: presetForm.type,
        is_active: presetForm.is_active,
      };
      if (editingPreset) {
        const updated = await recipesApi.adminUpdatePreset(editingPreset.id, payload);
        onPresetsChange(presets.map((p) => (p.id === updated.id ? updated : p)));
        notify.success('تم تحديث قالب خطة الوجبات بنجاح.');
      } else {
        const created = await recipesApi.adminCreatePreset(payload);
        onPresetsChange([...presets, created]);
        notify.success('تم إنشاء قالب خطة الوجبات بنجاح.');
      }
      setPresetDialogOpen(false);
    } catch (err) {
      setPresetErrors(apiFieldErrors(err, { arabicOnly: true }));
      notify.error(apiErrorMessage(err, 'تعذّر حفظ قالب خطة الوجبات.'));
    } finally {
      setPresetSaving(false);
    }
  };

  const handleDeletePreset = async (preset: MealPlanPreset) => {
    const ok = await confirmDialog({
      title: `حذف قالب «${preset.name}»؟`,
      description: 'سيُحذف القالب ولن يظهر في قوالب خطط الوجبات الجديدة.',
      destructive: true,
      confirmText: 'حذف',
    });
    if (!ok) return;

    try {
      await recipesApi.adminDeletePreset(preset.id);
      onPresetsChange(presets.filter((p) => p.id !== preset.id));
      notify.success('تم حذف قالب خطة الوجبات بنجاح.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف القالب.'));
    }
  };

  // ---------------------------------------------------------------------------
  // Settings Handler
  // ---------------------------------------------------------------------------
  const toggleRandomizerTag = (tagId: number) => {
    setRandomizerTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSaving(true);
    setSettingsErrors({});
    try {
      const updated = await recipesApi.adminUpdateSettings({
        default_city_id: defaultCityId !== 'none' ? Number(defaultCityId) : null,
        gemini_model: geminiModel.trim() || undefined,
        randomizer_tag_ids: randomizerTagIds,
      });
      onSettingsChange(updated);
      notify.success('تم تحديث إعدادات الوحدة بنجاح.');
    } catch (err) {
      setSettingsErrors(apiFieldErrors(err, { arabicOnly: true }));
      notify.error(apiErrorMessage(err, 'تعذّر حفظ الإعدادات.'));
    } finally {
      setSettingsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Cities */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <button
            type="button"
            aria-expanded={openSections.cities}
            onClick={() => toggleSection('cities')}
            className="flex min-w-0 flex-1 items-center gap-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {openSections.cities ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <CardTitle className="text-base">
                المدن والمناطق ({toWesternDigits(cities.length)})
              </CardTitle>
              <CardDescription>تحديد المدن السورية المرتبطة بالوصفات وعدد الوصفات في كل مدينة.</CardDescription>
            </div>
          </button>
          {canEdit && (
            <Button type="button" size="sm" onClick={openCreateCity}>
              <Plus className="me-1 h-4 w-4" aria-hidden="true" />
              إضافة مدينة
            </Button>
          )}
        </CardHeader>
        {openSections.cities && (
          <CardContent className="space-y-2">
            {cities.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد مدن مضافة بعد.</p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {cities.map((city) => (
                  <div
                    key={city.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{city.name}</span>
                        <Badge variant="secondary" className="tabular-nums">
                          {toWesternDigits(city.recipes_count)} وصفة
                        </Badge>
                        {city.governorate_id && (
                          <Badge variant="outline" dir="ltr">
                            {city.governorate_id}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground" dir="ltr">
                        /{city.slug}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {canEdit && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`تعديل ${city.name}`}
                          onClick={() => openEditCity(city)}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`حذف ${city.name}`}
                          onClick={() => handleDeleteCity(city)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* 2. Tags */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <button
            type="button"
            aria-expanded={openSections.tags}
            onClick={() => toggleSection('tags')}
            className="flex min-w-0 flex-1 items-center gap-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {openSections.tags ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <CardTitle className="text-base">
                الوسوم ({toWesternDigits(tags.length)})
              </CardTitle>
              <CardDescription>تصنيفات الوصفات المستخدمة في البحث والوسم التلقائي.</CardDescription>
            </div>
          </button>
          {canEdit && (
            <Button type="button" size="sm" onClick={openCreateTag}>
              <Plus className="me-1 h-4 w-4" aria-hidden="true" />
              إضافة وسم
            </Button>
          )}
        </CardHeader>
        {openSections.tags && (
          <CardContent>
            {tags.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد وسوم مضافة بعد.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {tags.map((tag) => (
                  <div
                    key={tag.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">#{tag.name}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {toWesternDigits(tag.recipes_count)} وصفة
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`تعديل وسم ${tag.name}`}
                          onClick={() => openEditTag(tag)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`حذف وسم ${tag.name}`}
                          onClick={() => handleDeleteTag(tag)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* 3. Anonymous Authors */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <button
            type="button"
            aria-expanded={openSections.authors}
            onClick={() => toggleSection('authors')}
            className="flex min-w-0 flex-1 items-center gap-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {openSections.authors ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <CardTitle className="text-base">
                المؤلفون المجهولون ({toWesternDigits(anonymousAuthors.length)})
              </CardTitle>
              <CardDescription>أسماء تحريرية تُنسب إليها الوصفات المنشورة بدون حساب شخصي ظاهر.</CardDescription>
            </div>
          </button>
          {canEdit && (
            <Button type="button" size="sm" onClick={openCreateAuthor}>
              <Plus className="me-1 h-4 w-4" aria-hidden="true" />
              إضافة مؤلف
            </Button>
          )}
        </CardHeader>
        {openSections.authors && (
          <CardContent>
            {anonymousAuthors.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا يوجد مؤلفون مجهولون بعد.</p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {anonymousAuthors.map((author) => (
                  <div
                    key={author.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-foreground">{author.name}</p>
                      {author.bio && (
                        <p className="text-xs text-muted-foreground">{author.bio}</p>
                      )}
                    </div>
                    <Badge variant="secondary" className="tabular-nums">
                      {toWesternDigits(author.recipes_count)} وصفة
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* 4. Meal Plan Presets */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <button
            type="button"
            aria-expanded={openSections.presets}
            onClick={() => toggleSection('presets')}
            className="flex min-w-0 flex-1 items-center gap-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {openSections.presets ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <CardTitle className="text-base">
                قوالب خطط الوجبات ({toWesternDigits(presets.length)})
              </CardTitle>
              <CardDescription>فترات زمنية جاهزة مثل رمضان أو المواسم لتسهيل إنشاء الخطط.</CardDescription>
            </div>
          </button>
          {canEdit && (
            <Button type="button" size="sm" onClick={openCreatePreset}>
              <Plus className="me-1 h-4 w-4" aria-hidden="true" />
              إضافة قالب
            </Button>
          )}
        </CardHeader>
        {openSections.presets && (
          <CardContent>
            {presets.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد قوالب مضافة بعد.</p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{preset.name}</span>
                        <Badge variant="outline">{PRESET_TYPE_LABELS[preset.type]}</Badge>
                        <Badge variant={preset.is_active ? 'success' : 'secondary'}>
                          {preset.is_active ? 'نشط' : 'غير نشط'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatGregorianSyrianShort(preset.start_date)} — {formatGregorianSyrianShort(preset.end_date)} ({toWesternDigits(preset.days_count)} يوم)
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {canEdit && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`تعديل قالب ${preset.name}`}
                          onClick={() => openEditPreset(preset)}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`حذف قالب ${preset.name}`}
                          onClick={() => handleDeletePreset(preset)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* 5. Module Settings */}
      {(canEdit || canAi) && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
            <button
              type="button"
              aria-expanded={openSections.settings}
              onClick={() => toggleSection('settings')}
              className="flex min-w-0 flex-1 items-center gap-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              {openSections.settings ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <CardTitle className="text-base">إعدادات الوحدة</CardTitle>
                <CardDescription>المدينة الافتراضية، وسوم الاختيار العشوائي، ونموذج Gemini الافتراضي.</CardDescription>
              </div>
            </button>
          </CardHeader>
          {openSections.settings && (
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="settings-default-city">المدينة الافتراضية</Label>
                    <Select
                      value={defaultCityId}
                      onValueChange={setDefaultCityId}
                      disabled={!canEdit}
                    >
                      <SelectTrigger id="settings-default-city">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">بدون مدينة افتراضية</SelectItem>
                        {cities.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError id="settings-default-city-error" message={settingsErrors.default_city_id} />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-gemini-model">نموذج Gemini الافتراضي</Label>
                    <Input
                      id="settings-gemini-model"
                      dir="ltr"
                      value={geminiModel}
                      disabled={!canEdit}
                      onChange={(e) => setGeminiModel(e.target.value)}
                      placeholder="gemini-2.5-flash"
                      {...fieldA11y('settings-gemini-model-error', settingsErrors.gemini_model)}
                    />
                    <FieldError id="settings-gemini-model-error" message={settingsErrors.gemini_model} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>وسوم المقترح العشوائي الافتراضية</Label>
                  {tags.length === 0 ? (
                    <p className="text-xs text-muted-foreground">لا توجد وسوم متاحة.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => {
                        const active = randomizerTagIds.includes(tag.id);
                        return (
                          <FilterChip
                            key={tag.id}
                            active={active}
                            disabled={!canEdit}
                            onClick={() => toggleRandomizerTag(tag.id)}
                          >
                            #{tag.name}
                          </FilterChip>
                        );
                      })}
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={settingsSaving}>
                      {settingsSaving ? (
                        <Loader2 className="me-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
                      )}
                      حفظ الإعدادات
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          )}
        </Card>
      )}

      {/* City Dialog */}
      <Dialog open={cityDialogOpen} onOpenChange={setCityDialogOpen}>
        <DialogContent dir="rtl">
          <form onSubmit={handleSaveCity} className="space-y-4">
            <DialogHeader className="text-start">
              <DialogTitle>{editingCity ? 'تعديل المدينة' : 'إضافة مدينة جديدة'}</DialogTitle>
              <DialogDescription>
                أدخل اسم المدينة والمعرّف والمحافظة المرتبطة بها.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="city-name">الاسم</Label>
                <Input
                  id="city-name"
                  value={cityForm.name}
                  onChange={(e) => setCityForm((f) => ({ ...f, name: e.target.value }))}
                  {...fieldA11y('city-name-error', cityErrors.name)}
                />
                <FieldError id="city-name-error" message={cityErrors.name} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="city-slug">المعرّف (اختياري)</Label>
                  <Input
                    id="city-slug"
                    dir="ltr"
                    value={cityForm.slug}
                    placeholder="damascus"
                    onChange={(e) => setCityForm((f) => ({ ...f, slug: e.target.value }))}
                    {...fieldA11y('city-slug-error', cityErrors.slug)}
                  />
                  <FieldError id="city-slug-error" message={cityErrors.slug} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="city-governorate">معرّف المحافظة (اختياري)</Label>
                  <Input
                    id="city-governorate"
                    dir="ltr"
                    value={cityForm.governorate_id}
                    placeholder="damascus"
                    onChange={(e) => setCityForm((f) => ({ ...f, governorate_id: e.target.value }))}
                    {...fieldA11y('city-governorate-error', cityErrors.governorate_id)}
                  />
                  <FieldError id="city-governorate-error" message={cityErrors.governorate_id} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city-description">الوصف (اختياري)</Label>
                <Textarea
                  id="city-description"
                  rows={3}
                  value={cityForm.description}
                  onChange={(e) => setCityForm((f) => ({ ...f, description: e.target.value }))}
                  {...fieldA11y('city-description-error', cityErrors.description)}
                />
                <FieldError id="city-description-error" message={cityErrors.description} />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setCityDialogOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={citySaving}>
                {citySaving ? 'جارٍ الحفظ...' : 'حفظ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Tag Dialog */}
      <Dialog open={tagDialogOpen} onOpenChange={setTagDialogOpen}>
        <DialogContent dir="rtl">
          <form onSubmit={handleSaveTag} className="space-y-4">
            <DialogHeader className="text-start">
              <DialogTitle>{editingTag ? 'تعديل الوسم' : 'إضافة وسم جديد'}</DialogTitle>
              <DialogDescription>
                الوسوم تساعد الزوار على تصفية الوصفات حسب النوع والمكونات.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="tag-name">اسم الوسم</Label>
                <Input
                  id="tag-name"
                  value={tagForm.name}
                  onChange={(e) => setTagForm((f) => ({ ...f, name: e.target.value }))}
                  {...fieldA11y('tag-name-error', tagErrors.name)}
                />
                <FieldError id="tag-name-error" message={tagErrors.name} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tag-slug">المعرّف (اختياري)</Label>
                <Input
                  id="tag-slug"
                  dir="ltr"
                  value={tagForm.slug}
                  placeholder="main-dishes"
                  onChange={(e) => setTagForm((f) => ({ ...f, slug: e.target.value }))}
                  {...fieldA11y('tag-slug-error', tagErrors.slug)}
                />
                <FieldError id="tag-slug-error" message={tagErrors.slug} />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setTagDialogOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={tagSaving}>
                {tagSaving ? 'جارٍ الحفظ...' : 'حفظ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Anonymous Author Dialog */}
      <Dialog open={authorDialogOpen} onOpenChange={setAuthorDialogOpen}>
        <DialogContent dir="rtl">
          <form onSubmit={handleSaveAuthor} className="space-y-4">
            <DialogHeader className="text-start">
              <DialogTitle>إضافة مؤلف مجهول</DialogTitle>
              <DialogDescription>
                أنشئ اسماً تحريرياً يمكن نسب الوصفات المجهولة إليه.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="author-name">الاسم</Label>
                <Input
                  id="author-name"
                  value={authorForm.name}
                  onChange={(e) => setAuthorForm((f) => ({ ...f, name: e.target.value }))}
                  {...fieldA11y('author-name-error', authorErrors.name)}
                />
                <FieldError id="author-name-error" message={authorErrors.name} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="author-bio">نبذة مختصرة (اختياري)</Label>
                <Textarea
                  id="author-bio"
                  rows={3}
                  value={authorForm.bio}
                  onChange={(e) => setAuthorForm((f) => ({ ...f, bio: e.target.value }))}
                  {...fieldA11y('author-bio-error', authorErrors.bio)}
                />
                <FieldError id="author-bio-error" message={authorErrors.bio} />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setAuthorDialogOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={authorSaving}>
                {authorSaving ? 'جارٍ الإضافة...' : 'إضافة'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preset Dialog */}
      <Dialog open={presetDialogOpen} onOpenChange={setPresetDialogOpen}>
        <DialogContent dir="rtl">
          <form onSubmit={handleSavePreset} className="space-y-4">
            <DialogHeader className="text-start">
              <DialogTitle>{editingPreset ? 'تعديل قالب خطة الوجبات' : 'إضافة قالب خطة وجبات'}</DialogTitle>
              <DialogDescription>
                حدّد اسم القالب ونوعه والنطاق الزمني المخصص له.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="preset-name">اسم القالب</Label>
                <Input
                  id="preset-name"
                  value={presetForm.name}
                  onChange={(e) => setPresetForm((f) => ({ ...f, name: e.target.value }))}
                  {...fieldA11y('preset-name-error', presetErrors.name)}
                />
                <FieldError id="preset-name-error" message={presetErrors.name} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="preset-type">النوع</Label>
                  <Select
                    value={presetForm.type}
                    onValueChange={(v) => setPresetForm((f) => ({ ...f, type: v as MealPlanPresetType }))}
                  >
                    <SelectTrigger id="preset-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ramadan">رمضاني</SelectItem>
                      <SelectItem value="custom">مخصص</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="preset-slug">المعرّف (اختياري)</Label>
                  <Input
                    id="preset-slug"
                    dir="ltr"
                    value={presetForm.slug}
                    onChange={(e) => setPresetForm((f) => ({ ...f, slug: e.target.value }))}
                    {...fieldA11y('preset-slug-error', presetErrors.slug)}
                  />
                  <FieldError id="preset-slug-error" message={presetErrors.slug} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="preset-start">تاريخ البداية</Label>
                  <Input
                    id="preset-start"
                    type="date"
                    dir="ltr"
                    value={presetForm.start_date}
                    onChange={(e) => setPresetForm((f) => ({ ...f, start_date: e.target.value }))}
                    {...fieldA11y('preset-start-error', presetErrors.start_date)}
                  />
                  <FieldError id="preset-start-error" message={presetErrors.start_date} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="preset-end">تاريخ النهاية</Label>
                  <Input
                    id="preset-end"
                    type="date"
                    dir="ltr"
                    value={presetForm.end_date}
                    onChange={(e) => setPresetForm((f) => ({ ...f, end_date: e.target.value }))}
                    {...fieldA11y('preset-end-error', presetErrors.end_date)}
                  />
                  <FieldError id="preset-end-error" message={presetErrors.end_date} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="preset-description">الوصف (اختياري)</Label>
                <Textarea
                  id="preset-description"
                  rows={2}
                  value={presetForm.description}
                  onChange={(e) => setPresetForm((f) => ({ ...f, description: e.target.value }))}
                  {...fieldA11y('preset-description-error', presetErrors.description)}
                />
                <FieldError id="preset-description-error" message={presetErrors.description} />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <Label htmlFor="preset-active" className="cursor-pointer">
                  قالب نشط ومتاح للمستخدمين
                </Label>
                <Switch
                  id="preset-active"
                  checked={presetForm.is_active}
                  onCheckedChange={(checked) => setPresetForm((f) => ({ ...f, is_active: checked }))}
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setPresetDialogOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={presetSaving}>
                {presetSaving ? 'جارٍ الحفظ...' : 'حفظ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
