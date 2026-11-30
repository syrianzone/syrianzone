<?php

namespace App\Services\GovApps;

use App\Support\Validation\PartialRules;

/**
 * Validation rules for the government apps admin: creating, editing and
 * reordering apps.
 */
final class GovAppRules
{
    /** A description is a short blurb on a card; the long text is `overview_ar`. */
    private const DESCRIPTION_MAX = 5000;

    private const LINKS_MAX = 20;

    /**
     * The most rows one reorder may name: each costs an `exists` lookup. Far
     * above any list the dashboard sorts in one go.
     */
    private const ORDERS_MAX = 1000;

    /**
     * An agent's icon: a remote http(s) URL the service downloads and
     * converts, in place of the dashboard's uploaded file.
     */
    private const ICON_URL = 'sometimes|nullable|url|max:2048';

    /**
     * A new app, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function store(): array
    {
        return [
            'id' => 'required|string|max:128|unique:gov_apps,id|alpha_dash',
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'description_ar' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'official_entity_id' => 'nullable|string|max:128|exists:official_entities,id',
            'overview_ar' => 'nullable|string|max:10000',
            'features' => 'nullable|array|max:20',
            'features.*' => 'nullable|string|max:500',
            'requirements' => 'nullable|array|max:20',
            'requirements.*' => 'nullable|string|max:500',
            'faqs' => 'nullable|array|max:20',
            'faqs.*.q' => 'required_with:faqs|string|max:500',
            'faqs.*.a' => 'required_with:faqs|string|max:2000',
            'notice' => 'sometimes|nullable|array',
            'notice.tone' => 'nullable|string|in:destructive,warning,info',
            'notice.title' => 'nullable|string|max:255',
            'notice.body' => 'nullable|string|max:2000',
            'notice.expires_at' => 'nullable|date',
            'verified_at' => 'nullable|date',
            'icon_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'links' => 'nullable|array|max:'.self::LINKS_MAX,
            'links.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing an app. The guide fields are `sometimes`, so a caller that
     * leaves them out keeps what is stored.
     *
     * @return array<string, mixed>
     */
    public static function update(): array
    {
        return [
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'description_ar' => 'nullable|string|max:'.self::DESCRIPTION_MAX,
            'official_entity_id' => 'sometimes|nullable|string|max:128|exists:official_entities,id',
            'overview_ar' => 'sometimes|nullable|string|max:10000',
            'features' => 'sometimes|nullable|array|max:20',
            'features.*' => 'nullable|string|max:500',
            'requirements' => 'sometimes|nullable|array|max:20',
            'requirements.*' => 'nullable|string|max:500',
            'faqs' => 'sometimes|nullable|array|max:20',
            'faqs.*.q' => 'required_with:faqs|string|max:500',
            'faqs.*.a' => 'required_with:faqs|string|max:2000',
            'notice' => 'sometimes|nullable|array',
            'notice.tone' => 'nullable|string|in:destructive,warning,info',
            'notice.title' => 'nullable|string|max:255',
            'notice.body' => 'nullable|string|max:2000',
            'notice.expires_at' => 'nullable|date',
            'verified_at' => 'sometimes|nullable|date',
            'icon_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'links' => 'nullable|array|max:'.self::LINKS_MAX,
            'links.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A new order for the apps: each id with its order column.
     *
     * @return array<string, mixed>
     */
    public static function reorder(): array
    {
        return [
            'orders' => 'required|array|max:'.self::ORDERS_MAX,
            'orders.*.id' => 'required|exists:gov_apps,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }

    /**
     * An agent's new app: the dashboard's fields with an icon URL in place of
     * the upload. The id's uniqueness is left to the service, which knows a
     * soft-deleted app still holds its id and says so.
     *
     * @return array<string, mixed>
     */
    public static function newApp(): array
    {
        $rules = array_map(
            fn ($rule) => is_string($rule)
                ? implode('|', array_filter(explode('|', $rule), fn (string $r) => ! str_starts_with($r, 'unique:')))
                : $rule,
            self::store(),
        );
        unset($rules['icon_file']);

        return [...$rules, 'icon_url' => self::ICON_URL];
    }

    /**
     * An agent's edit of an app: its id, and only the fields to change.
     * Visibility is toggle-gov-app's, not this edit's.
     *
     * @return array<string, mixed>
     */
    public static function changes(): array
    {
        $rules = self::update();
        unset($rules['icon_file'], $rules['is_active']);

        return ['id' => 'required|string|max:128', ...PartialRules::of($rules), 'icon_url' => self::ICON_URL];
    }

    /**
     * Naming one app.
     *
     * @return array<string, mixed>
     */
    public static function app(): array
    {
        return ['id' => 'required|string|max:128'];
    }

    /**
     * Showing or hiding one app.
     *
     * @return array<string, mixed>
     */
    public static function visibility(): array
    {
        return ['id' => 'required|string|max:128', 'is_active' => 'required|boolean'];
    }

    /**
     * Searching the public HTTP app list.
     *
     * @return array<string, mixed>
     */
    public static function publicIndex(): array
    {
        return ['q' => 'sometimes|nullable|string|max:120'];
    }

    /**
     * Filtering the app list.
     *
     * @return array<string, mixed>
     */
    public static function filters(): array
    {
        return ['only_active' => 'sometimes|boolean'];
    }
}
