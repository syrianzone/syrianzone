<?php

namespace App\Services\Account;

use App\Models\User;
use App\Support\Facts;
use Closure;

/**
 * Validation rules for a signed-in user's own account: sign-in from the apps,
 * the profile and avatar, the board, device settings, Quran bookmarks and
 * listening counters.
 */
final class AccountRules
{
    /** The whole `users.settings` blob, merged, may not exceed this many bytes. */
    private const SETTINGS_BYTES_MAX = 40000;

    /** `settings.customLinks` alone may not exceed this many bytes as JSON. */
    private const CUSTOM_LINKS_BYTES_MAX = 20000;

    /**
     * Exchanging a Google token for a mobile token: an id token or an access
     * token, and an optional device label.
     *
     * @return array<string, string>
     */
    public static function googleToken(): array
    {
        return [
            'id_token' => 'nullable|string|required_without:access_token',
            'access_token' => 'nullable|string|required_without:id_token',
            'device_name' => 'nullable|string|max:255',
        ];
    }

    /**
     * The profile form. Google sign-in is the only login, so the unchanged
     * email the form sends is accepted but a different one is refused: an
     * account must not pre-claim another Google user's address.
     *
     * @return array<string, mixed>
     */
    public static function profile(User $user): array
    {
        return [
            'name' => 'required|string|max:255',
            // Google OAuth is the sole login mechanism: accept the unchanged email
            // submitted by the profile form, but reject attempts to change it so an
            // account cannot pre-claim another Google user's email address.
            'email' => [
                'sometimes',
                'nullable',
                'email',
                'max:255',
                function (string $attribute, mixed $value, Closure $fail) use ($user): void {
                    if (is_string($value) && trim($value) !== '' && strcasecmp(trim($value), (string) $user->email) !== 0) {
                        $fail('لا يمكن تغيير البريد الإلكتروني المرتبط بحساب Google');
                    }
                },
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function profileMessages(): array
    {
        return [
            'name.required' => 'اكتب الاسم',
            'name.string' => 'الاسم يجب أن يكون نصاً',
            'name.max' => 'الاسم يجب ألا يتجاوز 255 حرفاً',
            'email.email' => 'أدخل بريداً إلكترونياً صالحاً',
            'email.max' => 'البريد الإلكتروني يجب ألا يتجاوز 255 حرفاً',
        ];
    }

    /**
     * An avatar upload. `dimensions` reads only the header (getimagesize), so
     * it cheaply blocks decompression bombs before GD allocates width*height*4.
     *
     * @return array<string, string>
     */
    public static function avatar(): array
    {
        return [
            'avatar' => 'required|image|mimes:jpg,jpeg,png,webp|max:4096|dimensions:min_width=64,min_height=64,max_width=6000,max_height=6000',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function avatarMessages(): array
    {
        return [
            'avatar.required' => 'اختر صورة',
            'avatar.uploaded' => 'تعذر رفع الصورة، تأكد أن حجمها لا يتجاوز 4 ميغابايت',
            'avatar.image' => 'الملف يجب أن يكون صورة',
            'avatar.mimes' => 'الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP',
            'avatar.max' => 'حجم الصورة يجب ألا يتجاوز 4 ميغابايت',
            'avatar.dimensions' => 'أبعاد الصورة يجب أن تكون بين 64x64 و 6000x6000 بكسل',
        ];
    }

    /**
     * A Quran listening delta: seconds listened and the bytes they implied.
     *
     * @return array<string, string>
     */
    public static function radioUsage(): array
    {
        return [
            'seconds' => 'required|integer|min:0|max:86400',
            'bytes' => 'required|integer|min:0|max:2147483647',
        ];
    }

    /**
     * An ayah bookmark.
     *
     * @return array<string, string>
     */
    public static function quranBookmark(): array
    {
        return [
            'surah' => 'required|integer|min:1|max:114',
            'ayah' => 'required|integer|min:1|max:286',
            'page' => 'required|integer|min:1|max:604',
            'juz' => 'required|integer|min:1|max:30',
        ];
    }

    /**
     * A board document: its shape and limits. A widget's `c` is its own
     * settings and is never interpreted.
     *
     * @return array<string, string>
     */
    public static function board(): array
    {
        return [
            'document' => 'required|array',
            'document.v' => 'required|integer|min:1|max:1',
            'document.activeId' => 'required|string|max:40',
            'document.updatedAt' => 'required|string|max:40',
            'document.dashboards' => 'required|array|min:1|max:10',
            'document.dashboards.*.id' => 'required|string|max:40',
            'document.dashboards.*.name' => 'required|string|max:40',
            'document.dashboards.*.widgets' => 'present|array|max:40',
            'document.dashboards.*.widgets.*.i' => 'required|string|max:40',
            'document.dashboards.*.widgets.*.d' => 'required|string|max:40',
            'document.dashboards.*.widgets.*.w' => 'required|integer|min:1|max:12',
            'document.dashboards.*.widgets.*.h' => 'required|integer|min:1|max:8',
            'document.dashboards.*.widgets.*.c' => 'present|array',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function boardMessages(): array
    {
        return [
            'document.required' => 'اللوحة مطلوبة',
            'document.v.max' => 'إصدار اللوحة غير مدعوم',
            'document.dashboards.max' => 'الحد الأقصى 10 لوحات',
            'document.dashboards.*.widgets.max' => 'الحد الأقصى 40 ويدجت في اللوحة',
            'document.dashboards.*.widgets.*.w.max' => 'عرض الويدجت غير صالح',
            'document.dashboards.*.widgets.*.h.max' => 'ارتفاع الويدجت غير صالح',
        ];
    }

    /**
     * The account half of the device preferences. Only these keys reach
     * `users.settings`; the list matches `AccountSettingsPatch` in
     * `resources/js/Domain/settings/accountSettings.ts`.
     *
     * @return array<string, mixed>
     */
    public static function settings(User $user): array
    {
        return [
            'settings' => [
                'required', 'array', 'max:30',
                self::mergedSettingsSizeLimit($user),
            ],
            'settings.theme' => 'nullable|string|max:64',
            'settings.fontFamily' => 'nullable|string|in:ibm-plex,system',
            'settings.governorate' => 'nullable|string|max:64',
            'settings.eventsGovernorate' => 'nullable|string|max:64',
            'settings.showWeather' => 'nullable|boolean',
            'settings.showPrayerTimes' => 'nullable|boolean',
            'settings.showEvents' => 'nullable|boolean',
            'settings.useCustomCoords' => 'nullable|boolean',
            'settings.customLat' => 'nullable|numeric|between:-90,90',
            'settings.customLon' => 'nullable|numeric|between:-180,180',
            'settings.muslimCity' => 'nullable|string|max:64',
            // The accepted set is the one `resources/data/prayer.json` defines:
            // the methods the pickers offer plus the ids the timings proxy has
            // always accepted, so a stored choice can always be written back.
            'settings.muslimMethod' => 'nullable|integer|in:'.implode(',', Facts::prayerMethodIds()),
            'settings.muslimUseCustomCoords' => 'nullable|boolean',
            'settings.muslimLat' => 'nullable|numeric|between:-90,90',
            'settings.muslimLon' => 'nullable|numeric|between:-180,180',
            'settings.prayerLog' => 'nullable|array|max:31',
            'settings.prayerLog.*' => 'nullable|array|max:5',
            'settings.prayerLog.*.*' => 'boolean',
            'settings.quranLastPage' => 'nullable|integer|min:1|max:604',
            'settings.quranLastJuz' => 'nullable|integer|min:1|max:30',
            'settings.quranPageAt' => 'nullable|integer|min:0',
            'settings.quranReciterId' => 'nullable|string|max:64',
            'settings.quranRadioBytes' => 'nullable|integer|min:0',
            'settings.quranRadioSeconds' => 'nullable|integer|min:0',
            'settings.customLinks' => [
                'nullable', 'array', 'max:50',
                function (string $attribute, mixed $value, Closure $fail): void {
                    if (is_array($value) && strlen((string) json_encode($value)) > self::CUSTOM_LINKS_BYTES_MAX) {
                        $fail('روابط الشاشة الرئيسية كبيرة جداً. احذف بعض الروابط ثم أعد المحاولة.');
                    }
                },
            ],
            'settings.customLinks.*.id' => 'required|string|max:64',
            'settings.customLinks.*.label' => 'nullable|string|max:100',
            'settings.customLinks.*.name' => 'nullable|string|max:100',
            'settings.customLinks.*.title' => 'nullable|string|max:100',
            'settings.customLinks.*.url' => 'required|string|max:2048|starts_with:http://,https://',
        ];
    }

    /**
     * The merged blob is what makes the row unbounded: `customLinks` replaces
     * wholesale, but every other key accumulates, so the check has to look at
     * the stored settings too.
     */
    private static function mergedSettingsSizeLimit(User $user): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) use ($user): void {
            if (! is_array($value)) {
                return;
            }

            if (strlen((string) json_encode(array_merge($user->settings ?? [], $value))) > self::SETTINGS_BYTES_MAX) {
                $fail('حجم إعدادات حسابك أكبر من الحد المسموح. احذف بعض العناصر ثم أعد المحاولة.');
            }
        };
    }
}
