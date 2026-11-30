<?php

namespace App\Services\Admin;

/**
 * Validation rules for the site settings an admin edits: the navigation and
 * the homepage popup.
 */
final class SiteSettingsRules
{
    /**
     * The whole navigation: its order, its items and their sub-categories.
     *
     * @return array<string, mixed>
     */
    public static function navigation(): array
    {
        return [
            'navbarTopCount' => 'nullable|integer|min:1|max:10',
            'useSeparateNavbarOrder' => 'nullable|boolean',
            'navbarOrder' => 'nullable|array|max:100',
            'navbarOrder.*' => 'required|string|max:500',
            'items' => 'required|array|min:1|max:100',
            'items.*.id' => 'required|string|max:500',
            'items.*.title' => 'nullable|string|max:80',
            'items.*.text' => 'nullable|string|max:80',
            'items.*.subtitle' => 'nullable|string|max:200',
            'items.*.href' => 'nullable|string|max:2048',
            'items.*.type' => 'nullable|string|in:native,web,webview,internal,external',
            'items.*.target' => 'nullable|string|max:2048',
            'items.*.iconKey' => 'nullable|string|max:50',
            'items.*.iconUrl' => 'nullable|string|max:2048',
            'items.*.iconUrlDark' => 'nullable|string|max:2048',
            'items.*.image' => 'nullable|string|max:2048',
            'items.*.imageDark' => 'nullable|string|max:2048',
            'items.*.group' => 'nullable|string|max:50',
            'items.*.groupOrder' => 'nullable|integer|min:0|max:500',
            'items.*.isFlag' => 'nullable|boolean',
            'items.*.external' => 'nullable|boolean',
            'items.*.isInternal' => 'nullable|boolean',
            'items.*.enabled' => 'nullable|boolean',
            'items.*.showOnHome' => 'nullable|boolean',
            'items.*.showInNavbar' => 'nullable|boolean',
            'items.*.surfaces' => 'nullable|array|max:10',
            'items.*.surfaces.*' => 'string|max:50',
            'items.*.subCategories' => 'nullable|array|max:30',
            'items.*.subCategories.*.id' => 'nullable|string|max:120',
            'items.*.subCategories.*.title' => 'required_with:items.*.subCategories|string|max:80',
            'items.*.subCategories.*.subtitle' => 'nullable|string|max:200',
            'items.*.subCategories.*.href' => 'nullable|string|max:2048',
            'items.*.subCategories.*.type' => 'nullable|string|in:native,web,webview,internal,external',
            'items.*.subCategories.*.target' => 'nullable|string|max:2048',
            'items.*.subCategories.*.iconKey' => 'nullable|string|max:50',
            'items.*.subCategories.*.iconUrl' => 'nullable|string|max:2048',
            'items.*.isCustom' => 'nullable|boolean',
        ];
    }

    /**
     * The homepage popup.
     *
     * @return array<string, mixed>
     */
    public static function popup(): array
    {
        return [
            'title' => 'required|string|max:100',
            'description' => 'required|string|max:500',
            'buttonText' => 'required|string|max:50',
            'dismissText' => 'required|string|max:50',
            'link' => 'required|url:https|max:2048',
            'enabled' => 'required|boolean',
        ];
    }
}
