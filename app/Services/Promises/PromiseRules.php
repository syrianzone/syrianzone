<?php

namespace App\Services\Promises;

use App\Models\Promise;
use App\Models\PromiseReport;
use App\Models\PromiseSource;
use App\Models\PromiseSpeaker;
use App\Models\PromiseUpdate;
use App\Support\Governorates;
use App\Support\Images\McpImagePayload;
use App\Support\RejectionReason;
use Illuminate\Validation\Rule;

/**
 * Shared validation rules and messages for promises, speakers and change log entries.
 *
 * Shared between PromisesAdminController and the MCP tools so validation
 * rules and Arabic validation error messages cannot drift.
 */
final class PromiseRules
{
    /** Links rendered as hrefs or image sources: web URLs or our own uploads. */
    public const LINK_PATTERN = '#^(https?://|/storage/)#i';

    /** A handle on X: letters, digits and underscores, up to 15, optional @. */
    public const X_HANDLE_PATTERN = '/^@?[A-Za-z0-9_]{1,15}$/';

    /** Comfortably inside the decimal(18,2) columns that store measurements. */
    public const MAX_MEASURE = 999_999_999_999;

    public function httpUrl(): string
    {
        return 'url:http,https';
    }

    /**
     * @return array<string, mixed>
     */
    public function promise(?string $id = null): array
    {
        $measure = ['nullable', 'numeric', 'between:-'.self::MAX_MEASURE.','.self::MAX_MEASURE];

        return [
            'speaker_ref' => ['required', 'string', 'max:80'],
            'speaker_title' => ['nullable', 'string', 'max:255'],
            'co_speakers' => ['nullable', 'array', 'max:5'],
            'co_speakers.*.speaker_ref' => ['required', 'string', 'max:80'],
            'co_speakers.*.speaker_title' => ['nullable', 'string', 'max:255'],
            'title' => ['required', 'string', 'max:200'],
            'summary' => ['nullable', 'string', 'max:2000'],
            'quote' => ['required', 'string', 'max:5000'],
            'quote_is_verbatim' => ['boolean'],
            'institution_id' => ['nullable', 'string', 'exists:official_entities,id'],
            'sector_id' => ['nullable', 'string', 'exists:promise_sectors,id'],
            'is_national' => ['boolean'],
            'governorates' => ['array'],
            'governorates.*' => [Rule::in(Governorates::slugs())],
            'tags' => ['array', 'max:10'],
            'tags.*' => ['string', 'max:64'],
            'statement_date' => [
                'required', 'date_format:Y-m-d',
                'after_or_equal:'.Promise::EARLIEST_STATEMENT_DATE,
                'before_or_equal:'.Promise::today()->format('Y-m-d'),
            ],
            'statement_venue' => ['required', Rule::in(Promise::VENUES)],
            'deadline_wording' => ['nullable', 'string', 'max:255'],
            'deadline_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:statement_date'],
            'deadline_reasoning' => ['nullable', 'string', 'max:2000'],
            'target_value' => $measure,
            'target_unit' => ['nullable', 'string', 'max:64', 'required_with:target_value'],
            'baseline_value' => $measure,
            'baseline_note' => ['nullable', 'string', 'max:255'],
            'restates_promise_id' => [
                'nullable', 'string',
                Rule::exists('promises', 'id')->where('review_status', 'published')->whereNull('deleted_at'),
                Rule::notIn(array_filter([$id])),
            ],
            'related_promise_ids' => ['nullable', 'array', 'max:20'],
            'related_promise_ids.*' => [
                'string', 'distinct',
                Rule::exists('promises', 'id')->where('review_status', 'published')->whereNull('deleted_at'),
                Rule::notIn(array_filter([$id])),
            ],
            'sources' => ['required', 'array', 'min:1', 'max:20'],
            'sources.*.url' => ['required', 'url:http,https', 'max:2048'],
            'sources.*.outlet' => ['nullable', 'string', 'max:255'],
            'sources.*.type' => ['required', Rule::in(PromiseSource::TYPES)],
            'sources.*.published_date' => ['nullable', 'date_format:Y-m-d'],
            'sources.*.language' => ['nullable', Rule::in(['ar', 'en', 'other'])],
            'sources.*.archive_url' => ['nullable', 'url:http,https', 'max:2048'],
            'sources.*.screenshot_url' => ['nullable', 'string', 'max:2048', 'regex:'.self::LINK_PATTERN],
            'sources.*.video_timestamp' => ['nullable', 'string', 'max:16', 'regex:/^\d{1,2}(:\d{2}){1,2}$/'],
            'sources.*.is_primary' => ['boolean'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function update(): array
    {
        return [
            'type' => ['required', Rule::in(array_diff(PromiseUpdate::TYPES, ['status_change', 'deadline_change']))],
            'happened_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.Promise::today()->format('Y-m-d')],
            'body' => ['nullable', 'string', 'max:2000', 'required_unless:type,progress'],
            'value' => ['nullable', 'numeric', 'between:-'.self::MAX_MEASURE.','.self::MAX_MEASURE, 'required_if:type,progress'],
            'source_url' => ['nullable', 'url:http,https', 'max:2048'],
            'archive_url' => ['nullable', 'url:http,https', 'max:2048'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function reschedule(?Promise $promise): array
    {
        // Without the promise (an agent named one that does not exist, and is
        // told so next) there is no statement date to compare against.
        $afterStatement = $promise === null ? [] : ['after_or_equal:'.$promise->statement_date->format('Y-m-d')];

        return [
            'deadline_date' => ['required', 'date', 'date_format:Y-m-d', ...$afterStatement],
            'deadline_wording' => ['nullable', 'string', 'max:255'],
            'deadline_reasoning' => ['nullable', 'string', 'max:2000'],
            'happened_on' => ['required', 'date', 'date_format:Y-m-d', ...$afterStatement, 'before_or_equal:'.Promise::today()->format('Y-m-d')],
            'source_url' => ['required', 'string', 'max:2048', $this->httpUrl()],
            'archive_url' => ['nullable', 'string', 'max:2048', $this->httpUrl()],
            'body' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function status(?Promise $promise): array
    {
        return [
            'status' => ['required', Rule::in(Promise::statuses()), Rule::notIn(array_filter([$promise?->status]))],
            'happened_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.Promise::today()->format('Y-m-d')],
            'body' => ['nullable', 'string', 'max:2000'],
            'source_url' => ['required', 'url:http,https', 'max:2048'],
            'archive_url' => ['nullable', 'url:http,https', 'max:2048'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function speaker(bool $required): array
    {
        return [
            'name' => [$required ? 'required' : 'nullable', 'string', 'max:255', ...($required ? [] : ['required_without:ref'])],
            'title' => ['nullable', 'string', 'max:255'],
            'institution_id' => ['nullable', 'string', 'exists:official_entities,id'],
            'govt_official_id' => ['nullable', 'string', 'uuid', 'exists:govt_officials,id'],
            'image_url' => ['nullable', 'string', 'max:2048', 'regex:'.self::LINK_PATTERN],
            'x_handle' => ['nullable', 'string', 'regex:'.self::X_HANDLE_PATTERN],
        ];
    }

    /**
     * A person added by staff: linked from the directory by `ref`, or typed in.
     *
     * @return array<string, mixed>
     */
    public function newSpeaker(): array
    {
        return [
            'ref' => ['nullable', 'string', 'max:80', 'required_without:name'],
            ...$this->speaker(required: false),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function sector(bool $creating): array
    {
        return [
            ...($creating ? ['id' => ['required', 'string', 'max:32', 'regex:/^[a-z][a-z0-9_-]*$/', 'unique:promise_sectors,id']] : []),
            'label' => ['required', 'string', 'max:255'],
            'icon' => ['nullable', 'string', 'max:64'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function sectorOrder(): array
    {
        return [
            'ids' => ['required', 'array'],
            'ids.*' => ['string', 'distinct', 'exists:promise_sectors,id'],
        ];
    }

    /**
     * Why a suggestion or a proposed person was turned down.
     *
     * @return array<string, mixed>
     */
    public function reason(): array
    {
        return ['reason' => RejectionReason::rules()];
    }

    /**
     * The reviewer's note when resolving a report.
     *
     * @return array<string, mixed>
     */
    public function note(): array
    {
        return ['note' => ['nullable', 'string', 'max:2000']];
    }

    /**
     * The promise version an edit was based on. Every edit of an existing
     * promise must name it, so a stale form cannot overwrite a newer save
     * (see PromiseEditor::saveIfUnchanged).
     *
     * @return array<int, string>
     */
    public function version(): array
    {
        return ['required', 'integer', 'min:0'];
    }

    /**
     * Saving the editor form: the promise's rules plus the version its fields
     * were loaded at.
     *
     * @return array<string, mixed>
     */
    public function versionedPromise(string $id): array
    {
        return ['version' => $this->version(), ...$this->promise($id)];
    }

    /**
     * Naming a promise by its UUID (MCP tools).
     *
     * @return array<string, mixed>
     */
    public function promiseId(): array
    {
        return ['id' => ['required', 'string']];
    }

    /**
     * Finding a promise by its UUID or its public number (MCP).
     *
     * @return array<string, mixed>
     */
    public function promiseLookup(): array
    {
        return [
            'id' => ['required_without:number', 'nullable', 'string'],
            'number' => ['required_without:id', 'nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * Filters for the staff list of promises (MCP).
     *
     * @return array<string, mixed>
     */
    public function promiseFilters(): array
    {
        return [
            'review_status' => ['sometimes', Rule::in([...Promise::REVIEW_STATUSES, 'all'])],
            'status' => ['sometimes', Rule::in([...Promise::statuses(), 'all'])],
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'limit' => ['sometimes', 'integer', 'between:1,200'],
        ];
    }

    /**
     * An agent's full replacement of a promise: the promise's rules, plus its
     * id and the version the agent read (MCP).
     *
     * @return array<string, mixed>
     */
    public function promiseReplacement(?string $id): array
    {
        return [
            ...$this->promiseId(),
            'expected_version' => $this->version(),
            ...$this->promise($id),
        ];
    }

    /**
     * Turning down an unpublished promise (MCP).
     *
     * @return array<string, mixed>
     */
    public function promiseRejection(): array
    {
        return [...$this->promiseId(), ...$this->reason()];
    }

    /**
     * A change log entry on the named promise (MCP).
     *
     * @return array<string, mixed>
     */
    public function promiseLogEntry(): array
    {
        return [...$this->promiseId(), ...$this->update()];
    }

    /**
     * Naming one entry in a promise's change log (MCP).
     *
     * @return array<string, mixed>
     */
    public function promiseLogEntryId(): array
    {
        return [...$this->promiseId(), 'update_id' => ['required', 'integer']];
    }

    /**
     * A status change on the named promise (MCP). Checked against the
     * promise's current status when it exists; a missing one is refused after.
     *
     * @return array<string, mixed>
     */
    public function promiseStatusChange(?string $id): array
    {
        return [...$this->promiseId(), ...$this->status($this->promiseOrNull($id))];
    }

    /**
     * A new deadline for the named promise (MCP). Checked against the
     * promise's statement date when it exists; a missing one is refused after.
     *
     * @return array<string, mixed>
     */
    public function promiseReschedule(?string $id): array
    {
        return [...$this->promiseId(), ...$this->reschedule($this->promiseOrNull($id))];
    }

    /**
     * Naming a person by their UUID (MCP).
     *
     * @return array<string, mixed>
     */
    public function speakerId(): array
    {
        return ['speaker_id' => ['required', 'string']];
    }

    /**
     * Replacing a person's details (MCP).
     *
     * @return array<string, mixed>
     */
    public function speakerReplacement(): array
    {
        return [...$this->speakerId(), ...$this->speaker(required: true)];
    }

    /**
     * Uploading a speaker photo via MCP using base64 bytes or an HTTPS URL.
     *
     * @return array<string, mixed>
     */
    public function speakerPhotoUploadPayload(): array
    {
        return [...$this->speakerId(), ...McpImagePayload::rules()];
    }

    /**
     * Turning down a person proposed by the public (MCP).
     *
     * @return array<string, mixed>
     */
    public function speakerRejection(): array
    {
        return [...$this->speakerId(), ...$this->reason()];
    }

    /**
     * A page of the people list (MCP).
     *
     * @return array<string, mixed>
     */
    public function speakerFilters(): array
    {
        return [
            'status' => ['sometimes', 'nullable', Rule::in(PromiseSpeaker::STATUSES)],
            'limit' => ['sometimes', 'integer', 'between:1,500'],
            'offset' => ['sometimes', 'integer', 'min:0'],
        ];
    }

    /**
     * Searching people by name (MCP).
     *
     * @return array<string, mixed>
     */
    public function speakerSearch(): array
    {
        return ['query' => ['required', 'string', 'max:80']];
    }

    /**
     * Resolving a visitor's report, with an optional reviewer note (MCP).
     *
     * @return array<string, mixed>
     */
    public function reportReview(): array
    {
        return ['report_id' => ['required', 'integer'], ...$this->note()];
    }

    /**
     * Naming a sector by its id (MCP).
     *
     * @return array<string, mixed>
     */
    public function sectorId(): array
    {
        return ['id' => ['required', 'string']];
    }

    /**
     * Renaming a sector or changing its icon (MCP).
     *
     * @return array<string, mixed>
     */
    public function sectorChanges(): array
    {
        return [...$this->sectorId(), ...$this->sector(creating: false)];
    }

    /**
     * Showing or hiding a sector (MCP).
     *
     * @return array<string, mixed>
     */
    public function sectorToggle(): array
    {
        return [...$this->sectorId(), 'is_active' => ['required', 'boolean']];
    }

    /**
     * A new sector order (MCP). Unknown, repeated and missing ids are checked
     * by PromiseSectorService::orderProblems(), which names them for the agent.
     *
     * @return array<string, mixed>
     */
    public function sectorIds(): array
    {
        return ['ids' => $this->sectorOrder()['ids'], 'ids.*' => ['string']];
    }

    /** The promise an id names, or null when it names none. */
    private function promiseOrNull(?string $id): ?Promise
    {
        return $id === null || $id === '' ? null : Promise::find($id);
    }

    /**
     * An editor's image upload: a source screenshot or a speaker photo.
     *
     * @return array<string, mixed>
     */
    public function image(): array
    {
        return [
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192', 'dimensions:max_width=4800,max_height=4800'],
            'kind' => ['nullable', Rule::in(['speaker', 'source'])],
        ];
    }

    /**
     * A visitor's suggested promise: an existing speaker or a new name, the
     * statement and when and where it was made, and its sources.
     *
     * @return array<string, mixed>
     */
    public function suggestion(): array
    {
        return [
            'speaker_ref' => ['nullable', 'string', 'max:80', 'required_without:speaker_name'],
            'speaker_name' => ['nullable', 'string', 'max:255', 'required_without:speaker_ref'],
            'speaker_title' => ['nullable', 'string', 'max:255'],
            'title' => ['required', 'string', 'max:200'],
            'quote' => ['required', 'string', 'max:5000'],
            'statement_date' => [
                'required', 'date',
                'after_or_equal:'.Promise::EARLIEST_STATEMENT_DATE,
                'before_or_equal:'.Promise::today()->format('Y-m-d'),
            ],
            'statement_venue' => ['nullable', Rule::in(Promise::VENUES)],
            'deadline_wording' => ['nullable', 'string', 'max:255'],
            'source_urls' => ['required', 'array', 'min:1', 'max:5'],
            'source_urls.*' => ['required', 'url:http,https', 'max:2048'],
            'note' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function suggestionMessages(): array
    {
        return [
            'speaker_ref.required_without' => 'اختر المسؤول من القائمة أو اكتب اسمه',
            'speaker_name.required_without' => 'اختر المسؤول من القائمة أو اكتب اسمه',
            'speaker_name.max' => 'الاسم طويل جداً',
            'speaker_title.max' => 'المنصب طويل جداً',
            'title.required' => 'اكتب عنواناً مختصراً للوعد',
            'title.max' => 'العنوان طويل جداً (200 حرف كحد أقصى)',
            'quote.required' => 'اكتب نص الوعد كما قاله المسؤول',
            'quote.max' => 'النص طويل جداً',
            'statement_date.required' => 'حدد تاريخ التصريح',
            'statement_date.date' => 'تاريخ التصريح غير صالح',
            'statement_date.after_or_equal' => 'يغطي العداد الوعود التي أُطلقت منذ 8 كانون الأول 2024',
            'statement_date.before_or_equal' => 'لا يمكن أن يكون تاريخ التصريح في المستقبل',
            'statement_venue.in' => 'اختر مكان التصريح من القائمة',
            'deadline_wording.max' => 'عبارة الموعد طويلة جداً',
            'source_urls.required' => 'أضف رابطاً واحداً على الأقل للمصدر',
            'source_urls.min' => 'أضف رابطاً واحداً على الأقل للمصدر',
            'source_urls.max' => 'خمسة مصادر كحد أقصى',
            'source_urls.*.required' => 'أحد روابط المصادر فارغ',
            'source_urls.*.url' => 'يجب أن يكون رابط المصدر صالحاً ويبدأ بـ https://',
            'source_urls.*.max' => 'رابط المصدر طويل جداً',
            'note.max' => 'الملاحظات طويلة جداً',
        ];
    }

    /**
     * A visitor's report on a published promise. A progress report needs a
     * source link.
     *
     * @return array<string, mixed>
     */
    public function visitorReport(bool $isProgress): array
    {
        return [
            'kind' => ['required', Rule::in(PromiseReport::KINDS)],
            'body' => ['required', 'string', 'min:10', 'max:2000'],
            'source_url' => [
                Rule::requiredIf($isProgress),
                'nullable', 'url:http,https', 'max:2048',
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function visitorReportMessages(): array
    {
        return [
            'kind.required' => 'نوع الرسالة غير صالح',
            'kind.in' => 'نوع الرسالة غير صالح',
            'body.required' => 'اكتب ما تريد إبلاغنا به',
            'body.min' => 'اكتب 10 أحرف على الأقل',
            'body.max' => 'النص طويل جداً',
            'source_url.required' => 'أرفق رابطاً يثبت التحديث',
            'source_url.url' => 'يجب أن يكون الرابط صالحاً ويبدأ بـ https://',
            'source_url.max' => 'الرابط طويل جداً',
        ];
    }

    /**
     * A "will it be kept?" vote, from an account or a device.
     *
     * @return array<string, mixed>
     */
    public function vote(): array
    {
        return [
            'believes' => ['required', 'boolean'],
            'device_id' => ['nullable', 'string', 'max:64'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function voteMessages(): array
    {
        return [
            'believes.required' => 'اختر إجابة',
            'believes.boolean' => 'اختر إجابة',
            'device_id.string' => 'تعذّر تسجيل التصويت، أعد تحميل الصفحة وحاول مجدداً',
            'device_id.max' => 'تعذّر تسجيل التصويت، أعد تحميل الصفحة وحاول مجدداً',
        ];
    }

    /**
     * Arabic messages for every admin form. Keys a given form does not use are
     * ignored by the validator.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        $date = 'التاريخ غير صالح';
        $future = 'لا يمكن أن يكون التاريخ في المستقبل';
        $link = 'يجب أن يكون الرابط صالحاً ويبدأ بـ https://';
        $long = 'النص طويل جداً';
        $number = 'أدخل رقماً صحيحاً ضمن حدود معقولة';

        return [
            'speaker_ref.required' => 'اختر صاحب الوعد',
            'speaker_title.max' => $long,
            'title.required' => 'اكتب عنوان الوعد',
            'title.max' => 'العنوان طويل جداً (200 حرف كحد أقصى)',
            'summary.max' => $long,
            'quote.required' => 'اكتب نص الوعد كما قيل',
            'quote.max' => $long,
            'institution_id.exists' => 'الجهة المختارة غير موجودة',
            'govt_official_id.uuid' => 'معرّف المسؤول غير صالح',
            'govt_official_id.exists' => 'المسؤول المختار غير موجود في السير الذاتية',
            'sector_id.exists' => 'القطاع المختار غير موجود',
            'governorates.*.in' => 'إحدى المحافظات غير صالحة',
            'tags.max' => 'عشرة وسوم كحد أقصى',
            'tags.*.max' => 'أحد الوسوم طويل جداً',
            'statement_date.required' => 'حدد تاريخ التصريح',
            'statement_date.date_format' => $date,
            'statement_date.after_or_equal' => 'يغطي العداد الوعود التي أُطلقت منذ 8 كانون الأول 2024',
            'statement_date.before_or_equal' => $future,
            'statement_venue.required' => 'اختر مكان التصريح',
            'statement_venue.in' => 'اختر مكان التصريح من القائمة',
            'deadline_wording.max' => $long,
            'deadline_date.date_format' => $date,
            'deadline_date.after_or_equal' => 'لا يمكن أن يسبق الموعد تاريخ التصريح',
            'deadline_reasoning.max' => $long,
            'target_value.numeric' => $number,
            'target_value.between' => $number,
            'target_unit.required_with' => 'حدد وحدة الهدف',
            'target_unit.max' => $long,
            'baseline_value.numeric' => $number,
            'baseline_value.between' => $number,
            'baseline_note.max' => $long,
            'deadline_date.required' => 'حدد موعد الإنجاز الجديد',
            'restates_promise_id.exists' => 'يجب أن يكون الوعد السابق منشوراً',
            'restates_promise_id.not_in' => 'لا يمكن أن يكون الوعد إعادة لنفسه',
            'related_promise_ids.max' => 'عشرون وعداً مرتبطاً كحد أقصى',
            'related_promise_ids.*.exists' => 'يجب أن يكون الوعد المرتبط منشوراً',
            'related_promise_ids.*.not_in' => 'لا يمكن للوعد أن يرتبط بنفسه',
            'sources.required' => 'أضف مصدراً واحداً على الأقل',
            'sources.min' => 'أضف مصدراً واحداً على الأقل',
            'sources.max' => 'عشرون مصدراً كحد أقصى',
            'sources.*.url.required' => 'رابط المصدر مطلوب',
            'sources.*.url.url' => $link,
            'sources.*.url.max' => 'الرابط طويل جداً',
            'sources.*.outlet.max' => $long,
            'sources.*.type.required' => 'اختر نوع المصدر',
            'sources.*.type.in' => 'اختر نوع المصدر من القائمة',
            'sources.*.published_date.date_format' => $date,
            'sources.*.language.in' => 'اختر اللغة من القائمة',
            'sources.*.archive_url.url' => $link,
            'sources.*.screenshot_url.regex' => $link,
            'sources.*.video_timestamp.regex' => 'اكتب الدقيقة بصيغة 12:34 أو 1:02:03',
            'status.required' => 'اختر الحالة الجديدة',
            'status.in' => 'اختر الحالة من القائمة',
            'status.not_in' => 'هذه هي الحالة الحالية للوعد',
            'happened_on.required' => 'حدد تاريخ الحدث',
            'happened_on.date_format' => $date,
            'happened_on.before_or_equal' => $future,
            'body.required_unless' => 'اكتب نص البند',
            'body.max' => $long,
            'value.required_if' => 'أدخل القيمة المحققة',
            'value.numeric' => $number,
            'value.between' => $number,
            'source_url.required' => 'يجب إرفاق رابط مصدر',
            'source_url.url' => $link,
            'archive_url.url' => $link,
            'type.required' => 'اختر نوع البند',
            'type.in' => 'اختر نوع البند من القائمة',
            'reason.max' => RejectionReason::message(),
            'note.max' => $long,
            'image.required' => 'اختر صورة',
            'image.image' => 'الملف ليس صورة',
            'image.mimes' => 'الصيغ المقبولة: JPG وPNG وWebP',
            'image.max' => 'حجم الصورة يتجاوز 8 ميغابايت',
            'ref.required_without' => 'اختر شخصاً أو اكتب اسمه',
            'name.required' => 'اكتب الاسم',
            'name.required_without' => 'اختر شخصاً أو اكتب اسمه',
            'name.max' => $long,
            'image_url.regex' => $link,
            'x_handle.regex' => 'اكتب اسم الحساب على إكس بأحرف إنكليزية وأرقام فقط (15 حرفاً كحد أقصى)',
            'id.required' => 'اكتب المعرّف',
            'id.regex' => 'المعرّف بأحرف إنكليزية صغيرة وأرقام وشرطات فقط',
            'id.unique' => 'هذا المعرّف مستخدم',
            'id.max' => 'المعرّف طويل جداً',
            'label.required' => 'اكتب اسم القطاع',
            'label.max' => $long,
            'ids.required' => 'تعذّر حفظ الترتيب',
            'ids.*.exists' => 'تعذّر حفظ الترتيب',
            'ids.*.distinct' => 'تعذّر حفظ الترتيب',
            'version.required' => 'أعد تحميل الصفحة ثم احفظ تعديلك',
            'version.integer' => 'أعد تحميل الصفحة ثم احفظ تعديلك',
            'version.min' => 'أعد تحميل الصفحة ثم احفظ تعديلك',
        ];
    }

    /**
     * Searching the public promises: a text, a state, a sector, a governorate,
     * and how many promises to return.
     *
     * @return array<string, mixed>
     */
    public function publicSearch(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'state' => 'sometimes|nullable|string|max:64',
            'sector' => 'sometimes|nullable|string|max:64',
            'governorate' => 'sometimes|nullable|string|max:64',
            'limit' => 'sometimes|integer|min:1|max:100',
        ];
    }
}
