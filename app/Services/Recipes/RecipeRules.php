<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeReport;
use App\Support\RejectionReason;
use Illuminate\Validation\Rule;

/**
 * Shared validation rules and Arabic messages for the recipes module across
 * public endpoints, contributor submissions, admin moderation, and MCP tools.
 */
final class RecipeRules
{
    public const SLUG_PATTERN = '/^[a-z0-9-]+$/';

    /**
     * Query parameters for the public recipe index.
     *
     * @return array<string, list<mixed>>
     */
    public static function publicIndex(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:120'],
            'city' => ['nullable', 'string', 'max:120'],
            'tag' => ['nullable', 'string', 'max:120'],
            'difficulty' => ['nullable', 'string', Rule::in(Recipe::DIFFICULTIES)],
            'ingredient' => ['nullable', 'string', 'max:120'],
            'sort' => ['nullable', 'string', Rule::in(['latest', 'oldest', 'name'])],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:48'],
        ];
    }

    /**
     * Filters for the recipe randomizer ("شو نطبخ اليوم؟").
     *
     * @return array<string, list<mixed>>
     */
    public static function randomizer(): array
    {
        return [
            'city' => ['nullable', 'string', 'max:120'],
            'tag_ids' => ['nullable', 'array', 'max:30'],
            'tag_ids.*' => ['integer'],
            'difficulty' => ['nullable', 'string', Rule::in(Recipe::DIFFICULTIES)],
            'include_ingredients' => ['nullable', 'array', 'max:30'],
            'include_ingredients.*' => ['string', 'max:120'],
            'exclude_ingredients' => ['nullable', 'array', 'max:30'],
            'exclude_ingredients.*' => ['string', 'max:120'],
            'exclude_recipe_ids' => ['nullable', 'array', 'max:200'],
            'exclude_recipe_ids.*' => ['integer', 'min:1'],
        ];
    }

    /**
     * Query parameters for ingredient autocomplete.
     *
     * @return array<string, list<mixed>>
     */
    public static function ingredientSearch(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:80'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:30'],
        ];
    }

    /**
     * Creating a recipe.
     *
     * @return array<string, list<mixed>>
     */
    public static function store(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:280'],
            'servings' => ['nullable', 'string', 'max:100'],
            'difficulty' => ['required', 'string', Rule::in(Recipe::DIFFICULTIES)],
            'recipe_city_id' => ['nullable', 'integer', 'exists:recipe_cities,id'],
            'is_anonymous' => ['nullable', 'boolean'],
            'anonymous_author_id' => ['nullable', 'integer', 'exists:recipe_anonymous_authors,id'],
            'time_needed' => ['nullable', 'array'],
            'steps' => ['required', 'array', 'min:1'],
            'ingredients' => ['nullable', 'array'],
            'tag_ids' => ['nullable', 'array', 'max:30'],
            'tag_ids.*' => ['integer', 'exists:recipe_tags,id'],
            'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:8192', 'dimensions:max_width=4800,max_height=4800'],
            'status' => ['nullable', 'string', Rule::in([Recipe::STATUS_DRAFT, Recipe::STATUS_PENDING])],
        ];
    }

    /**
     * Updating an existing recipe.
     *
     * @return array<string, list<mixed>>
     */
    public static function update(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:280'],
            'servings' => ['sometimes', 'nullable', 'string', 'max:100'],
            'difficulty' => ['sometimes', 'required', 'string', Rule::in(Recipe::DIFFICULTIES)],
            'recipe_city_id' => ['sometimes', 'nullable', 'integer', 'exists:recipe_cities,id'],
            'is_anonymous' => ['sometimes', 'nullable', 'boolean'],
            'anonymous_author_id' => ['sometimes', 'nullable', 'integer', 'exists:recipe_anonymous_authors,id'],
            'time_needed' => ['sometimes', 'nullable', 'array'],
            'steps' => ['sometimes', 'required', 'array', 'min:1'],
            'ingredients' => ['sometimes', 'nullable', 'array'],
            'tag_ids' => ['sometimes', 'nullable', 'array', 'max:30'],
            'tag_ids.*' => ['integer', 'exists:recipe_tags,id'],
            'image' => ['sometimes', 'nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:8192', 'dimensions:max_width=4800,max_height=4800'],
            'status' => ['sometimes', 'nullable', 'string', Rule::in([Recipe::STATUS_DRAFT, Recipe::STATUS_PENDING])],
            'change_summary' => ['nullable', 'string', 'max:255'],
            'remove_image' => ['nullable', 'boolean'],
        ];
    }

    /**
     * Filters for the admin recipe listing.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminIndex(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:120'],
            'status' => ['nullable', 'string', Rule::in([
                'all',
                Recipe::STATUS_DRAFT,
                Recipe::STATUS_PENDING,
                Recipe::STATUS_APPROVED,
                Recipe::STATUS_REJECTED,
                Recipe::STATUS_UNPUBLISHED,
                'needs_reapproval',
            ])],
            'city_id' => ['nullable', 'integer', 'min:1'],
            'tag_id' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * Approving a recipe in moderation, optionally pinned to the reviewed timestamp.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminApprove(): array
    {
        return [
            'expected_updated_at' => ['nullable', 'date'],
        ];
    }

    /**
     * Rejecting a recipe in moderation.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminReject(): array
    {
        return [
            'reason' => ['required', 'string', 'min:3', 'max:'.RejectionReason::MAX_LENGTH],
        ];
    }

    /**
     * Bulk moderation action on recipes.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminBulk(): array
    {
        return [
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer', 'exists:recipes,id'],
            'action' => ['required', 'string', Rule::in(['approve', 'reject', 'unpublish', 'delete'])],
            'reason' => ['nullable', 'string', 'max:'.RejectionReason::MAX_LENGTH],
            'expected_versions' => ['nullable', 'array', 'max:100'],
            'expected_versions.*.id' => ['required_with:expected_versions', 'integer', 'min:1'],
            'expected_versions.*.updated_at' => ['required_with:expected_versions', 'date'],
        ];
    }

    /**
     * Creating a recipe city/region.
     *
     * @return array<string, list<mixed>>
     */
    public static function storeCity(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'slug' => ['nullable', 'string', 'max:120', 'regex:'.self::SLUG_PATTERN],
            'governorate_id' => ['nullable', 'string', 'max:64'],
            'description' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Updating a recipe city/region.
     *
     * @return array<string, list<mixed>>
     */
    public static function updateCity(): array
    {
        return self::storeCity();
    }

    /**
     * Creating a recipe tag.
     *
     * @return array<string, list<mixed>>
     */
    public static function storeTag(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'slug' => ['nullable', 'string', 'max:120', 'regex:'.self::SLUG_PATTERN],
        ];
    }

    /**
     * Updating a recipe tag.
     *
     * @return array<string, list<mixed>>
     */
    public static function updateTag(): array
    {
        return self::storeTag();
    }

    /**
     * Creating an anonymous editorial author profile.
     *
     * @return array<string, list<mixed>>
     */
    public static function storeAnonymousAuthor(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'bio' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Submitting a report or feedback on a recipe or recipe list.
     *
     * @return array<string, list<mixed>>
     */
    public static function storeReport(): array
    {
        return [
            'reportable_type' => ['required', 'string', Rule::in(RecipeReport::TARGET_TYPES)],
            'reportable_id' => ['required', 'integer', 'min:1'],
            'type' => ['required', 'string', Rule::in(RecipeReport::TYPES)],
            'message' => ['required', 'string', 'min:5', 'max:2000'],
        ];
    }

    /**
     * Filters for the admin report queue.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminReportIndex(): array
    {
        return [
            'status' => ['nullable', 'string', Rule::in(['all', ...RecipeReport::STATUSES])],
            'type' => ['nullable', 'string', Rule::in(['all', ...RecipeReport::TYPES])],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * Updating a report status, internal note, or public reply.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminUpdateReport(): array
    {
        return [
            'status' => ['required', 'string', Rule::in(RecipeReport::STATUSES)],
            'admin_note' => ['nullable', 'string', 'max:2000'],
            'admin_reply' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * Bulk action on recipe reports.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminBulkReport(): array
    {
        return [
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer', 'exists:recipe_reports,id'],
            'action' => ['required', 'string', Rule::in(['mark_fixed', 'mark_rejected', 'delete'])],
        ];
    }

    /**
     * Updating runtime settings for the recipes module.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminSettings(): array
    {
        return [
            'default_city_id' => ['nullable', 'integer', 'exists:recipe_cities,id'],
            'gemini_model' => ['nullable', 'string', 'max:107', 'regex:/^(?:models\/)?[A-Za-z0-9._-]{1,100}$/', 'not_regex:/\.\./'],
            'randomizer_tag_ids' => ['nullable', 'array'],
            'randomizer_tag_ids.*' => ['integer', 'exists:recipe_tags,id'],
        ];
    }

    /**
     * Lookup a published recipe by slug (used by public MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function publicSlug(): array
    {
        return [
            'slug' => ['required', 'string', 'max:255'],
        ];
    }

    /**
     * Reference a single recipe by ID (used by admin MCP tools).
     *
     * @return array<string, list<mixed>>
     */
    public static function recipeRef(): array
    {
        return [
            'recipe_id' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * Approve a recipe by ID with optional reviewed timestamp (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function adminApproveTool(): array
    {
        return [
            'recipe_id' => ['required', 'integer', 'min:1'],
            'expected_updated_at' => ['nullable', 'date'],
        ];
    }

    /**
     * Reject a recipe by ID with reason (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function adminRejectTool(): array
    {
        return [
            'recipe_id' => ['required', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'min:3', 'max:'.RejectionReason::MAX_LENGTH],
        ];
    }

    /**
     * Resolve/update a report by ID (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function adminResolveReportTool(): array
    {
        return [
            'report_id' => ['required', 'integer', 'min:1'],
            'status' => ['required', 'string', Rule::in(RecipeReport::STATUSES)],
            'admin_note' => ['nullable', 'string', 'max:2000'],
            'admin_reply' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * Reference a single recipe report by ID (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function reportRef(): array
    {
        return [
            'report_id' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * Create or update a recipe city/region (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function saveCityTool(): array
    {
        return [
            'city_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'name' => ['required_without:city_id', 'nullable', 'string', 'max:120'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:120', 'regex:'.self::SLUG_PATTERN],
            'governorate_id' => ['sometimes', 'nullable', 'string', 'max:64'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Reference a single recipe city by ID (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function cityRef(): array
    {
        return [
            'city_id' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * Create or update a recipe tag (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function saveTagTool(): array
    {
        return [
            'tag_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'name' => ['required_without:tag_id', 'nullable', 'string', 'max:120'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:120', 'regex:'.self::SLUG_PATTERN],
        ];
    }

    /**
     * Reference a single recipe tag by ID (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function tagRef(): array
    {
        return [
            'tag_id' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * Arabic validation error messages shared across recipe forms and endpoints.
     *
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return [
            'name.required' => 'يرجى إدخال الاسم.',
            'name.string' => 'يجب أن يكون الاسم نصاً صالحاً.',
            'name.max' => 'الاسم طويل جداً.',
            'description.max' => 'الوصف المختصر يجب ألا يتجاوز 280 حرفاً.',
            'servings.max' => 'نص عدد الحصص طويل جداً.',
            'difficulty.required' => 'يرجى اختيار مستوى الصعوبة.',
            'difficulty.in' => 'مستوى الصعوبة المختار غير صالح.',
            'recipe_city_id.integer' => 'المدينة المختارة غير صالحة.',
            'recipe_city_id.exists' => 'المدينة المختارة غير موجودة.',
            'anonymous_author_id.integer' => 'المؤلف المجهول المختار غير صالح.',
            'anonymous_author_id.exists' => 'المؤلف المجهول المختار غير موجود.',
            'steps.required' => 'يرجى إضافة خطوة واحدة على الأقل للوصفة.',
            'steps.array' => 'صيغة خطوات التحضير غير صالحة.',
            'steps.min' => 'يرجى إضافة خطوة واحدة على الأقل للوصفة.',
            'ingredients.array' => 'صيغة المكونات غير صالحة.',
            'tag_ids.array' => 'صيغة الوسوم غير صالحة.',
            'tag_ids.*.integer' => 'أحد الوسوم المختارة غير صالح.',
            'tag_ids.*.exists' => 'أحد الوسوم المختارة غير موجود.',
            'image.image' => 'يجب أن يكون الملف المرفوع صورة صالحة.',
            'image.mimes' => 'الصيغ المدعومة للصور هي: JPG وPNG وWebP.',
            'image.max' => 'حجم الصورة يجب ألا يتجاوز 8 ميغابايت.',
            'image.dimensions' => 'أبعاد الصورة تتجاوز الحد الأقصى المسموح (4800×4800 بكسل).',
            'status.in' => 'الحالة المختارة غير صالحة.',
            'change_summary.max' => 'ملخص التعديل يجب ألا يتجاوز 255 حرفاً.',
            'slug.regex' => 'المعرّف يجب أن يحتوي على أحرف إنكليزية صغيرة وأرقام وشرطات فقط.',
            'slug.max' => 'المعرّف طويل جداً.',
            'governorate_id.max' => 'معرّف المحافظة طويل جداً.',
            'description.string' => 'الوصف غير صالح.',
            'bio.max' => 'النبذة طويلة جداً.',
            'reason.required' => 'يرجى كتابة سبب الرفض.',
            'reason.min' => 'سبب الرفض يجب أن يكون 3 أحرف على الأقل.',
            'reason.max' => RejectionReason::message(),
            'ids.required' => 'يرجى تحديد عنصر واحد على الأقل.',
            'ids.array' => 'قائمة المعرّفات غير صالحة.',
            'ids.min' => 'يرجى تحديد عنصر واحد على الأقل.',
            'ids.max' => 'الحد الأقصى للإجراء الجماعي هو 100 عنصر.',
            'ids.*.integer' => 'أحد المعرّفات المحددة غير صالح.',
            'ids.*.exists' => 'أحد العناصر المحددة غير موجود.',
            'action.required' => 'يرجى تحديد الإجراء المطلوب.',
            'action.in' => 'الإجراء المطلوب غير صالح.',
            'reportable_type.required' => 'يرجى تحديد نوع العنصر المُبلّغ عنه.',
            'reportable_type.in' => 'نوع العنصر المُبلّغ عنه غير صالح.',
            'reportable_id.required' => 'يرجى تحديد العنصر المُبلّغ عنه.',
            'reportable_id.integer' => 'معرّف العنصر المُبلّغ عنه غير صالح.',
            'type.required' => 'يرجى اختيار نوع البلاغ.',
            'type.in' => 'نوع البلاغ المختار غير صالح.',
            'message.required' => 'يرجى كتابة نص البلاغ أو الملاحظة.',
            'message.min' => 'نص البلاغ يجب أن يكون 5 أحرف على الأقل.',
            'message.max' => 'نص البلاغ طويل جداً.',
            'admin_note.max' => 'ملاحظة الإدارة طويلة جداً.',
            'admin_reply.max' => 'رد الإدارة طويل جداً.',
            'default_city_id.exists' => 'المدينة الافتراضية المختارة غير موجودة.',
            'gemini_model.max' => 'اسم نموذج الذكاء الاصطناعي طويل جداً.',
            'gemini_model.regex' => 'اسم نموذج الذكاء الاصطناعي غير صالح.',
            'gemini_model.not_regex' => 'اسم نموذج الذكاء الاصطناعي غير صالح.',
            'randomizer_tag_ids.array' => 'قائمة وسوم العشوائي غير صالحة.',
            'randomizer_tag_ids.*.exists' => 'أحد وسوم العشوائي المختارة غير موجود.',
        ];
    }
}
