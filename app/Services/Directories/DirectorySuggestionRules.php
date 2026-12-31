<?php

namespace App\Services\Directories;

use App\Models\DirectorySuggestion;
use App\Services\Martyrs\MartyrRules;
use Illuminate\Validation\Rule;

/**
 * Validation rules for visitor suggestions across `govtcvs`, `syofficial`,
 * `govapps`, `phonebook`, `abroad`, `sites`, `jobs`, `codex`, `martyrs` and
 * `justice`, and for an editor's review of one.
 */
final class DirectorySuggestionRules
{
    /**
     * A visitor's suggestion: the shared fields, plus the module's own
     * `payload.*` fields. A title is required when adding, or when the edit
     * names no target. The kind and target are read from the current request.
     *
     * @return array<string, mixed>
     */
    public static function store(string $module): array
    {
        $rules = [
            'kind' => ['required', Rule::in(DirectorySuggestion::KINDS)],
            'target_id' => ['nullable', 'string', 'max:128'],
            'title' => [
                Rule::requiredIf(fn () => (request()->input('kind') ?? 'add') === 'add' || blank(request()->input('target_id'))),
                'nullable',
                'string',
                'min:2',
                'max:200',
            ],
            'details' => ['required', 'string', 'min:10', 'max:2000'],
            'source_url' => ['nullable', 'url:http,https', 'max:2048'],
            'payload' => ['nullable', 'array'],
        ];

        return array_merge($rules, self::modulePayload($module, (string) (request()->input('kind') ?? 'add')));
    }

    /**
     * @return array<string, string>
     */
    public static function storeMessages(): array
    {
        return [
            'kind.required' => 'يرجى اختيار نوع الاقتراح.',
            'kind.in' => 'نوع الاقتراح غير صالح.',
            'title.required' => 'يرجى كتابة العنوان أو الاسم المقترح.',
            'title.min' => 'يجب أن لا يقل العنوان عن حرفين.',
            'title.max' => 'العنوان طويل جداً (الحد الأقصى 200 حرف).',
            'details.required' => 'يرجى كتابة تفاصيل الإضافة أو التعديل.',
            'details.min' => 'يرجى كتابة تفاصيل أوضح (10 أحرف على الأقل).',
            'details.max' => 'التفاصيل طويلة جداً (الحد الأقصى 2000 حرف).',
            'source_url.url' => 'يرجى إدخال رابط مصدر صحيح يبدأ بـ https:// أو http://.',
            'payload.number.required' => 'يرجى إدخال رقم الهاتف المقترح.',
            'payload.account_url.url' => 'يرجى إدخال رابط حساب صحيح يبدأ بـ https:// أو http://.',
            'payload.official_url.url' => 'يرجى إدخال رابط موقع رسمي صحيح.',
            'payload.android_url.url' => 'يرجى إدخال رابط Google Play صحيح.',
            'payload.apple_url.url' => 'يرجى إدخال رابط App Store صحيح.',
            'payload.url.required' => 'يرجى إدخال الرابط.',
            'payload.url.url' => 'يرجى إدخال رابط موقع صحيح يبدأ بـ https:// أو http://.',
            'payload.organization.required' => 'يرجى كتابة اسم الجهة صاحبة الوظيفة.',
            'payload.governorate.in' => 'يرجى اختيار المحافظة من القائمة.',
            'payload.bio.max' => 'النبذة طويلة (الحد الأقصى 600 حرف).',
            'payload.deadline.date_format' => 'يرجى اختيار آخر موعد للتقديم من التقويم.',
            'payload.github_url.required' => 'يرجى إدخال رابط مستودع المشروع.',
            'payload.github_url.url' => 'يرجى إدخال رابط مستودع صحيح يبدأ بـ https:// أو http://.',
            'payload.homepage_url.url' => 'يرجى إدخال رابط معاينة صحيح يبدأ بـ https:// أو http://.',
            'payload.section.in' => 'يرجى اختيار القسم من القائمة.',
            'payload.verdict_status.in' => 'يرجى اختيار حالة الحكم أو التوقيف من القائمة.',
            'payload.verdict_date.date_format' => 'يرجى اختيار تاريخ الحكم من التقويم.',
            'payload.role.max' => 'الصفة أو المنصب طويل جداً (الحد الأقصى 200 حرف).',
            'payload.court.max' => 'اسم المحكمة طويل جداً (الحد الأقصى 200 حرف).',
        ];
    }

    /**
     * An editor accepting or dismissing a suggestion, with an optional note.
     *
     * @return array<string, mixed>
     */
    public static function review(): array
    {
        return [
            'resolution_note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * An agent's review of one suggestion: which module and id, the decision,
     * and the same optional note as the admin review.
     *
     * @return array<string, mixed>
     */
    public static function reviewDecision(): array
    {
        return [
            'module' => ['required', 'string', Rule::in(DirectorySuggestion::MODULES)],
            'id' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'string', Rule::in(['accepted', 'dismissed'])],
            ...self::review(),
        ];
    }

    /**
     * Filtering the suggestions an agent lists: one module (or every module
     * it may read), and a status or `all`.
     *
     * @return array<string, mixed>
     */
    public static function adminFilters(): array
    {
        return [
            'module' => ['sometimes', 'nullable', Rule::in(DirectorySuggestion::MODULES)],
            'status' => ['sometimes', Rule::in([...DirectorySuggestion::STATUSES, 'all'])],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function modulePayload(string $module, string $kind): array
    {
        return match ($module) {
            'govtcvs' => [
                'payload.role_title_ar' => ['nullable', 'string', 'max:200'],
                'payload.institution_name_ar' => ['nullable', 'string', 'max:200'],
                'payload.decree_ref' => ['nullable', 'string', 'max:200'],
            ],
            'syofficial' => [
                'payload.category_id' => ['nullable', 'string', 'max:64'],
                'payload.name_en' => ['nullable', 'string', 'max:200'],
                'payload.account_url' => ['nullable', 'url:http,https', 'max:2048'],
            ],
            'govapps' => [
                'payload.official_url' => ['nullable', 'url:http,https', 'max:2048'],
                'payload.android_url' => ['nullable', 'url:http,https', 'max:2048'],
                'payload.apple_url' => ['nullable', 'url:http,https', 'max:2048'],
            ],
            'phonebook' => [
                'payload.category_id' => ['nullable', 'string', 'max:64'],
                'payload.number' => [
                    Rule::requiredIf(fn () => $kind === 'add'),
                    'nullable',
                    'string',
                    'max:64',
                ],
                'payload.is_whatsapp' => ['nullable', 'boolean'],
            ],
            'abroad' => [
                'payload.country' => ['nullable', 'string', 'max:64'],
                'payload.url' => ['nullable', 'url:http,https', 'max:2048'],
                'payload.publisher' => ['nullable', 'string', 'max:200'],
            ],
            'sites' => [
                'payload.url' => [
                    Rule::requiredIf(fn () => $kind === 'add'),
                    'nullable',
                    'url:http,https',
                    'max:2048',
                ],
                'payload.category' => ['nullable', 'string', 'max:120'],
            ],
            'jobs' => [
                'payload.url' => [
                    Rule::requiredIf(fn () => $kind === 'add'),
                    'nullable',
                    'url:http,https',
                    'max:2048',
                ],
                'payload.organization' => [
                    Rule::requiredIf(fn () => $kind === 'add'),
                    'nullable',
                    'string',
                    'max:200',
                ],
                'payload.place' => ['nullable', 'string', 'max:200'],
                'payload.deadline' => ['nullable', 'date_format:Y-m-d'],
            ],
            'codex' => [
                'payload.github_url' => [
                    Rule::requiredIf(fn () => $kind === 'add'),
                    'nullable',
                    'url:http,https',
                    'max:2048',
                ],
                'payload.homepage_url' => ['nullable', 'url:http,https', 'max:2048'],
                'payload.category' => ['nullable', 'string', 'max:64'],
                'payload.primary_language' => ['nullable', 'string', 'max:64'],
                'payload.license' => ['nullable', 'string', 'max:64'],
            ],
            'martyrs' => MartyrRules::facts('payload.'),
            'justice' => [
                'payload.section' => ['nullable', 'string', Rule::in(['verdict', 'detainee', 'hierarchy', 'general'])],
                'payload.role' => ['nullable', 'string', 'max:200'],
                'payload.verdict_status' => ['nullable', 'string', Rule::in(['death', 'life', 'prison', 'trial', 'detained', 'other'])],
                'payload.court' => ['nullable', 'string', 'max:200'],
                'payload.verdict_date' => ['nullable', 'date_format:Y-m-d'],
            ],
            'universities' => [
                'payload.url' => ['nullable', 'url:http,https', 'max:2048'],
                'payload.governorate' => ['nullable', 'string', 'max:64'],
                'payload.category' => ['nullable', 'string', 'max:64'],
            ],
            default => [],
        };
    }
}
