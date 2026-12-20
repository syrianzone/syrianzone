import { api as client, API_V1, pageOf, type ApiEnvelope, type PaginatedEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type {
  AdminRecipeDetail,
  AdminRecipeSummary,
  MealPlan,
  MealPlanEntry,
  MealPlanEntryType,
  MealPlanPreset,
  MealPlanPresetType,
  PaginatedList,
  RecipeAiBulkTagResult,
  RecipeAiModelsPayload,
  RecipeAiProcessResult,
  RecipeAnonymousAuthor,
  RecipeAuthorProfile,
  RecipeBrowseFilters,
  RecipeBulkImportResult,
  RecipeCity,
  RecipeDetail,
  RecipeFormPayload,
  RecipeIngredientOption,
  RecipeList,
  RecipeListStatus,
  RecipeListWithIds,
  RecipeModuleSettings,
  RecipeOfTheDayItem,
  RecipeRandomizerInput,
  RecipeRandomizerResult,
  RecipeReport,
  RecipeReportStatus,
  RecipeReportTargetType,
  RecipeReportType,
  RecipeRevision,
  RecipeStatus,
  RecipeSummary,
  RecipeTag,
  RecipeVariationsResult,
} from './types';

export type RecipeOfTheDayWire = NonNullable<
  paths['/v1/recipes/today']['get']['responses'][200]['content']['application/json']['data']
>;
export type RecipeCityWire = NonNullable<
  paths['/v1/recipes/cities']['get']['responses'][200]['content']['application/json']['data']
>[number];
export type RecipeTagWire = NonNullable<
  paths['/v1/recipes/tags']['get']['responses'][200]['content']['application/json']['data']
>[number];

const recipesBase = `${API_V1}/recipes`;
const listsBase = `${API_V1}/recipe-lists`;
const mealPlansBase = `${API_V1}/meal-plans`;
const reportsBase = `${API_V1}/recipe-reports`;
const adminBase = `${API_V1}/admin/recipes`;

/**
 * Serialize a recipe create/update payload into `FormData` when a file upload
 * is present. Uses Laravel-compatible bracketed keys and `_method=PUT` on
 * updates because PHP does not populate `$_FILES` for raw `PUT` requests.
 */
export function buildRecipeFormData(
  payload: Partial<RecipeFormPayload>,
  isUpdate = false,
): FormData {
  const form = new FormData();

  if (isUpdate) {
    form.append('_method', 'PUT');
  }

  if (payload.name !== undefined) {
    form.append('name', payload.name);
  }
  if (payload.description !== undefined) {
    form.append('description', payload.description ?? '');
  }
  if (payload.servings !== undefined) {
    form.append('servings', payload.servings ?? '');
  }
  if (payload.difficulty !== undefined) {
    form.append('difficulty', payload.difficulty);
  }
  if (payload.recipe_city_id !== undefined) {
    form.append('recipe_city_id', payload.recipe_city_id === null ? '' : String(payload.recipe_city_id));
  }
  if (typeof payload.is_anonymous === 'boolean') {
    form.append('is_anonymous', payload.is_anonymous ? '1' : '0');
  }
  if (payload.anonymous_author_id !== undefined) {
    form.append(
      'anonymous_author_id',
      payload.anonymous_author_id === null ? '' : String(payload.anonymous_author_id),
    );
  }
  if (payload.status !== undefined) {
    form.append('status', payload.status);
  }
  if (payload.change_summary !== undefined && payload.change_summary !== null) {
    form.append('change_summary', payload.change_summary);
  }
  if (typeof payload.remove_image === 'boolean') {
    form.append('remove_image', payload.remove_image ? '1' : '0');
  }

  if (Array.isArray(payload.time_needed)) {
    if (payload.time_needed.length === 0) {
      form.append('time_needed', '[]');
    } else {
      payload.time_needed.forEach((entry, index) => {
        form.append(`time_needed[${index}][label]`, entry.label);
        form.append(`time_needed[${index}][value]`, entry.value);
      });
    }
  }

  payload.steps?.forEach((group, groupIndex) => {
    if (group.name) {
      form.append(`steps[${groupIndex}][name]`, group.name);
    }
    group.items.forEach((step, itemIndex) => {
      form.append(`steps[${groupIndex}][items][${itemIndex}]`, step);
    });
  });

  if (Array.isArray(payload.ingredients)) {
    if (payload.ingredients.length === 0) {
      form.append('ingredients', '[]');
    } else {
      payload.ingredients.forEach((group, groupIndex) => {
        if (group.name) {
          form.append(`ingredients[${groupIndex}][name]`, group.name);
        }
        group.items.forEach((item, itemIndex) => {
          form.append(`ingredients[${groupIndex}][items][${itemIndex}][name]`, item.name);
          if (item.amount !== undefined && item.amount !== null && item.amount !== '') {
            form.append(`ingredients[${groupIndex}][items][${itemIndex}][amount]`, item.amount);
          }
          if (item.unit !== undefined && item.unit !== null && item.unit !== '') {
            form.append(`ingredients[${groupIndex}][items][${itemIndex}][unit]`, item.unit);
          }
          if (item.descriptor !== undefined && item.descriptor !== null && item.descriptor !== '') {
            form.append(`ingredients[${groupIndex}][items][${itemIndex}][descriptor]`, item.descriptor);
          }
        });
      });
    }
  }

  if (Array.isArray(payload.tag_ids)) {
    if (payload.tag_ids.length === 0) {
      form.append('tag_ids', '[]');
    } else {
      payload.tag_ids.forEach((tagId, index) => {
        form.append(`tag_ids[${index}]`, String(tagId));
      });
    }
  }

  if (payload.image instanceof File) {
    form.append('image', payload.image);
  }

  return form;
}

function stripNonFileImage(payload: Partial<RecipeFormPayload>): Record<string, unknown> {
  const { image: _image, ...rest } = payload;
  return rest;
}

export const recipesApi = {
  // ---------------------------------------------------------------------------
  // Public & Contributor Recipes
  // ---------------------------------------------------------------------------
  async list(filters: RecipeBrowseFilters = {}): Promise<PaginatedList<RecipeSummary>> {
    return pageOf(
      await client.get<PaginatedEnvelope<RecipeSummary>>(recipesBase, {
        params: filters as Record<string, unknown>,
      }),
    );
  },

  async ofTheDay(): Promise<RecipeOfTheDayItem> {
    return (await client.get<ApiEnvelope<RecipeOfTheDayItem>>(`${recipesBase}/today`)).data;
  },

  async cities(): Promise<RecipeCity[]> {
    return (await client.get<ApiEnvelope<RecipeCity[]>>(`${recipesBase}/cities`)).data ?? [];
  },

  async tags(): Promise<RecipeTag[]> {
    return (await client.get<ApiEnvelope<RecipeTag[]>>(`${recipesBase}/tags`)).data ?? [];
  },

  async searchIngredients(q = '', limit = 15): Promise<RecipeIngredientOption[]> {
    return (
      (
        await client.get<ApiEnvelope<RecipeIngredientOption[]>>(`${recipesBase}/ingredients`, {
          params: { q, limit },
        })
      ).data ?? []
    );
  },

  async random(input: RecipeRandomizerInput = {}): Promise<RecipeRandomizerResult> {
    return (await client.post<ApiEnvelope<RecipeRandomizerResult>>(`${recipesBase}/random`, input)).data;
  },

  async author(
    userId: number,
    params: { page?: number; per_page?: number } = {},
  ): Promise<{ author: RecipeAuthorProfile | null; approved_count: number; recipes: PaginatedList<RecipeSummary> }> {
    const res = await client.get<
      ApiEnvelope<
        RecipeSummary[],
        Record<string, never>,
        { pagination: PaginatedList<RecipeSummary>; author: RecipeAuthorProfile; approved_count: number }
      >
    >(`${recipesBase}/authors/${userId}`, { params });

    return {
      author: res.meta?.author ?? null,
      approved_count: res.meta?.approved_count ?? 0,
      recipes: pageOf(res as unknown as PaginatedEnvelope<RecipeSummary>),
    };
  },

  async variations(slug: string): Promise<RecipeVariationsResult> {
    return (
      await client.get<ApiEnvelope<RecipeVariationsResult>>(
        `${recipesBase}/${encodeURIComponent(slug)}/variations`,
      )
    ).data;
  },

  async show(slug: string): Promise<RecipeDetail> {
    return (
      await client.get<ApiEnvelope<RecipeDetail>>(`${recipesBase}/${encodeURIComponent(slug)}`)
    ).data;
  },

  async mine(params: { page?: number; per_page?: number } = {}): Promise<PaginatedList<RecipeSummary>> {
    return pageOf(await client.get<PaginatedEnvelope<RecipeSummary>>(`${API_V1}/me/recipes`, { params }));
  },

  async create(payload: RecipeFormPayload): Promise<RecipeDetail> {
    const body = payload.image instanceof File ? buildRecipeFormData(payload, false) : stripNonFileImage(payload);
    return (await client.post<ApiEnvelope<RecipeDetail>>(recipesBase, body)).data;
  },

  async update(id: number, payload: Partial<RecipeFormPayload>): Promise<RecipeDetail> {
    if (payload.image instanceof File) {
      return (
        await client.post<ApiEnvelope<RecipeDetail>>(
          `${recipesBase}/${id}`,
          buildRecipeFormData(payload, true),
        )
      ).data;
    }

    return (
      await client.put<ApiEnvelope<RecipeDetail>>(`${recipesBase}/${id}`, stripNonFileImage(payload))
    ).data;
  },

  async unpublish(id: number): Promise<RecipeDetail> {
    return (await client.post<ApiEnvelope<RecipeDetail>>(`${recipesBase}/${id}/unpublish`)).data;
  },

  async remove(id: number): Promise<void> {
    await client.delete(`${recipesBase}/${id}`);
  },

  async revisions(id: number): Promise<RecipeRevision[]> {
    return (await client.get<ApiEnvelope<RecipeRevision[]>>(`${recipesBase}/${id}/revisions`)).data ?? [];
  },

  async clearRevisions(id: number): Promise<{ deleted: number }> {
    return (await client.delete<ApiEnvelope<{ deleted: number }>>(`${recipesBase}/${id}/revisions`)).data;
  },

  // ---------------------------------------------------------------------------
  // Recipe Lists
  // ---------------------------------------------------------------------------
  async listPublicLists(params: { q?: string; page?: number; per_page?: number } = {}): Promise<PaginatedList<RecipeList>> {
    return pageOf(await client.get<PaginatedEnvelope<RecipeList>>(listsBase, { params }));
  },

  async getList(id: number): Promise<{ list: RecipeList; recipes: RecipeSummary[] }> {
    const res = await client.get<ApiEnvelope<RecipeList, { recipes: RecipeSummary[] }>>(`${listsBase}/${id}`);
    return {
      list: res.data,
      recipes: res.included?.recipes ?? [],
    };
  },

  async myLists(): Promise<RecipeListWithIds[]> {
    return (await client.get<ApiEnvelope<RecipeListWithIds[]>>(`${API_V1}/me/recipe-lists`)).data ?? [];
  },

  async createList(input: { name: string; description?: string | null }): Promise<RecipeList> {
    return (await client.post<ApiEnvelope<RecipeList>>(listsBase, input)).data;
  },

  async updateList(id: number, input: { name?: string; description?: string | null }): Promise<RecipeList> {
    return (await client.put<ApiEnvelope<RecipeList>>(`${listsBase}/${id}`, input)).data;
  },

  async deleteList(id: number): Promise<void> {
    await client.delete(`${listsBase}/${id}`);
  },

  async toggleRecipeInList(listId: number, recipeId: number): Promise<{ attached: boolean; list: RecipeList }> {
    return (
      await client.post<ApiEnvelope<{ attached: boolean; list: RecipeList }>>(
        `${listsBase}/${listId}/toggle-recipe`,
        { recipe_id: recipeId },
      )
    ).data;
  },

  async requestPublishList(listId: number): Promise<RecipeList> {
    return (await client.post<ApiEnvelope<RecipeList>>(`${listsBase}/${listId}/publish`)).data;
  },

  async unpublishList(listId: number): Promise<RecipeList> {
    return (await client.post<ApiEnvelope<RecipeList>>(`${listsBase}/${listId}/unpublish`)).data;
  },

  // ---------------------------------------------------------------------------
  // Meal Plans
  // ---------------------------------------------------------------------------
  async listMealPlanPresets(): Promise<MealPlanPreset[]> {
    return (await client.get<ApiEnvelope<MealPlanPreset[]>>(`${mealPlansBase}/presets`)).data ?? [];
  },

  async listPublicMealPlans(
    params: { q?: string; preset_id?: number; page?: number; per_page?: number } = {},
  ): Promise<PaginatedList<MealPlan>> {
    return pageOf(await client.get<PaginatedEnvelope<MealPlan>>(`${mealPlansBase}/public`, { params }));
  },

  async getSharedMealPlan(
    token: string,
  ): Promise<{ plan: MealPlan; entries: MealPlanEntry[]; preset: MealPlanPreset | null }> {
    const res = await client.get<ApiEnvelope<MealPlan, { entries: MealPlanEntry[]; preset: MealPlanPreset | null }>>(
      `${mealPlansBase}/shared/${encodeURIComponent(token)}`,
    );
    return {
      plan: res.data,
      entries: res.included?.entries ?? [],
      preset: res.included?.preset ?? null,
    };
  },

  async myMealPlans(): Promise<MealPlan[]> {
    return (await client.get<ApiEnvelope<MealPlan[]>>(`${API_V1}/me/meal-plans`)).data ?? [];
  },

  async createMealPlan(input: {
    name: string;
    description?: string | null;
    preset_id?: number | null;
    start_date?: string | null;
    end_date?: string | null;
    is_public?: boolean;
  }): Promise<MealPlan> {
    return (await client.post<ApiEnvelope<MealPlan>>(mealPlansBase, input)).data;
  },

  async getMealPlan(
    id: number,
  ): Promise<{ plan: MealPlan; entries: MealPlanEntry[]; preset: MealPlanPreset | null }> {
    const res = await client.get<ApiEnvelope<MealPlan, { entries: MealPlanEntry[]; preset: MealPlanPreset | null }>>(
      `${mealPlansBase}/${id}`,
    );
    return {
      plan: res.data,
      entries: res.included?.entries ?? [],
      preset: res.included?.preset ?? null,
    };
  },

  async updateMealPlan(
    id: number,
    input: Partial<{
      name: string;
      description: string | null;
      start_date: string;
      end_date: string;
      is_public: boolean;
      prune_out_of_range: boolean;
    }>,
  ): Promise<MealPlan> {
    return (await client.put<ApiEnvelope<MealPlan>>(`${mealPlansBase}/${id}`, input)).data;
  },

  async deleteMealPlan(id: number): Promise<void> {
    await client.delete(`${mealPlansBase}/${id}`);
  },

  async toggleMealPlanPublic(id: number): Promise<MealPlan> {
    return (await client.post<ApiEnvelope<MealPlan>>(`${mealPlansBase}/${id}/toggle-public`)).data;
  },

  async addMealPlanEntry(
    planId: number,
    input: {
      date: string;
      recipe_id?: number | null;
      custom_title?: string | null;
      notes?: string | null;
      meal_type?: MealPlanEntryType | null;
      sort_order?: number;
    },
  ): Promise<MealPlanEntry> {
    return (await client.post<ApiEnvelope<MealPlanEntry>>(`${mealPlansBase}/${planId}/entries`, input)).data;
  },

  async updateMealPlanEntry(
    planId: number,
    entryId: number,
    input: Partial<{
      date: string;
      recipe_id: number | null;
      custom_title: string | null;
      notes: string | null;
      meal_type: MealPlanEntryType | null;
      is_done: boolean;
      sort_order: number;
    }>,
  ): Promise<MealPlanEntry> {
    return (
      await client.put<ApiEnvelope<MealPlanEntry>>(`${mealPlansBase}/${planId}/entries/${entryId}`, input)
    ).data;
  },

  async toggleMealPlanEntry(planId: number, entryId: number): Promise<MealPlanEntry> {
    return (
      await client.post<ApiEnvelope<MealPlanEntry>>(`${mealPlansBase}/${planId}/entries/${entryId}/toggle`)
    ).data;
  },

  async deleteMealPlanEntry(planId: number, entryId: number): Promise<void> {
    await client.delete(`${mealPlansBase}/${planId}/entries/${entryId}`);
  },

  async randomFillMealPlan(
    planId: number,
    input: {
      meal_type?: MealPlanEntryType | null;
      city_slug?: string | null;
      tag_ids?: number[];
      overwrite_existing?: boolean;
    } = {},
  ): Promise<{ added: number; entries: MealPlanEntry[] }> {
    return (
      await client.post<ApiEnvelope<{ added: number; entries: MealPlanEntry[] }>>(
        `${mealPlansBase}/${planId}/random-fill`,
        input,
      )
    ).data;
  },

  // ---------------------------------------------------------------------------
  // Reports
  // ---------------------------------------------------------------------------
  async myReports(params: { page?: number; per_page?: number } = {}): Promise<PaginatedList<RecipeReport>> {
    return pageOf(await client.get<PaginatedEnvelope<RecipeReport>>(`${API_V1}/me/recipe-reports`, { params }));
  },

  async submitReport(input: {
    reportable_type: RecipeReportTargetType;
    reportable_id: number;
    type: RecipeReportType;
    message: string;
  }): Promise<RecipeReport> {
    return (await client.post<ApiEnvelope<RecipeReport>>(reportsBase, input)).data;
  },

  // ---------------------------------------------------------------------------
  // Admin Recipes, Moderation, Taxonomy, Presets, Settings, AI & Import
  // ---------------------------------------------------------------------------
  async adminListRecipes(
    params: {
      q?: string;
      status?: 'all' | 'needs_reapproval' | RecipeStatus;
      city_id?: number;
      tag_id?: number;
      per_page?: number;
      page?: number;
    } = {},
  ): Promise<PaginatedList<AdminRecipeSummary>> {
    return pageOf(await client.get<PaginatedEnvelope<AdminRecipeSummary>>(adminBase, { params }));
  },

  async adminGetRecipe(id: number): Promise<AdminRecipeDetail> {
    return (await client.get<ApiEnvelope<AdminRecipeDetail>>(`${adminBase}/${id}`)).data;
  },

  async adminApproveRecipe(id: number, expectedUpdatedAt?: string | null): Promise<RecipeDetail> {
    const body = expectedUpdatedAt ? { expected_updated_at: expectedUpdatedAt } : undefined;
    return (await client.post<ApiEnvelope<RecipeDetail>>(`${adminBase}/${id}/approve`, body)).data;
  },

  async adminRejectRecipe(id: number, reason: string): Promise<RecipeDetail> {
    return (await client.post<ApiEnvelope<RecipeDetail>>(`${adminBase}/${id}/reject`, { reason })).data;
  },

  async adminUnpublishRecipe(id: number): Promise<RecipeDetail> {
    return (await client.post<ApiEnvelope<RecipeDetail>>(`${adminBase}/${id}/unpublish`)).data;
  },

  async adminDeleteRecipe(id: number): Promise<void> {
    await client.delete(`${adminBase}/${id}`);
  },

  async adminBulkRecipes(input: {
    ids: number[];
    action: 'approve' | 'reject' | 'unpublish' | 'delete';
    reason?: string | null;
    expected_versions?: Array<{ id: number; updated_at: string }>;
  }): Promise<{ affected: number; action: string }> {
    return (
      await client.post<ApiEnvelope<{ affected: number; action: string }>>(`${adminBase}/bulk`, input)
    ).data;
  },

  async adminListReports(
    params: { status?: 'all' | RecipeReportStatus; type?: 'all' | RecipeReportType; per_page?: number; page?: number } = {},
  ): Promise<PaginatedList<RecipeReport>> {
    return pageOf(await client.get<PaginatedEnvelope<RecipeReport>>(`${adminBase}/reports`, { params }));
  },

  async adminUpdateReport(
    id: number,
    input: { status: RecipeReportStatus; admin_note?: string | null; admin_reply?: string | null },
  ): Promise<RecipeReport> {
    return (await client.put<ApiEnvelope<RecipeReport>>(`${adminBase}/reports/${id}`, input)).data;
  },

  async adminDeleteReport(id: number): Promise<void> {
    await client.delete(`${adminBase}/reports/${id}`);
  },

  async adminBulkReports(input: {
    ids: number[];
    action: 'mark_fixed' | 'mark_rejected' | 'delete';
  }): Promise<{ affected: number; action: string }> {
    return (
      await client.post<ApiEnvelope<{ affected: number; action: string }>>(`${adminBase}/reports/bulk`, input)
    ).data;
  },

  async adminListLists(
    params: { status?: 'all' | RecipeListStatus; q?: string; per_page?: number; page?: number } = {},
  ): Promise<PaginatedList<RecipeList>> {
    return pageOf(await client.get<PaginatedEnvelope<RecipeList>>(`${adminBase}/lists`, { params }));
  },

  async adminApproveList(id: number): Promise<RecipeList> {
    return (await client.post<ApiEnvelope<RecipeList>>(`${adminBase}/lists/${id}/approve`)).data;
  },

  async adminRejectList(id: number): Promise<RecipeList> {
    return (await client.post<ApiEnvelope<RecipeList>>(`${adminBase}/lists/${id}/reject`)).data;
  },

  async adminBulkLists(input: {
    ids: number[];
    action: 'approve' | 'reject' | 'delete';
  }): Promise<{ affected: number; action: string }> {
    return (
      await client.post<ApiEnvelope<{ affected: number; action: string }>>(`${adminBase}/lists/bulk`, input)
    ).data;
  },

  async adminListCities(): Promise<RecipeCity[]> {
    return (await client.get<ApiEnvelope<RecipeCity[]>>(`${adminBase}/cities`)).data ?? [];
  },

  async adminCreateCity(input: {
    name: string;
    slug?: string | null;
    governorate_id?: string | null;
    description?: string | null;
  }): Promise<RecipeCity> {
    return (await client.post<ApiEnvelope<RecipeCity>>(`${adminBase}/cities`, input)).data;
  },

  async adminUpdateCity(
    id: number,
    input: {
      name: string;
      slug?: string | null;
      governorate_id?: string | null;
      description?: string | null;
    },
  ): Promise<RecipeCity> {
    return (await client.put<ApiEnvelope<RecipeCity>>(`${adminBase}/cities/${id}`, input)).data;
  },

  async adminDeleteCity(id: number): Promise<void> {
    await client.delete(`${adminBase}/cities/${id}`);
  },

  async adminListTags(): Promise<RecipeTag[]> {
    return (await client.get<ApiEnvelope<RecipeTag[]>>(`${adminBase}/tags`)).data ?? [];
  },

  async adminCreateTag(input: { name: string; slug?: string | null }): Promise<RecipeTag> {
    return (await client.post<ApiEnvelope<RecipeTag>>(`${adminBase}/tags`, input)).data;
  },

  async adminUpdateTag(id: number, input: { name: string; slug?: string | null }): Promise<RecipeTag> {
    return (await client.put<ApiEnvelope<RecipeTag>>(`${adminBase}/tags/${id}`, input)).data;
  },

  async adminDeleteTag(id: number): Promise<void> {
    await client.delete(`${adminBase}/tags/${id}`);
  },

  async adminListAnonymousAuthors(): Promise<RecipeAnonymousAuthor[]> {
    return (await client.get<ApiEnvelope<RecipeAnonymousAuthor[]>>(`${adminBase}/anonymous-authors`)).data ?? [];
  },

  async adminCreateAnonymousAuthor(input: { name: string; bio?: string | null }): Promise<RecipeAnonymousAuthor> {
    return (await client.post<ApiEnvelope<RecipeAnonymousAuthor>>(`${adminBase}/anonymous-authors`, input)).data;
  },

  async adminListPresets(): Promise<MealPlanPreset[]> {
    return (await client.get<ApiEnvelope<MealPlanPreset[]>>(`${adminBase}/meal-plan-presets`)).data ?? [];
  },

  async adminCreatePreset(input: {
    name: string;
    slug?: string | null;
    description?: string | null;
    start_date: string;
    end_date: string;
    type: MealPlanPresetType;
    is_active?: boolean;
  }): Promise<MealPlanPreset> {
    return (await client.post<ApiEnvelope<MealPlanPreset>>(`${adminBase}/meal-plan-presets`, input)).data;
  },

  async adminUpdatePreset(
    id: number,
    input: Partial<{
      name: string;
      slug: string | null;
      description: string | null;
      start_date: string;
      end_date: string;
      type: MealPlanPresetType;
      is_active: boolean;
    }>,
  ): Promise<MealPlanPreset> {
    return (await client.put<ApiEnvelope<MealPlanPreset>>(`${adminBase}/meal-plan-presets/${id}`, input)).data;
  },

  async adminDeletePreset(id: number): Promise<void> {
    await client.delete(`${adminBase}/meal-plan-presets/${id}`);
  },

  async adminGetSettings(): Promise<RecipeModuleSettings> {
    return (await client.get<ApiEnvelope<RecipeModuleSettings>>(`${adminBase}/settings`)).data;
  },

  async adminUpdateSettings(input: Partial<RecipeModuleSettings>): Promise<RecipeModuleSettings> {
    return (await client.put<ApiEnvelope<RecipeModuleSettings>>(`${adminBase}/settings`, input)).data;
  },

  async adminAiModels(): Promise<RecipeAiModelsPayload> {
    return (await client.get<ApiEnvelope<RecipeAiModelsPayload>>(`${adminBase}/ai/models`)).data;
  },

  async adminAiProcess(input: {
    ingredients?: string | null;
    steps?: string | null;
    locale?: 'ar' | 'en';
  }): Promise<RecipeAiProcessResult> {
    return (await client.post<ApiEnvelope<RecipeAiProcessResult>>(`${adminBase}/ai/process`, input)).data;
  },

  async adminAiBulkTag(ids: number[]): Promise<RecipeAiBulkTagResult> {
    return (await client.post<ApiEnvelope<RecipeAiBulkTagResult>>(`${adminBase}/ai/bulk-tag`, { ids })).data;
  },

  async adminBulkImport(recipes: Array<Record<string, unknown>>): Promise<RecipeBulkImportResult> {
    return (await client.post<ApiEnvelope<RecipeBulkImportResult>>(`${adminBase}/bulk-import`, { recipes })).data;
  },
};
