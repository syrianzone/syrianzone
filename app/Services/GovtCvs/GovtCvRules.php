<?php

namespace App\Services\GovtCvs;

use App\Models\GovtOfficial;
use App\Services\Promises\SpeakerDirectory;
use App\Support\Facts;
use App\Support\Images\McpImagePayload;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;

/**
 * Shared validation rules and Arabic messages for Government CVs (`السير الذاتية للمسؤولين`).
 *
 * Reused across `GovtCvAdminController` and MCP tools so validation rules and
 * Arabic error copy never drift.
 */
final class GovtCvRules
{
    /**
     * The primary key of the official `$id` names, resolved the way the
     * editor finds it (the UUID, else the slug), so a slug that happens to
     * look like a UUID still names its own row. Null when nothing matches.
     */
    private function resolveOfficialId(?string $id): ?string
    {
        if ($id === null || $id === '') {
            return null;
        }

        return GovtOfficial::query()->whereKey($id)->value('id')
            ?? GovtOfficial::query()->where('slug', $id)->value('id');
    }

    public const LINK_PATTERN = '#^(https?://|/storage/|/images/|images/)#i';

    /**
     * Validation rules for creating or updating a `GovtOfficial`. `$id` is the
     * edited official's UUID or slug, whose own values the unique checks skip.
     *
     * @return array<string, mixed>
     */
    public function official(?string $id = null, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';
        $self = $this->resolveOfficialId($id);
        $unique = fn (string $column) => Rule::unique('govt_officials', $column)->ignore($self, 'id');

        $socialKeys = array_column(Facts::socialPlatforms(), 'key');
        $socialRules = [];
        foreach ($socialKeys as $platformKey) {
            $socialRules['socials.'.$platformKey] = ['nullable', 'string', 'max:2048', 'url:http,https'];
        }

        return [
            'slug' => [
                'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                $unique('slug'),
            ],
            'full_name_ar' => [$req, 'string', 'max:255'],
            'display_name_ar' => ['nullable', 'string', 'max:255'],
            'full_name_en' => ['nullable', 'string', 'max:255'],
            'honorific_ar' => ['nullable', 'string', 'max:100'],
            'bio_summary_ar' => ['nullable', 'string', 'max:5000'],
            'office_status' => ['nullable', Rule::in(GovtCvVocabulary::officeStatuses())],
            'highest_tier' => ['nullable', Rule::in(GovtCvVocabulary::tiers())],
            'birth_year' => ['nullable', 'integer', 'between:1920,2015'],
            'birth_place_ar' => ['nullable', 'string', 'max:255'],
            'gender' => ['nullable', 'string', 'max:16', Rule::in(['male', 'female', 'M', 'F'])],
            'languages' => ['nullable', 'array', 'list', 'max:15'],
            'languages.*' => ['string', 'max:64'],
            'portrait_url' => ['nullable', 'string', 'max:500', 'regex:'.self::LINK_PATTERN],
            'socials' => ['nullable', 'array:'.implode(',', $socialKeys)],
            ...$socialRules,
            'syofficial_category_id' => ['nullable', 'string', Rule::in(SpeakerDirectory::PEOPLE_CATEGORIES)],
            'cv_completeness' => ['nullable', Rule::in(GovtCvVocabulary::cvCompleteness())],
            'first_seen_in_office_at' => ['nullable', 'date_format:Y-m-d'],
            'last_seen_in_office_at' => ['nullable', 'date_format:Y-m-d'],
            'candidate_id' => [
                'nullable', 'string', 'exists:candidates,id',
                $unique('candidate_id'),
            ],
            'promise_speaker_id' => [
                'nullable', 'string', 'exists:promise_speakers,id',
                $unique('promise_speaker_id'),
            ],
            'official_entity_id' => [
                'nullable', 'string', 'max:255', 'exists:official_entities,id',
                $unique('official_entity_id'),
            ],
            'house_member_id' => [
                'nullable', 'integer', 'exists:house_members_2026,id',
                $unique('house_member_id'),
            ],
            'publish_status' => ['nullable', Rule::in(GovtCvVocabulary::publishStatuses())],
            'verification_level' => ['nullable', Rule::in(GovtCvVocabulary::verificationLevels())],
            'version' => ['nullable', 'integer', 'min:1'],
            'aliases' => ['nullable', 'array', 'max:25'],
            'aliases.*.alias_ar' => ['required', 'string', 'max:255'],
            'aliases.*.alias_type' => ['nullable', Rule::in(GovtCvVocabulary::aliasTypes())],
            'aliases.*.source_note' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * Validation rules for creating or updating a `GovtTenure`.
     *
     * @return array<string, mixed>
     */
    public function tenure(bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'office_slot_id' => ['nullable', 'string', 'exists:govt_office_slots,id'],
            'institution_id' => ['nullable', 'string', 'max:255', 'exists:official_entities,id'],
            'institution_name_ar' => ['nullable', 'string', 'max:255'],
            'role_title_ar' => [$req, 'string', 'max:255'],
            'tier' => [$req, Rule::in(GovtCvVocabulary::tiers())],
            'government_phase' => ['nullable', Rule::in(GovtCvVocabulary::governmentPhases())],
            'status' => ['nullable', Rule::in(GovtCvVocabulary::tenureStatuses())],
            'started_at' => ['nullable', 'date_format:Y-m-d'],
            'start_date_precision' => ['nullable', Rule::in(GovtCvVocabulary::datePrecisions())],
            'start_decree_ref' => ['nullable', 'string', 'max:160'],
            'ended_at' => ['nullable', 'date_format:Y-m-d'],
            'end_date_precision' => ['nullable', Rule::in(GovtCvVocabulary::datePrecisions())],
            'end_reason' => ['nullable', Rule::in(GovtCvVocabulary::endReasons())],
            'end_decree_ref' => ['nullable', 'string', 'max:160'],
            'first_operational_seen_at' => ['nullable', 'date_format:Y-m-d'],
            'last_operational_seen_at' => ['nullable', 'date_format:Y-m-d'],
            'operational_mentions_count' => ['nullable', 'integer', 'min:0'],
            'is_acting' => ['nullable', 'boolean'],
            'notes_ar' => ['nullable', 'string', 'max:5000'],
            'auto_close_incumbent' => ['nullable', 'boolean'],
        ];
    }

    /**
     * Validation rules for creating or updating a `GovtCvEntry`.
     *
     * @return array<string, mixed>
     */
    public function cvEntry(bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'section' => [$req, Rule::in(GovtCvVocabulary::cvSections())],
            'title_ar' => [$req, 'string', 'max:255'],
            'organization_ar' => ['nullable', 'string', 'max:255'],
            'location_ar' => ['nullable', 'string', 'max:255'],
            'start_year' => ['nullable', 'integer', 'between:1930,2100'],
            'end_year' => ['nullable', 'integer', 'between:1930,2100'],
            'is_ongoing' => ['nullable', 'boolean'],
            'details_ar' => ['nullable', 'string', 'max:5000'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
        ];
    }

    /**
     * Validation rules for reordering CV entries.
     *
     * @return array<string, mixed>
     */
    public function cvEntryOrder(): array
    {
        return [
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['required', 'string', 'distinct', 'exists:govt_cv_entries,id'],
        ];
    }

    /**
     * Validation rules for creating or updating a `GovtEvidenceLink`.
     *
     * @return array<string, mixed>
     */
    public function evidenceLink(bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'tenure_id' => ['nullable', 'string', 'exists:govt_tenures,id'],
            'evidence_type' => [$req, Rule::in(GovtCvVocabulary::evidenceTypes())],
            'paperless_record_id' => ['nullable', 'integer', 'min:1'],
            'paperless_channel_id' => ['nullable', 'string', 'max:100'],
            'paperless_message_id' => ['nullable', 'integer', 'min:1'],
            'chunk_type' => ['nullable', 'string', 'max:24'],
            'source_title_ar' => [$req, 'string', 'max:255'],
            'source_channel_ar' => ['nullable', 'string', 'max:255'],
            'source_url' => ['nullable', 'url:http,https', 'max:500'],
            'published_date' => ['nullable', 'date_format:Y-m-d'],
            'excerpt_ar' => ['nullable', 'string', 'max:5000'],
        ];
    }

    /**
     * Validation rules for creating or updating a `GovtOfficeSlot`. `$id` is
     * the edited slot's UUID.
     *
     * @return array<string, mixed>
     */
    public function officeSlot(?string $id = null, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'slug' => [
                'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('govt_office_slots', 'slug')->ignore($id),
            ],
            'title_ar' => [$req, 'string', 'max:255'],
            'institution_id' => ['nullable', 'string', 'max:255', 'exists:official_entities,id'],
            'institution_name_ar' => ['nullable', 'string', 'max:255'],
            'tier' => [$req, Rule::in(GovtCvVocabulary::tiers())],
            'is_single_seat' => ['nullable', 'boolean'],
            'status' => ['nullable', Rule::in(GovtCvVocabulary::slotStatuses())],
            'active_from' => ['nullable', 'date_format:Y-m-d'],
            'ended_at' => ['nullable', 'date_format:Y-m-d'],
            'lineage_note_ar' => ['nullable', 'string', 'max:5000'],
            'replaced_by_slot_id' => [
                'nullable', 'string', 'exists:govt_office_slots,id',
                Rule::notIn(array_filter([$id])),
            ],
        ];
    }

    /**
     * Validation rules for uploading a portrait image.
     *
     * @return array<string, mixed>
     */
    public function portraitUpload(): array
    {
        return [
            // the edge cap refuses a decompression bomb before GD allocates the bitmap
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192', 'dimensions:max_width=8000,max_height=8000'],
        ];
    }

    /**
     * Uploading a portrait via MCP using base64 bytes or an HTTPS URL.
     *
     * @return array<string, mixed>
     */
    public function portraitUploadPayload(): array
    {
        return [...$this->officialKey(), ...McpImagePayload::rules()];
    }

    /**
     * An agent's new official: the official fields without `version`, which
     * only an edit uses.
     *
     * @return array<string, mixed>
     */
    public function newOfficial(): array
    {
        return Arr::except($this->official(), 'version');
    }

    /**
     * Naming one official by UUID or slug.
     *
     * @return array<string, mixed>
     */
    public function officialKey(): array
    {
        return ['id' => ['required', 'string']];
    }

    /**
     * Reading one official: its UUID or its slug.
     *
     * @return array<string, mixed>
     */
    public function officialLookup(): array
    {
        return [
            'id' => ['required_without:slug', 'nullable', 'string'],
            'slug' => ['required_without:id', 'nullable', 'string'],
        ];
    }

    /**
     * Filtering and paging the admin list of officials.
     *
     * @return array<string, mixed>
     */
    public function officialFilters(): array
    {
        return [
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'publish_status' => ['sometimes', 'nullable', Rule::in(GovtCvVocabulary::publishStatuses())],
            'office_status' => ['sometimes', 'nullable', Rule::in(GovtCvVocabulary::officeStatuses())],
            'tier' => ['sometimes', 'nullable', Rule::in(GovtCvVocabulary::tiers())],
            'institution_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'cv_completeness' => ['sometimes', 'nullable', Rule::in(GovtCvVocabulary::cvCompleteness())],
            'per_page' => ['sometimes', 'integer', 'between:1,200'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    /**
     * An agent's edit of an official: its UUID or slug, the version it read,
     * and only the fields to change. `$id` is the official being edited.
     *
     * @return array<string, mixed>
     */
    public function officialChanges(?string $id = null): array
    {
        return [
            ...$this->official($id, partial: true),
            'id' => ['required', 'string'],
            'version' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * A new tenure on the official named by UUID or slug.
     *
     * @return array<string, mixed>
     */
    public function officialTenure(): array
    {
        return ['official_id' => ['required', 'string'], ...$this->tenure()];
    }

    /**
     * An agent's edit of a tenure: its UUID, optionally the official it must
     * belong to, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public function tenureChanges(): array
    {
        return [...$this->tenureKey(), ...$this->tenure(partial: true)];
    }

    /**
     * Naming one tenure, optionally with the official it must belong to.
     *
     * @return array<string, mixed>
     */
    public function tenureKey(): array
    {
        return ['tenure_id' => ['required', 'string'], 'official_id' => ['nullable', 'string']];
    }

    /**
     * Creating or editing a CV entry. Without `entry_id` it is a new entry on
     * `official_id` and the fields a new entry needs are required; with it,
     * only the fields to change are sent.
     *
     * @return array<string, mixed>
     */
    public function cvEntryUpsert(): array
    {
        return self::requiredWithout([
            'official_id' => ['required', 'nullable', 'string'],
            'entry_id' => ['nullable', 'string'],
            ...$this->cvEntry(),
        ], 'entry_id');
    }

    /**
     * Naming one CV entry, optionally with the official it must belong to.
     *
     * @return array<string, mixed>
     */
    public function cvEntryKey(): array
    {
        return ['entry_id' => ['required', 'string'], 'official_id' => ['nullable', 'string']];
    }

    /**
     * Reordering an official's CV entries via MCP: official key plus ordered entry UUIDs.
     *
     * @return array<string, mixed>
     */
    public function cvEntryOrderForOfficial(): array
    {
        return [
            'official_id' => ['required', 'string', 'max:160'],
            ...$this->cvEntryOrder(),
        ];
    }

    /**
     * Naming one office slot by UUID.
     *
     * @return array<string, mixed>
     */
    public function slotKey(): array
    {
        return ['slot_id' => ['required', 'string', 'max:64']];
    }

    /**
     * A new evidence link on the official named by UUID or slug.
     *
     * @return array<string, mixed>
     */
    public function officialEvidenceLink(): array
    {
        return ['official_id' => ['required', 'string'], ...$this->evidenceLink()];
    }

    /**
     * An agent's edit of an evidence link: its UUID, optionally the official
     * it must belong to, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public function evidenceLinkChanges(): array
    {
        return [...$this->evidenceLinkKey(), ...$this->evidenceLink(partial: true)];
    }

    /**
     * Naming one evidence link, optionally with the official it must belong to.
     *
     * @return array<string, mixed>
     */
    public function evidenceLinkKey(): array
    {
        return ['evidence_id' => ['required', 'string'], 'official_id' => ['nullable', 'string']];
    }

    /**
     * Creating or editing an office slot. Without `slot_id` it is a new slot
     * and the fields a new slot needs are required; with it, only the fields
     * to change are sent. `$slotId` is the slot being edited.
     *
     * @return array<string, mixed>
     */
    public function officeSlotUpsert(?string $slotId = null): array
    {
        return self::requiredWithout([
            'slot_id' => ['nullable', 'string'],
            ...$this->officeSlot($slotId),
        ], 'slot_id');
    }

    /**
     * The rules with every top-level `required` turned into
     * `required_without:$key`: required when creating, optional when `$key`
     * names the record to edit.
     *
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    private static function requiredWithout(array $rules, string $key): array
    {
        foreach ($rules as $field => $rule) {
            if (str_contains($field, '.') || ! is_array($rule)) {
                continue;
            }

            $rules[$field] = array_map(fn ($r) => $r === 'required' ? 'required_without:'.$key : $r, $rule);
        }

        return $rules;
    }

    /**
     * Arabic validation error messages.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        $date = 'التاريخ غير صالح (استخدم الصيغة YYYY-MM-DD)';
        $long = 'النص طويل جداً';
        $link = 'يجب أن يكون الرابط صالحاً';

        $socialMessages = [];
        foreach (array_column(Facts::socialPlatforms(), 'key') as $platformKey) {
            $socialMessages["socials.{$platformKey}.url"] = 'يجب أن يكون رابط التواصل صالحاً ويبدأ بـ http:// أو https://';
            $socialMessages["socials.{$platformKey}.max"] = $long;
        }

        return [
            'slug.regex' => 'المعرّف الرابطي يجب أن يتكون من أحرف إنكليزية صغيرة وأرقام وشرطات فقط',
            'slug.unique' => 'هذا المعرّف الرابطي مستخدم مسبقاً',
            'slug.max' => $long,
            'full_name_ar.required' => 'اكتب الاسم الكامل للمسؤول بالعربية',
            'full_name_ar.max' => $long,
            'display_name_ar.max' => $long,
            'full_name_en.max' => $long,
            'honorific_ar.max' => $long,
            'bio_summary_ar.max' => $long,
            'office_status.in' => 'اختر حالة المنصب من القائمة',
            'highest_tier.in' => 'اختر الفئة القيادية من القائمة',
            'birth_year.integer' => 'أدخل سنة ميلاد صحيحة',
            'birth_year.between' => 'سنة الميلاد خارج النطاق المقبول',
            'birth_place_ar.max' => $long,
            'gender.in' => 'قيمة الجنس غير صالحة',
            'portrait_url.regex' => $link,
            'portrait_url.max' => $long,
            'socials.array' => 'روابط التواصل يجب أن تكون كائناً مُفهرَساً باسم المنصة',
            ...$socialMessages,
            'syofficial_category_id.in' => 'اختر فئة دليل الحسابات الرسمية من القائمة',
            'cv_completeness.in' => 'اختر مستوى اكتمال السيرة من القائمة',
            'first_seen_in_office_at.date_format' => $date,
            'last_seen_in_office_at.date_format' => $date,
            'candidate_id.exists' => 'سجل المرشح في تصنيف المسؤولين غير موجود',
            'candidate_id.unique' => 'هذا المرشح مرتبط بمسؤول آخر مسبقاً',
            'promise_speaker_id.exists' => 'سجل المتحدث في عداد الوعود غير موجود',
            'promise_speaker_id.unique' => 'هذا المتحدث مرتبط بمسؤول آخر مسبقاً',
            'official_entity_id.exists' => 'الجهة أو الشخصية في دليل الحسابات الرسمية غير موجودة',
            'official_entity_id.unique' => 'هذا السجل مرتبط بمسؤول آخر مسبقاً',
            'house_member_id.exists' => 'عضو مجلس الشعب غير موجود',
            'house_member_id.unique' => 'عضو مجلس الشعب مرتبط بمسؤول آخر مسبقاً',
            'publish_status.in' => 'اختر حالة النشر من القائمة',
            'verification_level.in' => 'اختر مستوى التوثيق من القائمة',
            'version.integer' => 'رقم النسخة غير صالح',
            'aliases.*.alias_ar.required' => 'اكتب الاسم البديل بالعربية',
            'aliases.*.alias_type.in' => 'اختر نوع الاسم البديل من القائمة',
            'office_slot_id.exists' => 'المنصب المختار غير موجود',
            'institution_id.exists' => 'الجهة الرسمية المختارة غير موجودة',
            'role_title_ar.required' => 'اكتب المسمى الوظيفي للمنصب',
            'role_title_ar.max' => $long,
            'tier.required' => 'اختر الفئة القيادية للمنصب',
            'tier.in' => 'اختر الفئة القيادية من القائمة',
            'government_phase.in' => 'اختر المرحلة الحكومية من القائمة',
            'status.in' => 'اختر الحالة من القائمة',
            'started_at.date_format' => $date,
            'start_date_precision.in' => 'اختر دقة تاريخ البداية من القائمة',
            'ended_at.date_format' => $date,
            'end_date_precision.in' => 'اختر دقة تاريخ النهاية من القائمة',
            'end_reason.in' => 'اختر سبب انتهاء الولاية من القائمة',
            'first_operational_seen_at.date_format' => $date,
            'last_operational_seen_at.date_format' => $date,
            'section.required' => 'اختر قسم السيرة الذاتية',
            'section.in' => 'اختر قسم السيرة الذاتية من القائمة',
            'title_ar.required' => 'اكتب العنوان بالعربية',
            'title_ar.max' => $long,
            'start_year.integer' => 'أدخل سنة البداية كرقم صحيح',
            'start_year.between' => 'سنة البداية خارج النطاق المقبول',
            'end_year.integer' => 'أدخل سنة النهاية كرقم صحيح',
            'end_year.between' => 'سنة النهاية خارج النطاق المقبول',
            'evidence_type.required' => 'اختر نوع الدليل أو المصدر',
            'evidence_type.in' => 'اختر نوع الدليل من القائمة',
            'source_title_ar.required' => 'اكتب عنوان المصدر بالعربية',
            'source_title_ar.max' => $long,
            'source_url.url' => 'يجب أن يكون رابط المصدر صالحاً ويبدأ بـ https://',
            'source_url.max' => $long,
            'published_date.date_format' => $date,
            'tenure_id.exists' => 'فترة الخدمة المختارة غير موجودة',
            'replaced_by_slot_id.exists' => 'المنصب البديل غير موجود',
            'replaced_by_slot_id.not_in' => 'لا يمكن استبدال المنصب بنفسه',
            'ids.required' => 'تعذّر حفظ الترتيب',
            'ids.*.exists' => 'أحد عناصر السيرة الذاتية غير موجود',
            'ids.*.distinct' => 'تعذّر حفظ الترتيب لوجود تكرار',
            'image.required' => 'اختر صورة للمسؤول',
            'image.image' => 'الملف المرفوع ليس صورة صالحة',
            'image.mimes' => 'الصيغ المقبولة للصورة: JPG وPNG وWebP',
            'image.max' => 'حجم الصورة يتجاوز 8 ميغابايت',
            'image.dimensions' => 'أبعاد الصورة يجب ألا تتجاوز 8000 بكسل',
        ];
    }

    /**
     * Searching the public officials: a text, a tenure status, a tier, an
     * institution, and how many officials to return.
     *
     * @return array<string, mixed>
     */
    public function publicSearch(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'status' => 'sometimes|nullable|string|max:32',
            'tier' => 'sometimes|nullable|string|max:64',
            'institution_id' => 'sometimes|nullable|string|max:64',
            'limit' => 'sometimes|integer|min:1|max:100',
        ];
    }
}
