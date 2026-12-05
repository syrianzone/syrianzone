export type RecipeStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'unpublished';

export type RecipeDifficulty = 'سهلة جداً' | 'سهلة' | 'متوسطة' | 'صعبة' | 'صعبة جداً';

export type RecipeSortOption = 'latest' | 'oldest' | 'name';

export interface RecipeTimeEntry {
  label: string;
  value: string;
}

export interface RecipeCitySummary {
  id: number;
  name: string;
  slug: string;
  governorate_id: string | null;
}

export interface RecipeCity extends RecipeCitySummary {
  description: string | null;
  image_url: string | null;
  recipes_count: number;
}

export interface RecipeTagRef {
  id: number;
  name: string;
  slug: string;
}

export interface RecipeTag extends RecipeTagRef {
  recipes_count: number;
}

export interface RecipeAnonymousAuthor {
  id: number;
  name: string;
  bio: string | null;
  recipes_count: number;
}

export interface RecipeIngredientOption {
  id: number;
  name: string;
  normalized_name: string;
}

export interface RecipeIngredientItem {
  id: number;
  name: string;
  amount: string | null;
  unit: string | null;
  descriptor: string | null;
  sort_order: number;
}

export interface RecipeIngredientGroup {
  name: string | null;
  items: RecipeIngredientItem[];
}

export interface RecipeIngredientInputItem {
  name: string;
  amount?: string | null;
  unit?: string | null;
  descriptor?: string | null;
}

export interface RecipeIngredientGroupInput {
  name: string | null;
  items: RecipeIngredientInputItem[];
}

export interface RecipeStepGroup {
  name: string | null;
  items: string[];
}

export interface RecipeSummary {
  id: number;
  name: string;
  description: string | null;
  slug: string;
  url: string;
  image_url: string | null;
  image_thumb_url: string | null;
  time_needed: RecipeTimeEntry[];
  servings: string | null;
  difficulty: RecipeDifficulty | string;
  status: RecipeStatus;
  needs_reapproval: boolean;
  rejection_reason: string | null;
  is_anonymous: boolean;
  author_name: string;
  author_id: number | null;
  author_avatar_url: string | null;
  city: RecipeCitySummary | null;
  tags: RecipeTagRef[];
  created_at: string | null;
  updated_at: string | null;
  approved_at: string | null;
}

export interface RecipeDetail extends RecipeSummary {
  anonymous_author_id: number | null;
  ingredient_groups: RecipeIngredientGroup[];
  step_groups: RecipeStepGroup[];
}

export interface AdminRecipeSummary extends RecipeSummary {
  revisions_count: number;
  reports_count: number;
}

export interface AdminRecipeDetail extends RecipeDetail {
  revisions_count: number;
  reports_count: number;
}

export interface RecipeOfTheDayItem {
  id: number | null;
  name: string;
  url: string;
  image_url: string | null;
  city: string | null;
  time_needed: RecipeTimeEntry[];
  difficulty: string | null;
  tags: string[];
}

export interface RecipeAuthorProfile {
  id: number;
  name: string;
  avatar_url: string | null;
}

export interface RecipeVariationsResult {
  recipe: RecipeSummary;
  same_name: RecipeSummary[];
  similar_ingredients: RecipeSummary[];
}

export interface RecipeRevisionContent {
  name: string | null;
  description: string | null;
  servings: string | null;
  difficulty: string | null;
  step_groups: RecipeStepGroup[];
  time_needed: RecipeTimeEntry[];
}

export interface RecipeRevision {
  id: number;
  recipe_id: number;
  user_id: number | null;
  editor_name: string;
  change_summary: string | null;
  content: RecipeRevisionContent;
  created_at: string | null;
}

export type RecipeListStatus = 'draft' | 'review' | 'approved' | 'rejected';

export interface RecipeList {
  id: number;
  user_id: number;
  author_name: string;
  name: string;
  slug: string | null;
  description: string | null;
  cover_image_url: string | null;
  is_default: boolean;
  is_public: boolean;
  status: RecipeListStatus;
  recipes_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface RecipeListWithIds extends RecipeList {
  recipe_ids: number[];
}

export type MealPlanPresetType = 'ramadan' | 'custom';

export interface MealPlanPreset {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  start_date: string;
  end_date: string;
  days_count: number;
  type: MealPlanPresetType;
  is_active: boolean;
}

export type MealPlanEntryType =
  | 'breakfast'
  | 'lunch'
  | 'dinner'
  | 'suhoor'
  | 'iftar'
  | 'main'
  | 'dessert'
  | 'snack';

export interface MealPlanEntryRecipeRef {
  id: number;
  name: string;
  slug: string;
  url: string;
  image_thumb_url: string | null;
  difficulty: string;
}

export interface MealPlanEntry {
  id: number;
  meal_plan_id: number;
  date: string;
  recipe_id: number | null;
  custom_title: string | null;
  title: string;
  notes: string | null;
  meal_type: MealPlanEntryType;
  is_done: boolean;
  sort_order: number;
  recipe: MealPlanEntryRecipeRef | null;
}

export interface MealPlan {
  id: number;
  user_id: number;
  author_name: string;
  name: string;
  slug: string;
  description: string | null;
  start_date: string;
  end_date: string;
  days_count: number;
  preset_id: number | null;
  is_public: boolean;
  share_token: string | null;
  entries_count: number;
  done_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export type RecipeReportTargetType = 'recipe' | 'recipe_list';
export type RecipeReportType = 'content_issue' | 'feedback';
export type RecipeReportStatus = 'pending' | 'fixed' | 'rejected';

export interface RecipeReport {
  id: number;
  user_id: number;
  reporter_name: string;
  reportable_type: RecipeReportTargetType;
  reportable_id: number;
  target_name: string | null;
  target_url: string | null;
  type: RecipeReportType;
  message: string;
  status: RecipeReportStatus;
  admin_note: string | null;
  admin_reply: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface RecipeStats {
  recipes_count: number;
  cities_count: number;
  tags_count: number;
  contributors_count: number;
}

export interface RecipeOverviewCounts {
  pending: number;
  needs_reapproval: number;
  approved: number;
  rejected: number;
  draft: number;
  unpublished: number;
  pending_reports: number;
  pending_lists: number;
}

export interface RecipeModuleSettings {
  default_city_id: number | null;
  gemini_model: string;
  randomizer_tag_ids: number[];
}

export interface RecipeAiModelOption {
  value: string;
  label: string;
}

export interface RecipeAiModelsPayload {
  configured: boolean;
  active_model: string;
  models: RecipeAiModelOption[];
  budget: {
    minute_used: number;
    minute_limit: number;
    day_used: number;
    day_limit: number;
  };
}

export interface RecipeAiProcessResult {
  ingredient_groups: RecipeIngredientGroupInput[];
  step_groups: RecipeStepGroup[];
  suggested_tags: RecipeTagRef[];
}

export interface RecipeAiBulkTagResult {
  total: number;
  updated: number;
  errors: string[];
}

export interface RecipeBulkImportError {
  index: number;
  name: string;
  error: string;
}

export interface RecipeBulkImportResult {
  total: number;
  success: number;
  failed: number;
  errors: RecipeBulkImportError[];
}

export interface RecipeBrowseFilters {
  q?: string;
  city?: string;
  tag?: string;
  difficulty?: RecipeDifficulty | '';
  ingredient?: string;
  sort?: RecipeSortOption;
  page?: number;
  per_page?: number;
}

export interface RecipeRandomizerInput {
  city?: string;
  tag_ids?: number[];
  difficulty?: RecipeDifficulty | '';
  include_ingredients?: string[];
  exclude_ingredients?: string[];
  exclude_recipe_ids?: number[];
}

export interface RecipeRandomizerResult {
  pool_count: number;
  recipe: RecipeDetail | null;
}

export interface RecipeFormPayload {
  name: string;
  description?: string | null;
  servings?: string | null;
  difficulty: RecipeDifficulty;
  recipe_city_id?: number | null;
  is_anonymous?: boolean;
  anonymous_author_id?: number | null;
  time_needed?: RecipeTimeEntry[];
  steps: RecipeStepGroup[];
  ingredients?: RecipeIngredientGroupInput[];
  tag_ids?: number[];
  image?: File | null;
  remove_image?: boolean;
  status?: 'draft' | 'pending';
  change_summary?: string | null;
}

export interface PaginatedList<T> {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}
