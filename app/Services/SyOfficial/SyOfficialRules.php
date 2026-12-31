<?php

namespace App\Services\SyOfficial;

use App\Support\Governorates;
use App\Support\Validation\PartialRules;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the SyOfficial admin: categories, entities and their
 * order.
 */
final class SyOfficialRules
{
    /** A description is a short blurb on a tile, not a document. */
    private const DESCRIPTION_MAX = 5000;

    /** Above the platform vocabulary (social-platforms.json and its `_secondary` slots). */
    private const SOCIALS_MAX = 40;

    /**
     * The most rows one reorder may name: each costs an `exists` lookup. Far
     * above any list the dashboard sorts in one go.
     */
    private const ORDERS_MAX = 1000;

    /**
     * An agent's image: a remote http(s) URL the service downloads and
     * converts, in place of the dashboard's uploaded file.
     */
    private const IMAGE_URL = 'sometimes|nullable|url|max:2048';

    /**
     * A new category, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function storeCategory(): array
    {
        return [
            'id' => 'required|string|max:64|unique:official_categories,id|alpha_dash',
            'label_ar' => 'required|string|max:255',
            'label_en' => 'required|string|max:255',
            'icon' => 'nullable|string|max:64',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing a category.
     *
     * @return array<string, mixed>
     */
    public static function updateCategory(): array
    {
        return [
            'label_ar' => 'required|string|max:255',
            'label_en' => 'required|string|max:255',
            'icon' => 'nullable|string|max:64',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A new entity, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function storeEntity(): array
    {
        return [
            'id' => 'required|string|max:128|unique:official_entities,id|alpha_dash',
            'category_id' => 'required|exists:official_categories,id',
            'governorate_id' => ['nullable', 'string', Rule::in(Governorates::slugs())],
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'description_ar' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'image_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800', // Max 5MB
            'socials' => 'nullable|array|max:'.self::SOCIALS_MAX,
            'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing an entity.
     *
     * @return array<string, mixed>
     */
    public static function updateEntity(): array
    {
        return [
            'category_id' => 'required|exists:official_categories,id',
            'governorate_id' => ['nullable', 'string', Rule::in(Governorates::slugs())],
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'description_ar' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'image_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'socials' => 'nullable|array|max:'.self::SOCIALS_MAX,
            'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A new order for the categories.
     *
     * @return array<string, mixed>
     */
    public static function reorderCategories(): array
    {
        return [
            'orders' => 'required|array|max:'.self::ORDERS_MAX,
            'orders.*.id' => 'required|exists:official_categories,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }

    /**
     * A new order for the entities.
     *
     * @return array<string, mixed>
     */
    public static function reorderEntities(): array
    {
        return [
            'orders' => 'required|array|max:'.self::ORDERS_MAX,
            'orders.*.id' => 'required|exists:official_entities,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }

    /**
     * An agent's new category. The id's uniqueness is left to the service,
     * which refuses a taken id with guidance instead of a bare rule message.
     *
     * @return array<string, mixed>
     */
    public static function newCategory(): array
    {
        return self::withoutUnique(self::storeCategory());
    }

    /**
     * An agent's new entity: the dashboard's fields with an image URL in
     * place of the upload. The id's uniqueness is left to the service.
     *
     * @return array<string, mixed>
     */
    public static function newEntity(): array
    {
        $rules = self::withoutUnique(self::storeEntity());
        unset($rules['image_file']);

        return [...$rules, 'image_url' => self::IMAGE_URL];
    }

    /**
     * An agent's edit of a category: its id and both labels. Visibility is
     * toggle-syofficial-category's, not this edit's.
     *
     * @return array<string, mixed>
     */
    public static function categoryEdit(): array
    {
        $rules = self::updateCategory();
        unset($rules['is_active']);

        return ['id' => 'required|string|max:64', ...$rules];
    }

    /**
     * An agent's edit of an entity: its id, and only the fields to change.
     * Visibility is toggle-syofficial-entity's, not this edit's.
     *
     * @return array<string, mixed>
     */
    public static function entityChanges(): array
    {
        $rules = self::updateEntity();
        unset($rules['image_file'], $rules['is_active']);

        return ['id' => 'required|string|max:128', ...PartialRules::of($rules), 'image_url' => self::IMAGE_URL];
    }

    /**
     * Naming one category.
     *
     * @return array<string, mixed>
     */
    public static function category(): array
    {
        return ['id' => 'required|string|max:64'];
    }

    /**
     * Naming one entity.
     *
     * @return array<string, mixed>
     */
    public static function entity(): array
    {
        return ['id' => 'required|string|max:128'];
    }

    /**
     * Showing or hiding one category.
     *
     * @return array<string, mixed>
     */
    public static function categoryVisibility(): array
    {
        return ['id' => 'required|string|max:64', 'is_active' => 'required|boolean'];
    }

    /**
     * Showing or hiding one entity.
     *
     * @return array<string, mixed>
     */
    public static function entityVisibility(): array
    {
        return ['id' => 'required|string|max:128', 'is_active' => 'required|boolean'];
    }

    /**
     * Filtering the entity list.
     *
     * @return array<string, mixed>
     */
    public static function entityFilters(): array
    {
        return [
            'category_id' => 'sometimes|string|max:64',
            'governorate_id' => ['sometimes', 'nullable', 'string', Rule::in(Governorates::slugs())],
            'only_active' => 'sometimes|boolean',
        ];
    }

    /**
     * An agent's reorder of entities, optionally held to one category.
     *
     * @return array<string, mixed>
     */
    public static function entityOrder(): array
    {
        return [...self::reorderEntities(), 'category_id' => 'sometimes|string|max:64'];
    }

    /**
     * The rules without any `unique:` check.
     *
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    private static function withoutUnique(array $rules): array
    {
        return array_map(
            fn ($rule) => is_string($rule)
                ? implode('|', array_filter(explode('|', $rule), fn (string $r) => ! str_starts_with($r, 'unique:')))
                : $rule,
            $rules,
        );
    }

    /**
     * Filtering the public HTTP list: only what that endpoint reads.
     *
     * @return array<string, mixed>
     */
    public static function publicIndex(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'category_id' => 'sometimes|nullable|string|max:64',
        ];
    }

    /**
     * Searching the public official accounts: a text, a category, and how
     * many entities to return.
     *
     * @return array<string, mixed>
     */
    public static function publicSearch(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'category_id' => 'sometimes|nullable|string|max:64',
            'governorate_id' => ['sometimes', 'nullable', 'string', Rule::in(Governorates::slugs())],
            'limit' => 'sometimes|integer|min:1|max:200',
        ];
    }
}
