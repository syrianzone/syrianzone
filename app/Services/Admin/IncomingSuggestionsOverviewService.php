<?php

namespace App\Services\Admin;

use App\Models\DirectorySuggestion;
use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\PlaceReport;
use App\Models\Promise;
use App\Models\PromiseReport;
use App\Models\PromiseSpeaker;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RouteDraft;
use App\Models\User;
use App\Services\Directories\DirectorySuggestionService;
use App\Support\JsonMap;
use Illuminate\Support\Facades\Schema;

/**
 * Superadmin overview of every incoming community suggestion, submission,
 * report, and draft waiting for review across all platform sections.
 */
final class IncomingSuggestionsOverviewService
{
    /**
     * Ordered section metadata for the overview cards and filters.
     *
     * @var array<string, array{label: string, admin_url: string}>
     */
    private const SECTIONS = [
        'govtcvs' => [
            'label' => 'السير الذاتية للمسؤولين',
            'admin_url' => '/admin/govtcvs',
        ],
        'syofficial' => [
            'label' => 'الحسابات الرسمية',
            'admin_url' => '/admin/syofficial',
        ],
        'govapps' => [
            'label' => 'التطبيقات الحكومية',
            'admin_url' => '/admin/govapps',
        ],
        'phonebook' => [
            'label' => 'دليل الهاتف',
            'admin_url' => '/admin/phonebook',
        ],
        'abroad' => [
            'label' => 'السوريون في الخارج',
            'admin_url' => '/admin/abroad',
        ],
        'sites' => [
            'label' => 'المواقع السورية',
            'admin_url' => '/admin/sites',
        ],
        'jobs' => [
            'label' => 'فرص العمل',
            'admin_url' => '/admin/jobs',
        ],
        'codex' => [
            'label' => 'مجتمع كوديكس',
            'admin_url' => '/admin/codex',
        ],
        'martyrs' => [
            'label' => 'شهداء الثورة',
            'admin_url' => '/admin/martyrs',
        ],
        'justice' => [
            'label' => 'العدالة الانتقالية',
            'admin_url' => '/admin/justice',
        ],
        'universities' => [
            'label' => 'الجامعات السورية',
            'admin_url' => '/universities',
        ],
        'promises' => [
            'label' => 'عداد الوعود',
            'admin_url' => '/admin/promises/review',
        ],
        'places' => [
            'label' => 'مشوار',
            'admin_url' => '/admin/places',
        ],
        'transit' => [
            'label' => 'ترانزيت',
            'admin_url' => '/admin/transit',
        ],
        'recipes' => [
            'label' => 'وصفاتنا',
            'admin_url' => '/admin/recipes',
        ],
    ];

    /**
     * Capabilities that grant moderation access to each inbox section.
     * Holding any single listed capability grants access to that section.
     *
     * @var array<string, list<string>>
     */
    private const SECTION_CAPABILITIES = [
        'govtcvs' => ['govtcvs.edit'],
        'syofficial' => ['syofficial.edit'],
        'govapps' => ['govapps.edit'],
        'phonebook' => ['phonebook.edit'],
        'abroad' => ['abroad.edit'],
        'jobs' => ['jobs.edit'],
        'codex' => ['codex.edit'],
        'martyrs' => ['martyrs.edit'],
        'justice' => ['justice.edit'],
        'universities' => ['universities.edit'],
        // 'sites' is intentionally omitted here: /admin/sites is superadmin-only,
        // so only $user->isSuperAdmin() (handled above) receives the 'sites' section.
        'promises' => ['promises.review'],
        'places' => ['places.review', 'places.approve'],
        'transit' => ['transit.review_drafts'],
        'recipes' => ['recipes.review', 'recipes.approve'],
    ];

    public function __construct(
        private readonly DirectorySuggestionService $directorySuggestions,
    ) {}

    /**
     * Ordered section IDs this user is allowed to moderate in the inbox.
     *
     * @return list<string>
     */
    public function allowedSectionsFor(User $user): array
    {
        if ($user->isSuperAdmin()) {
            return array_keys(self::SECTIONS);
        }

        $allowed = [];
        foreach (self::SECTION_CAPABILITIES as $section => $capabilities) {
            foreach ($capabilities as $capability) {
                if ($user->hasPermission($capability)) {
                    $allowed[] = $section;
                    break;
                }
            }
        }

        return $allowed;
    }

    /**
     * Whether the user can access the cross-section incoming suggestions inbox.
     */
    public function canAccess(User $user): bool
    {
        return $this->allowedSectionsFor($user) !== [];
    }

    /**
     * Total count of pending incoming items across all sections (lightweight
     * aggregate for the superadmin dashboard badge).
     */
    public function totalPendingCount(): int
    {
        return DirectorySuggestion::pending()->count()
            + Promise::inReviewQueue()->count()
            + PromiseSpeaker::inReviewQueue()->count()
            + PromiseReport::inReviewQueue()->count()
            + Place::where('status', 'pending')->count()
            + PlaceReport::where('status', 'open')->whereHas('place')->count()
            + PlaceEditSuggestion::pending()->whereHas('place')->count()
            + RouteDraft::where('status', 'pending')->count()
            + $this->pendingRecipesCount();
    }

    private function pendingRecipesCount(): int
    {
        if (! Schema::hasTable('recipes')) {
            return 0;
        }

        $count = Recipe::where('status', Recipe::STATUS_PENDING)->count()
            + Recipe::where('status', Recipe::STATUS_APPROVED)->where('needs_reapproval', true)->count();

        if (Schema::hasTable('recipe_reports')) {
            $count += RecipeReport::where('status', RecipeReport::STATUS_PENDING)->count();
        }

        if (Schema::hasTable('recipe_lists')) {
            $count += RecipeList::where('status', RecipeList::STATUS_REVIEW)->count();
        }

        return $count;
    }

    /**
     * Total count of pending incoming items scoped to the sections (and transit
     * cities) this user is allowed to moderate.
     */
    public function totalPendingCountFor(User $user): int
    {
        if ($user->isSuperAdmin()) {
            return $this->totalPendingCount();
        }

        $allowed = $this->allowedSectionsFor($user);
        if ($allowed === []) {
            return 0;
        }

        $total = 0;

        $allowedDirectoryModules = array_values(array_intersect(DirectorySuggestion::MODULES, $allowed));
        if ($allowedDirectoryModules !== []) {
            $total += DirectorySuggestion::pending()
                ->whereIn('module', $allowedDirectoryModules)
                ->count();
        }

        if (in_array('promises', $allowed, true)) {
            $total += Promise::inReviewQueue()->count()
                + PromiseSpeaker::inReviewQueue()->count()
                + PromiseReport::inReviewQueue()->count();
        }

        if (in_array('places', $allowed, true)) {
            $total += Place::where('status', 'pending')->count()
                + PlaceReport::where('status', 'open')->whereHas('place')->count()
                + PlaceEditSuggestion::pending()->whereHas('place')->count();
        }

        if (in_array('transit', $allowed, true)) {
            $draftQuery = RouteDraft::where('status', 'pending');
            $allowedCities = $user->allowedTransitCities();
            if ($allowedCities !== null) {
                $draftQuery->whereIn('city_id', $allowedCities);
            }
            $total += $draftQuery->count();
        }

        if (in_array('recipes', $allowed, true)) {
            $total += $this->pendingRecipesCount();
        }

        return $total;
    }

    /**
     * Full cross-section overview: per-section pending summaries + unified
     * newest-first feed of incoming items.
     *
     * @return array{total_pending: int, sections: list<array{id: string, label: string, admin_url: string, pending_count: int, breakdown: list<array{label: string, count: int}>}>, items: list<array{uid: string, section: string, item_type: string, record_id: int|string, title: string, subtitle: string|null, details: string|null, payload: array<string, string|int|bool>, source_url: string|null, submitter_name: string, created_at: string|null, section_admin_url: string, item_admin_url: string|null, action_meta: array<string, string|int|bool|null>}>, generated_at: string}
     */
    public function overview(int $perQueueLimit = 60): array
    {
        return $this->buildOverview(array_keys(self::SECTIONS), null, $perQueueLimit);
    }

    /**
     * Cross-section overview filtered to the sections (and transit cities) the
     * user is allowed to moderate.
     *
     * @return array{total_pending: int, sections: list<array{id: string, label: string, admin_url: string, pending_count: int, breakdown: list<array{label: string, count: int}>}>, items: list<array{uid: string, section: string, item_type: string, record_id: int|string, title: string, subtitle: string|null, details: string|null, payload: array<string, string|int|bool>, source_url: string|null, submitter_name: string, created_at: string|null, section_admin_url: string, item_admin_url: string|null, action_meta: array<string, string|int|bool|null>}>, generated_at: string}
     */
    public function overviewFor(User $user, int $perQueueLimit = 60): array
    {
        $allowedSections = $this->allowedSectionsFor($user);
        $allowedCities = $user->isSuperAdmin() ? null : $user->allowedTransitCities();

        return $this->buildOverview($allowedSections, $allowedCities, $perQueueLimit);
    }

    /**
     * @param  list<string>  $allowedSections
     * @param  list<string>|null  $allowedTransitCities
     * @return array{total_pending: int, sections: list<array{id: string, label: string, admin_url: string, pending_count: int, breakdown: list<array{label: string, count: int}>}>, items: list<array{uid: string, section: string, item_type: string, record_id: int|string, title: string, subtitle: string|null, details: string|null, payload: array<string, string|int|bool>, source_url: string|null, submitter_name: string, created_at: string|null, section_admin_url: string, item_admin_url: string|null, action_meta: array<string, string|int|bool|null>}>, generated_at: string}
     */
    private function buildOverview(array $allowedSections, ?array $allowedTransitCities, int $perQueueLimit): array
    {
        $items = [];
        $sectionSummaries = [];

        // 1. Directory suggestions (govtcvs, syofficial, govapps, phonebook)
        $allowedDirectoryModules = array_values(array_intersect(DirectorySuggestion::MODULES, $allowedSections));
        if ($allowedDirectoryModules !== []) {
            $dirCountsRaw = DirectorySuggestion::pending()
                ->whereIn('module', $allowedDirectoryModules)
                ->selectRaw('module, kind, count(*) as aggregate')
                ->groupBy('module', 'kind')
                ->get();

            $dirCounts = [];
            foreach ($allowedDirectoryModules as $module) {
                $dirCounts[$module] = ['add' => 0, 'edit' => 0];
            }
            foreach ($dirCountsRaw as $row) {
                $mod = (string) $row->module;
                $kind = (string) $row->kind;
                if (isset($dirCounts[$mod][$kind])) {
                    $dirCounts[$mod][$kind] = (int) $row->aggregate;
                }
            }

            foreach ($allowedDirectoryModules as $module) {
                $pendingAdd = $dirCounts[$module]['add'];
                $pendingEdit = $dirCounts[$module]['edit'];
                $meta = self::SECTIONS[$module];

                $sectionSummaries[$module] = [
                    'id' => $module,
                    'label' => $meta['label'],
                    'admin_url' => $meta['admin_url'],
                    'pending_count' => $pendingAdd + $pendingEdit,
                    'breakdown' => array_values(array_filter([
                        $pendingAdd > 0 ? ['label' => 'إضافة', 'count' => $pendingAdd] : null,
                        $pendingEdit > 0 ? ['label' => 'تعديل', 'count' => $pendingEdit] : null,
                    ])),
                ];

                $rows = DirectorySuggestion::forModule($module)
                    ->pending()
                    ->with('user:id,name')
                    ->latest('created_at')
                    ->limit($perQueueLimit)
                    ->get();

                foreach ($rows as $suggestion) {
                    $presented = $this->directorySuggestions->present($suggestion);
                    $items[] = [
                        'uid' => 'dir:'.$suggestion->id,
                        'section' => $module,
                        'item_type' => $suggestion->kind === 'add' ? 'directory_add' : 'directory_edit',
                        'record_id' => $suggestion->id,
                        'title' => $suggestion->title,
                        'subtitle' => $suggestion->target_label,
                        'details' => $suggestion->details,
                        'payload' => $presented['payload'],
                        'source_url' => $suggestion->source_url,
                        'submitter_name' => $presented['submitter_name'],
                        'created_at' => $presented['created_at'],
                        'section_admin_url' => $meta['admin_url'],
                        'item_admin_url' => $presented['target_edit_url'],
                        'action_meta' => [
                            'module' => $module,
                        ],
                    ];
                }
            }
        }

        // 2. Promises (pending promises, proposed speakers, visitor reports)
        if (in_array('promises', $allowedSections, true)) {
            $pendingPromisesCount = Promise::inReviewQueue()->count();
            $pendingSpeakersCount = PromiseSpeaker::inReviewQueue()->count();
            $pendingPromiseReportsCount = PromiseReport::inReviewQueue()->count();

            $sectionSummaries['promises'] = [
                'id' => 'promises',
                'label' => self::SECTIONS['promises']['label'],
                'admin_url' => self::SECTIONS['promises']['admin_url'],
                'pending_count' => $pendingPromisesCount + $pendingSpeakersCount + $pendingPromiseReportsCount,
                'breakdown' => array_values(array_filter([
                    $pendingPromisesCount > 0 ? ['label' => 'وعود', 'count' => $pendingPromisesCount] : null,
                    $pendingSpeakersCount > 0 ? ['label' => 'أشخاص', 'count' => $pendingSpeakersCount] : null,
                    $pendingPromiseReportsCount > 0 ? ['label' => 'بلاغات وتحديثات', 'count' => $pendingPromiseReportsCount] : null,
                ])),
            ];

            $pendingPromises = Promise::inReviewQueue()
                ->with(['speaker:id,name,status', 'submitter:id,name'])
                ->withCount('sources')
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($pendingPromises as $promise) {
                $items[] = [
                    'uid' => 'promise:'.$promise->id,
                    'section' => 'promises',
                    'item_type' => 'promise_suggestion',
                    'record_id' => $promise->id,
                    'title' => $promise->title,
                    'subtitle' => $promise->speaker?->name,
                    'details' => $promise->submitter_note ?: ($promise->summary ?: $promise->quote),
                    'payload' => array_filter([
                        'sources_count' => (int) ($promise->sources_count ?? 0),
                        'statement_date' => $promise->statement_date?->format('Y-m-d'),
                        'origin' => $promise->origin,
                    ], fn ($v) => $v !== null && $v !== ''),
                    'source_url' => null,
                    'submitter_name' => $promise->submitter?->name ?? 'مستخدم',
                    'created_at' => $promise->created_at?->toIso8601String(),
                    'section_admin_url' => '/admin/promises/review',
                    'item_admin_url' => "/admin/promises/{$promise->id}/edit",
                    'action_meta' => [
                        'sources_count' => (int) ($promise->sources_count ?? 0),
                        'speaker_pending' => $promise->speaker?->status === 'pending',
                    ],
                ];
            }

            $pendingSpeakers = PromiseSpeaker::inReviewQueue()
                ->withCount('promises')
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            $speakerSubmitterIds = $pendingSpeakers->pluck('submitted_by')->filter()->unique()->values()->all();
            $speakerSubmitters = $speakerSubmitterIds !== []
                ? User::withTrashed()->whereIn('id', $speakerSubmitterIds)->pluck('name', 'id')
                : collect();

            foreach ($pendingSpeakers as $speaker) {
                $items[] = [
                    'uid' => 'promise_speaker:'.$speaker->id,
                    'section' => 'promises',
                    'item_type' => 'promise_speaker',
                    'record_id' => $speaker->id,
                    'title' => $speaker->name,
                    'subtitle' => $speaker->title ?: 'بلا منصب محدد',
                    'details' => null,
                    'payload' => [
                        'promises_count' => (int) ($speaker->promises_count ?? 0),
                    ],
                    'source_url' => null,
                    'submitter_name' => $speaker->submitted_by ? ($speakerSubmitters[$speaker->submitted_by] ?? 'مستخدم') : 'زائر',
                    'created_at' => $speaker->created_at?->toIso8601String(),
                    'section_admin_url' => '/admin/promises/review',
                    'item_admin_url' => '/admin/promises/review',
                    'action_meta' => [],
                ];
            }

            $pendingPromiseReports = PromiseReport::inReviewQueue()
                ->with(['promise:id,number,title', 'user:id,name'])
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($pendingPromiseReports as $report) {
                $promiseLabel = $report->promise
                    ? ($report->promise->number !== null ? "#{$report->promise->number} — {$report->promise->title}" : $report->promise->title)
                    : null;

                $items[] = [
                    'uid' => 'promise_report:'.$report->id,
                    'section' => 'promises',
                    'item_type' => $report->kind === 'error' ? 'promise_report_error' : 'promise_report_progress',
                    'record_id' => $report->id,
                    'title' => $promiseLabel ?? 'بلاغ على وعد',
                    'subtitle' => $report->kind === 'error' ? 'بلاغ خطأ' : 'تحديث تقدّم',
                    'details' => $report->body,
                    'payload' => [],
                    'source_url' => $report->source_url,
                    'submitter_name' => $report->user?->name ?? 'مستخدم محذوف',
                    'created_at' => $report->created_at?->toIso8601String(),
                    'section_admin_url' => '/admin/promises/review',
                    'item_admin_url' => $report->promise ? "/admin/promises/{$report->promise->id}/edit" : '/admin/promises/review',
                    'action_meta' => [
                        'report_kind' => $report->kind,
                    ],
                ];
            }
        }

        // 3. Mishwar / Places (pending place submissions + open place reports + pending edit suggestions)
        if (in_array('places', $allowedSections, true)) {
            $pendingPlacesCount = Place::where('status', 'pending')->count();
            $openPlaceReportsCount = PlaceReport::where('status', 'open')->whereHas('place')->count();
            $pendingPlaceEditsCount = PlaceEditSuggestion::pending()->whereHas('place')->count();

            $sectionSummaries['places'] = [
                'id' => 'places',
                'label' => self::SECTIONS['places']['label'],
                'admin_url' => self::SECTIONS['places']['admin_url'],
                'pending_count' => $pendingPlacesCount + $openPlaceReportsCount + $pendingPlaceEditsCount,
                'breakdown' => array_values(array_filter([
                    $pendingPlacesCount > 0 ? ['label' => 'أماكن جديدة', 'count' => $pendingPlacesCount] : null,
                    $pendingPlaceEditsCount > 0 ? ['label' => 'تعديلات', 'count' => $pendingPlaceEditsCount] : null,
                    $openPlaceReportsCount > 0 ? ['label' => 'بلاغات', 'count' => $openPlaceReportsCount] : null,
                ])),
            ];

            $pendingPlaces = Place::where('status', 'pending')
                ->with(['user:id,name'])
                ->withCount('photos')
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($pendingPlaces as $place) {
                $items[] = [
                    'uid' => 'place:'.$place->id,
                    'section' => 'places',
                    'item_type' => 'place_submission',
                    'record_id' => $place->id,
                    'title' => $place->name,
                    'subtitle' => null,
                    'details' => $place->description,
                    'payload' => array_filter([
                        'place_category' => $place->category,
                        'photos_count' => (int) ($place->photos_count ?? 0),
                    ], fn ($v) => $v !== null && $v !== ''),
                    'source_url' => null,
                    'submitter_name' => $place->user?->name ?? 'مستخدم محذوف',
                    'created_at' => $place->created_at?->toIso8601String(),
                    'section_admin_url' => '/admin/places',
                    'item_admin_url' => '/admin/places',
                    'action_meta' => [
                        'place_category' => $place->category,
                    ],
                ];
            }

            $openPlaceReports = PlaceReport::where('status', 'open')
                ->whereHas('place')
                ->with(['user:id,name', 'place:id,name,status'])
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($openPlaceReports as $report) {
                $items[] = [
                    'uid' => 'place_report:'.$report->id,
                    'section' => 'places',
                    'item_type' => 'place_report',
                    'record_id' => $report->id,
                    'title' => $report->place?->name ?? 'مكان في مشوار',
                    'subtitle' => null,
                    'details' => $report->details,
                    'payload' => [
                        'report_reason' => $report->reason,
                    ],
                    'source_url' => null,
                    'submitter_name' => $report->user?->name ?? 'مستخدم محذوف',
                    'created_at' => $report->created_at?->toIso8601String(),
                    'section_admin_url' => '/admin/places',
                    'item_admin_url' => '/admin/places?tab=reports',
                    'action_meta' => [
                        'report_reason' => $report->reason,
                        'place_status' => $report->place?->status ?? 'approved',
                    ],
                ];
            }

            $pendingPlaceEdits = PlaceEditSuggestion::pending()
                ->whereHas('place')
                ->with(['user:id,name', 'place:id,name,category,status'])
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($pendingPlaceEdits as $edit) {
                $items[] = [
                    'uid' => 'place_edit:'.$edit->id,
                    'section' => 'places',
                    'item_type' => 'place_edit_suggestion',
                    'record_id' => $edit->id,
                    'title' => $edit->place?->name ?? 'مكان في مشوار',
                    'subtitle' => $edit->name ? "الاسم المقترح: {$edit->name}" : null,
                    'details' => $edit->note ?? $edit->description,
                    'payload' => JsonMap::of(array_filter([
                        'place_category' => $edit->category,
                    ], fn ($v) => $v !== null && $v !== '')),
                    'source_url' => null,
                    'submitter_name' => $edit->user?->name ?? 'مستخدم محذوف',
                    'created_at' => $edit->created_at?->toIso8601String(),
                    'section_admin_url' => '/admin/places',
                    'item_admin_url' => '/admin/places?tab=edits',
                    'action_meta' => [
                        'place_id' => $edit->place_id,
                    ],
                ];
            }
        }

        // 4. Transit (pending route drafts: new routes + edits to existing routes)
        if (in_array('transit', $allowedSections, true)) {
            $baseDraftQuery = RouteDraft::where('status', 'pending');
            if ($allowedTransitCities !== null) {
                $baseDraftQuery->whereIn('city_id', $allowedTransitCities);
            }

            $pendingTransitNewCount = (clone $baseDraftQuery)->whereNull('route_id')->count();
            $pendingTransitEditCount = (clone $baseDraftQuery)->whereNotNull('route_id')->count();

            $sectionSummaries['transit'] = [
                'id' => 'transit',
                'label' => self::SECTIONS['transit']['label'],
                'admin_url' => self::SECTIONS['transit']['admin_url'],
                'pending_count' => $pendingTransitNewCount + $pendingTransitEditCount,
                'breakdown' => array_values(array_filter([
                    $pendingTransitNewCount > 0 ? ['label' => 'مسار جديد', 'count' => $pendingTransitNewCount] : null,
                    $pendingTransitEditCount > 0 ? ['label' => 'تعديل مسار', 'count' => $pendingTransitEditCount] : null,
                ])),
            ];

            $pendingDrafts = (clone $baseDraftQuery)
                ->select([
                    'id', 'user_id', 'city_id', 'route_id', 'name_ar', 'name_en',
                    'price', 'notes', 'status', 'created_at',
                ])
                ->with(['user:id,name', 'city:id,name_ar,name_en', 'linkedRoute:id,name_ar'])
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($pendingDrafts as $draft) {
                $isEdit = $draft->route_id !== null;
                $items[] = [
                    'uid' => 'transit_draft:'.$draft->id,
                    'section' => 'transit',
                    'item_type' => $isEdit ? 'transit_route_edit' : 'transit_new_route',
                    'record_id' => $draft->id,
                    'title' => $draft->name_ar ?: ($draft->name_en ?: "مسودة رقم #{$draft->id}"),
                    'subtitle' => $draft->city?->name_ar ?: $draft->city_id,
                    'details' => $draft->notes,
                    'payload' => array_filter([
                        'city' => $draft->city?->name_ar ?: $draft->city_id,
                        'price' => $draft->price !== null ? (string) $draft->price : null,
                        'linked_route' => $draft->linkedRoute?->name_ar,
                    ], fn ($v) => $v !== null && $v !== ''),
                    'source_url' => null,
                    'submitter_name' => $draft->user?->name ?? 'مساهم مجهول',
                    'created_at' => $draft->created_at?->toIso8601String(),
                    'section_admin_url' => self::SECTIONS['transit']['admin_url'],
                    'item_admin_url' => "/transit/studio?edit={$draft->id}",
                    'action_meta' => [
                        'city_id' => $draft->city_id,
                        'is_edit' => $isEdit,
                    ],
                ];
            }
        }

        // 5. Recipes (pending recipes, reapproval queue, pending reports, lists under review)
        if (in_array('recipes', $allowedSections, true) && Schema::hasTable('recipes')) {
            $pendingRecipesCount = Recipe::where('status', Recipe::STATUS_PENDING)->count();
            $reapprovalRecipesCount = Recipe::where('status', Recipe::STATUS_APPROVED)
                ->where('needs_reapproval', true)
                ->count();
            $pendingRecipeReportsCount = Schema::hasTable('recipe_reports')
                ? RecipeReport::where('status', RecipeReport::STATUS_PENDING)->count()
                : 0;
            $pendingRecipeListsCount = Schema::hasTable('recipe_lists')
                ? RecipeList::where('status', RecipeList::STATUS_REVIEW)->count()
                : 0;

            $sectionSummaries['recipes'] = [
                'id' => 'recipes',
                'label' => self::SECTIONS['recipes']['label'],
                'admin_url' => self::SECTIONS['recipes']['admin_url'],
                'pending_count' => $pendingRecipesCount + $reapprovalRecipesCount + $pendingRecipeReportsCount + $pendingRecipeListsCount,
                'breakdown' => array_values(array_filter([
                    $pendingRecipesCount > 0 ? ['label' => 'وصفات جديدة', 'count' => $pendingRecipesCount] : null,
                    $reapprovalRecipesCount > 0 ? ['label' => 'إعادة موافقة', 'count' => $reapprovalRecipesCount] : null,
                    $pendingRecipeReportsCount > 0 ? ['label' => 'بلاغات', 'count' => $pendingRecipeReportsCount] : null,
                    $pendingRecipeListsCount > 0 ? ['label' => 'قوائم', 'count' => $pendingRecipeListsCount] : null,
                ])),
            ];

            $pendingRecipes = Recipe::query()
                ->where(function ($q): void {
                    $q->where('status', Recipe::STATUS_PENDING)
                        ->orWhere(function ($re): void {
                            $re->where('status', Recipe::STATUS_APPROVED)->where('needs_reapproval', true);
                        });
                })
                ->with(['user:id,name', 'city:id,name'])
                ->latest('created_at')
                ->limit($perQueueLimit)
                ->get();

            foreach ($pendingRecipes as $recipe) {
                $isReapproval = $recipe->status === Recipe::STATUS_APPROVED && (bool) $recipe->needs_reapproval;
                $items[] = [
                    'uid' => 'recipe:'.$recipe->id,
                    'section' => 'recipes',
                    'item_type' => $isReapproval ? 'recipe_reapproval' : 'recipe_submission',
                    'record_id' => $recipe->id,
                    'title' => (string) $recipe->name,
                    'subtitle' => $recipe->city?->name,
                    'details' => $recipe->description,
                    'payload' => array_filter([
                        'city' => $recipe->city?->name,
                    ], fn ($v) => $v !== null && $v !== ''),
                    'source_url' => null,
                    'submitter_name' => $recipe->is_anonymous ? 'مجهول' : ($recipe->user?->name ?? 'مساهم'),
                    'created_at' => $recipe->created_at?->toIso8601String(),
                    'section_admin_url' => self::SECTIONS['recipes']['admin_url'],
                    'item_admin_url' => '/admin/recipes?tab=recipes',
                    'action_meta' => [
                        'needs_reapproval' => $isReapproval,
                    ],
                ];
            }

            if (Schema::hasTable('recipe_reports')) {
                $pendingRecipeReports = RecipeReport::query()
                    ->where('status', RecipeReport::STATUS_PENDING)
                    ->with(['user:id,name', 'recipe:id,name', 'recipeList:id,name'])
                    ->latest('created_at')
                    ->limit($perQueueLimit)
                    ->get();

                foreach ($pendingRecipeReports as $report) {
                    $targetTitle = $report->reportable_type === RecipeReport::TARGET_LIST
                        ? ($report->recipeList?->name ?? 'قائمة وصفات')
                        : ($report->recipe?->name ?? 'وصفة');

                    $items[] = [
                        'uid' => 'recipe_report:'.$report->id,
                        'section' => 'recipes',
                        'item_type' => 'recipe_report',
                        'record_id' => $report->id,
                        'title' => (string) $targetTitle,
                        'subtitle' => $report->type === RecipeReport::TYPE_FEEDBACK ? 'ملاحظة' : 'بلاغ محتوى',
                        'details' => $report->message,
                        'payload' => [],
                        'source_url' => null,
                        'submitter_name' => $report->user?->name ?? 'مستخدم',
                        'created_at' => $report->created_at?->toIso8601String(),
                        'section_admin_url' => self::SECTIONS['recipes']['admin_url'],
                        'item_admin_url' => '/admin/recipes?tab=reports',
                        'action_meta' => [
                            'report_type' => $report->type,
                        ],
                    ];
                }
            }

            if (Schema::hasTable('recipe_lists')) {
                $pendingRecipeLists = RecipeList::query()
                    ->where('status', RecipeList::STATUS_REVIEW)
                    ->with(['user:id,name'])
                    ->latest('created_at')
                    ->limit($perQueueLimit)
                    ->get();

                foreach ($pendingRecipeLists as $list) {
                    $items[] = [
                        'uid' => 'recipe_list:'.$list->id,
                        'section' => 'recipes',
                        'item_type' => 'recipe_list',
                        'record_id' => $list->id,
                        'title' => (string) $list->name,
                        'subtitle' => 'قائمة وصفات عامة',
                        'details' => $list->description,
                        'payload' => [],
                        'source_url' => null,
                        'submitter_name' => $list->user?->name ?? 'مستخدم',
                        'created_at' => $list->created_at?->toIso8601String(),
                        'section_admin_url' => self::SECTIONS['recipes']['admin_url'],
                        'item_admin_url' => '/admin/recipes?tab=lists',
                        'action_meta' => [],
                    ];
                }
            }
        }

        // Unified chronological sort: newest first
        usort($items, static function (array $a, array $b): int {
            return strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? ''));
        });

        $orderedSections = array_values($sectionSummaries);
        $totalPending = array_sum(array_column($orderedSections, 'pending_count'));

        // `payload` and `action_meta` are keyed maps that can be empty: sent as
        // `{}` then, never `[]`, so a client reads one type.
        $items = array_map(static fn (array $item): array => [
            ...$item,
            'payload' => JsonMap::of((array) $item['payload']),
            'action_meta' => JsonMap::of($item['action_meta']),
        ], $items);

        return [
            'total_pending' => $totalPending,
            'sections' => $orderedSections,
            'items' => $items,
            'generated_at' => now()->toIso8601String(),
        ];
    }
}
