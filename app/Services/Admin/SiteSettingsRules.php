<?php

namespace App\Services\Admin;

/**
 * Validation rules for the site settings an admin edits: the navigation and
 * the homepage popup.
 */
final class SiteSettingsRules
{
    /**
     * A link a client will open: a path on this site (one leading `/`, so not
     * the protocol-relative `//host`) or an http(s) URL. No other scheme
     * (`javascript:`, `data:`) is stored: the mobile clients read the same
     * navigation and do not neutralise one as React does. Control characters
     * and backslashes are refused because browsers drop or rewrite them,
     * turning `/\host` into `//host`.
     */
    private const LINK = ['nullable', 'string', 'max:2048', 'regex:~^(?:/(?!/)|https?://)~i', 'not_regex:~[\x00-\x1F\x7F\\\\]~'];

    /**
     * Where the apps send the visitor: a link as above, or the name of a
     * native screen (`muslim_prayer`, `transit_map`).
     */
    private const TARGET = ['nullable', 'string', 'max:2048', 'regex:~^(?:/(?!/)|https?://|[A-Za-z0-9_-]+$)~i', 'not_regex:~[\x00-\x1F\x7F\\\\]~'];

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
            'items.*.href' => self::LINK,
            'items.*.type' => 'nullable|string|in:native,web,webview,internal,external',
            'items.*.target' => self::TARGET,
            'items.*.iconKey' => 'nullable|string|max:50',
            'items.*.iconUrl' => self::LINK,
            'items.*.iconUrlDark' => self::LINK,
            'items.*.image' => self::LINK,
            'items.*.imageDark' => self::LINK,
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
            'items.*.subCategories.*.href' => self::LINK,
            'items.*.subCategories.*.type' => 'nullable|string|in:native,web,webview,internal,external',
            'items.*.subCategories.*.target' => self::TARGET,
            'items.*.subCategories.*.iconKey' => 'nullable|string|max:50',
            'items.*.subCategories.*.iconUrl' => self::LINK,
            'items.*.isCustom' => 'nullable|boolean',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function navigationMessages(): array
    {
        $link = 'يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية.';
        $target = 'يجب أن يكون الهدف رابطاً يبدأ بـ / أو https:// أو اسم شاشة في التطبيق.';

        $messages = [];
        foreach (['items.*.', 'items.*.subCategories.*.'] as $prefix) {
            foreach (['href', 'iconUrl', 'iconUrlDark', 'image', 'imageDark'] as $field) {
                $messages["{$prefix}{$field}.regex"] = $link;
                $messages["{$prefix}{$field}.not_regex"] = $link;
            }
            $messages["{$prefix}target.regex"] = $target;
            $messages["{$prefix}target.not_regex"] = $target;
        }

        return $messages;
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
