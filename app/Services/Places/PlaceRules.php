<?php

namespace App\Services\Places;

use App\Models\PlaceEditSuggestion;
use App\Models\PlaceReport;
use App\Support\Facts;
use App\Support\RejectionReason;
use Illuminate\Validation\Rule;

/**
 * Validation rules and messages for places, in one place.
 *
 * The public submission form, the owner management endpoints, the admin editor
 * and the agent tools all accept the same fields, and their Arabic refusals are
 * part of the product contract. One definition per field and one message map
 * mean a new limit or a reworded refusal cannot reach only one surface.
 *
 * Bounds and lengths are constants rather than inline numbers so the rule text
 * and the message that quotes it stay in step. The geography and the category
 * vocabulary are not owned here: they are shared facts
 * (resources/data/syria.json, places.json) that the browser reads too.
 */
final class PlaceRules
{
    public const MAX_NAME = 160;

    public const MIN_DESCRIPTION = 20;

    public const MAX_DESCRIPTION = 1000;

    /** The upload cap, in kilobytes, before GD touches the bitmap. */
    public const MAX_PHOTO_KILOBYTES = 12288;

    public const MIN_PHOTO_EDGE = 200;

    public const MAX_PHOTO_EDGE = 6000;

    /**
     * The Syrian box every coordinate must fall inside, as the strings the
     * Arabic message prints (the forms show "32.0", not "32"). The bounds
     * themselves live in resources/data/syria.json, next to the box the client
     * and the POI search use.
     */
    public static function latMin(): string
    {
        return self::bound('lat_min');
    }

    public static function latMax(): string
    {
        return self::bound('lat_max');
    }

    public static function lngMin(): string
    {
        return self::bound('lng_min');
    }

    public static function lngMax(): string
    {
        return self::bound('lng_max');
    }

    /**
     * @return array<int, string>
     */
    public static function statuses(): array
    {
        return Facts::placeStatuses();
    }

    /**
     * @return array<int, string>
     */
    public static function categories(): array
    {
        return Facts::placeCategories();
    }

    /**
     * The box as [minLng, minLat, maxLng, maxLat].
     *
     * @return array{0: float, 1: float, 2: float, 3: float}
     */
    public static function syriaBox(): array
    {
        return Facts::syriaBox();
    }

    /**
     * One box boundary, printed the way the forms show it ("32.0", not "32").
     */
    private static function bound(string $edge): string
    {
        return number_format((float) Facts::syria()['bbox'][$edge], 1, '.', '');
    }

    /**
     * A new submission: every field, with at least one photo.
     *
     * @return array<string, mixed>
     */
    public function store(): array
    {
        return [
            'name' => $this->name(),
            'category' => $this->category(),
            'description' => $this->description(),
            'lat' => $this->lat(),
            'lng' => $this->lng(),
            ...$this->photos(),
        ];
    }

    /**
     * The owner's edit form: any subset of the text fields.
     *
     * @return array<string, mixed>
     */
    public function details(): array
    {
        return [
            'name' => $this->name(partial: true),
            'category' => $this->category(partial: true),
            'description' => $this->description(partial: true),
        ];
    }

    /**
     * The admin editor: the same text fields plus the pin.
     *
     * @return array<string, mixed>
     */
    public function edit(): array
    {
        return [
            ...$this->details(),
            'lat' => $this->lat(partial: true),
            'lng' => $this->lng(partial: true),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function location(): array
    {
        return [
            'lat' => $this->lat(),
            'lng' => $this->lng(),
        ];
    }

    /**
     * The public list filters (/places).
     *
     * @return array<string, mixed>
     */
    public function listFilters(): array
    {
        return [
            'category' => ['sometimes', 'string', Rule::in(self::categories())],
            'q' => ['sometimes', 'string', 'max:100'],
            'sort' => ['sometimes', Rule::in(['newest', 'popular'])],
            'user_id' => ['sometimes', 'integer', 'min:1'],
            // A governorate id (`damascus`, `rural-damascus`, …), as the hubs use.
            'governorate' => ['sometimes', 'string', Rule::in(array_column(Facts::governorates(), 'id'))],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    /**
     * The page of the account's saved places.
     *
     * @return array<string, mixed>
     */
    public function savesPage(): array
    {
        return ['page' => ['sometimes', 'integer', 'min:1']];
    }

    /**
     * The photo grid's filter: one author's photos.
     *
     * @return array<string, mixed>
     */
    public function photoGridFilters(): array
    {
        return [
            'user_id' => ['sometimes', 'integer', 'min:1'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    /**
     * The guides leaderboard's sort.
     *
     * @return array<string, mixed>
     */
    public function guideSort(): array
    {
        return ['sort' => ['sometimes', Rule::in(GuideLeaderboard::SORTS)]];
    }

    /**
     * The admin list's moderation status filter.
     *
     * @return array<string, mixed>
     */
    public function adminFilters(): array
    {
        return ['status' => $this->statusFilter()];
    }

    /**
     * A rejection's optional reason, shown to the author.
     *
     * @return array<string, mixed>
     */
    public function rejection(): array
    {
        return ['reason' => RejectionReason::rules()];
    }

    /**
     * @return array<string, string>
     */
    public function rejectionMessages(): array
    {
        return RejectionReason::messages();
    }

    /**
     * A visitor's report on a published place.
     *
     * @return array<string, mixed>
     */
    public function report(): array
    {
        return [
            'reason' => ['required', 'string', Rule::in(PlaceReport::REASONS)],
            'details' => 'nullable|string|max:1000',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function reportMessages(): array
    {
        return [
            'reason.required' => 'اختر سبب البلاغ',
            'reason.in' => 'سبب البلاغ غير صالح',
            'details.max' => 'التفاصيل يجب ألا تتجاوز 1000 حرف',
        ];
    }

    /**
     * The report queue's status filter: a stored status, or `all`.
     *
     * @return array<string, mixed>
     */
    public function reportFilters(): array
    {
        return ['status' => ['sometimes', Rule::in([...PlaceReport::STATUSES, 'all'])]];
    }

    /**
     * Deciding a report: dismiss it, or uphold it and unpublish the place.
     *
     * @return array<string, mixed>
     */
    public function reportDecision(): array
    {
        return ['action' => 'required|string|in:dismiss,unpublish'];
    }

    /**
     * An agent resolving one place report.
     *
     * @return array<string, mixed>
     */
    public function resolveReport(): array
    {
        return [
            'report_id' => ['required', 'integer', 'min:1'],
            ...$this->reportDecision(),
        ];
    }

    /**
     * An agent naming one place.
     *
     * @return array<string, mixed>
     */
    public function placeRef(): array
    {
        return ['place_id' => 'required|integer|min:1'];
    }

    /**
     * An agent naming one photo.
     *
     * @return array<string, mixed>
     */
    public function photoRef(): array
    {
        return ['photo_id' => 'required|integer|min:1'];
    }

    /**
     * An agent's permanent delete: the place, and an explicit confirmation.
     *
     * @return array<string, mixed>
     */
    public function deletion(): array
    {
        return [...$this->placeRef(), 'confirm' => 'required|boolean'];
    }

    /**
     * An agent's rejection: the place, and the optional reason.
     *
     * @return array<string, mixed>
     */
    public function placeRejection(): array
    {
        return [...$this->placeRef(), ...$this->rejection()];
    }

    /**
     * An agent's edit: the place, and only the admin-editor fields to change.
     *
     * @return array<string, mixed>
     */
    public function placeChanges(): array
    {
        return [...$this->placeRef(), ...$this->edit()];
    }

    /**
     * A page of a moderation listing.
     *
     * @return array<string, mixed>
     */
    public function paging(): array
    {
        return [
            'page' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|min:1|max:100',
        ];
    }

    /**
     * An agent's moderation queue: the admin list's status filter, paged.
     *
     * @return array<string, mixed>
     */
    public function moderationQueue(): array
    {
        return [...$this->adminFilters(), ...$this->paging()];
    }

    /**
     * An agent's report queue: the report status filter, paged.
     *
     * @return array<string, mixed>
     */
    public function reportQueue(): array
    {
        return [...$this->reportFilters(), ...$this->paging()];
    }

    /**
     * The data-quality audit: which kinds to run, and how many findings each.
     *
     * @return array<string, mixed>
     */
    public function auditFilters(): array
    {
        return [
            'kinds' => ['sometimes', 'array'],
            'kinds.*' => ['string', Rule::in(PlaceAuditService::KINDS)],
            'limit' => ['sometimes', 'integer', 'min:1', 'max:200'],
        ];
    }

    /**
     * Merging a duplicate place into the one kept.
     *
     * @return array<string, mixed>
     */
    public function merge(): array
    {
        return [
            'source_id' => ['required', 'integer', 'min:1'],
            'target_id' => ['required', 'integer', 'min:1'],
            'dry_run' => ['sometimes', 'boolean'],
            'keep_description' => ['sometimes', 'string', Rule::in(PlaceMergeService::KEEP_DESCRIPTION_OPTIONS)],
        ];
    }

    /**
     * The geocoder proxy's query.
     *
     * @return array<string, mixed>
     */
    public function geocode(): array
    {
        return ['q' => ['required', 'string', 'min:2', 'max:100']];
    }

    /**
     * The nearby drawer's query. The bounds here are the geographic ones, not
     * the Syria box: a visitor near the border may legitimately ask about a
     * point outside it.
     *
     * @return array<string, mixed>
     */
    public function nearby(): array
    {
        $radius = Facts::places()['nearby'];

        return [
            'lat' => ['required', 'numeric', 'between:-90,90'],
            'lng' => ['required', 'numeric', 'between:-180,180'],
            'radius_km' => ['sometimes', 'numeric', 'between:'.$radius['radius_km_min'].','.$radius['radius_km_max']],
            // Strict boolean rule rejects the "true"/"false" strings axios puts in query params.
            'include_pending' => ['sometimes', 'in:0,1,true,false'],
        ];
    }

    /**
     * One or more photos, as the submission form sends them.
     *
     * @return array<string, mixed>
     */
    public function photos(): array
    {
        return [
            'photos' => ['required', 'array', 'min:1', 'max:'.PlaceModerationService::MAX_PHOTOS_PER_PLACE],
            'photos.*' => $this->photoFile(),
        ];
    }

    /**
     * A single photo, as the add-photo endpoint sends it.
     *
     * @return array<string, mixed>
     */
    public function photo(): array
    {
        return ['photo' => $this->photoFile()];
    }

    /**
     * The moderation status filter: the three stored values plus "all".
     *
     * @return array<int, mixed>
     */
    public function statusFilter(bool $partial = true): array
    {
        return [
            ...($partial ? ['sometimes'] : []),
            Rule::in([...self::statuses(), 'all']),
        ];
    }

    /**
     * @return array<int, mixed>
     */
    public function name(bool $partial = false): array
    {
        return [...($partial ? ['sometimes', 'required'] : ['required']), 'string', 'max:'.self::MAX_NAME];
    }

    /**
     * @return array<int, mixed>
     */
    public function category(bool $partial = false): array
    {
        return [...($partial ? ['sometimes', 'required'] : ['required']), 'string', Rule::in(self::categories())];
    }

    /**
     * @return array<int, mixed>
     */
    public function description(bool $partial = false): array
    {
        return [
            ...($partial ? ['sometimes', 'required'] : ['required']), 'string',
            'min:'.self::MIN_DESCRIPTION, 'max:'.self::MAX_DESCRIPTION,
        ];
    }

    /**
     * @return array<int, mixed>
     */
    public function lat(bool $partial = false): array
    {
        return [...($partial ? ['sometimes', 'required'] : ['required']), 'numeric', 'between:'.self::latMin().','.self::latMax()];
    }

    /**
     * @return array<int, mixed>
     */
    public function lng(bool $partial = false): array
    {
        return [...($partial ? ['sometimes', 'required'] : ['required']), 'numeric', 'between:'.self::lngMin().','.self::lngMax()];
    }

    /**
     * The one photo rule: the format and the size ceilings, plus dimension
     * bounds because max_width/max_height cap decompression bombs before GD
     * allocates the bitmap.
     *
     * @return array<int, string>
     */
    private function photoFile(): array
    {
        return [
            'required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:'.self::MAX_PHOTO_KILOBYTES,
            'dimensions:min_width='.self::MIN_PHOTO_EDGE.',min_height='.self::MIN_PHOTO_EDGE
            .',max_width='.self::MAX_PHOTO_EDGE.',max_height='.self::MAX_PHOTO_EDGE,
        ];
    }

    /**
     * Arabic messages for every place form. Keys a given form does not use are
     * ignored by the validator.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        $name = 'أدخل اسم المكان';
        $nameText = 'اسم المكان يجب أن يكون نصاً';
        $nameLong = sprintf('اسم المكان يجب ألا يتجاوز %d حرفاً', self::MAX_NAME);
        $category = 'اختر التصنيف';
        $categoryInvalid = 'التصنيف المختار غير صالح';
        $descriptionRequired = 'أدخل وصف المكان';
        $descriptionText = 'الوصف يجب أن يكون نصاً';
        $descriptionShort = sprintf('الوصف يجب ألا يقل عن %d حرفاً', self::MIN_DESCRIPTION);
        $descriptionLong = sprintf('الوصف يجب ألا يتجاوز %d حرف', self::MAX_DESCRIPTION);
        $pinRequired = 'حدد موقع المكان على الخريطة';
        $latNumber = 'خط العرض يجب أن يكون رقماً';
        $lngNumber = 'خط الطول يجب أن يكون رقماً';
        $latBetween = sprintf('خط العرض يجب أن يكون بين %s و %s (داخل سوريا)', self::latMin(), self::latMax());
        $lngBetween = sprintf('خط الطول يجب أن يكون بين %s و %s (داخل سوريا)', self::lngMin(), self::lngMax());
        $photosRequired = 'أضف صورة واحدة على الأقل';
        $photosInvalid = 'صيغة الصور المرسلة غير صالحة';
        $photosMax = sprintf('الحد الأقصى %d صور', PlaceModerationService::MAX_PHOTOS_PER_PLACE);
        $megabytes = self::MAX_PHOTO_KILOBYTES / 1024;
        $uploadFailed = sprintf('تعذر رفع الصورة، تأكد أن حجمها لا يتجاوز %d ميغابايت', $megabytes);
        $unreadable = 'تعذر قراءة إحدى الصور، أعد اختيارها';
        $notImage = 'الملف يجب أن يكون صورة';
        $formats = 'الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP';
        $tooBig = sprintf('حجم الصورة يجب ألا يتجاوز %d ميغابايت', $megabytes);
        $dimensions = sprintf(
            'أبعاد الصورة يجب أن تكون بين %dx%d و %dx%d بكسل',
            self::MIN_PHOTO_EDGE, self::MIN_PHOTO_EDGE, self::MAX_PHOTO_EDGE, self::MAX_PHOTO_EDGE,
        );

        return [
            'name.required' => $name,
            'name.string' => $nameText,
            'name.max' => $nameLong,
            'category.required' => $category,
            'category.string' => $categoryInvalid,
            'category.in' => $categoryInvalid,
            'description.required' => $descriptionRequired,
            'description.string' => $descriptionText,
            'description.min' => $descriptionShort,
            'description.max' => $descriptionLong,
            'lat.required' => $pinRequired,
            'lat.numeric' => $latNumber,
            'lat.between' => $latBetween,
            'lng.required' => $pinRequired,
            'lng.numeric' => $lngNumber,
            'lng.between' => $lngBetween,
            'photos.required' => $photosRequired,
            'photos.array' => $photosInvalid,
            'photos.min' => $photosRequired,
            'photos.max' => $photosMax,
            'photos.*.uploaded' => $uploadFailed,
            'photos.*.required' => $unreadable,
            'photos.*.image' => $notImage,
            'photos.*.mimes' => $formats,
            'photos.*.max' => $tooBig,
            'photos.*.dimensions' => $dimensions,
            'photo.required' => 'أضف صورة',
            'photo.uploaded' => $uploadFailed,
            'photo.image' => $notImage,
            'photo.mimes' => $formats,
            'photo.max' => $tooBig,
            'photo.dimensions' => $dimensions,
        ];
    }

    /**
     * The owner's move-pin form has always asked for the coordinates with the
     * shorter wording; every other place refusal is shared.
     *
     * @return array<string, string>
     */
    public function locationMessages(): array
    {
        return array_replace($this->messages(), [
            'lat.required' => 'أدخل الإحداثيات',
            'lng.required' => 'أدخل الإحداثيات',
        ]);
    }

    /**
     * Visitor-proposed structured edit to a published place.
     *
     * @return array<string, mixed>
     */
    public function editSuggestion(): array
    {
        return [
            'name' => ['nullable', 'string', 'min:2', 'max:'.self::MAX_NAME],
            'category' => ['nullable', 'string', Rule::in(self::categories())],
            'description' => ['nullable', 'string', 'min:'.self::MIN_DESCRIPTION, 'max:'.self::MAX_DESCRIPTION],
            'lat' => ['nullable', 'required_with:lng', 'numeric', 'between:'.self::latMin().','.self::latMax()],
            'lng' => ['nullable', 'required_with:lat', 'numeric', 'between:'.self::lngMin().','.self::lngMax()],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Optional resolution note when approving or rejecting a place edit suggestion.
     *
     * @return array<string, mixed>
     */
    public function reviewEditSuggestion(): array
    {
        return [
            'resolution_note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * An agent's edit-suggestion queue: status filter, paged.
     *
     * @return array<string, mixed>
     */
    public function editSuggestionQueue(): array
    {
        return [
            'status' => ['sometimes', 'string', Rule::in([...PlaceEditSuggestion::STATUSES, 'all'])],
            ...$this->paging(),
        ];
    }

    /**
     * An agent approving or rejecting one place edit suggestion.
     *
     * @return array<string, mixed>
     */
    public function mcpReviewEditSuggestion(): array
    {
        return [
            'suggestion_id' => ['required', 'integer', 'min:1'],
            ...$this->reviewEditSuggestion(),
        ];
    }
}
