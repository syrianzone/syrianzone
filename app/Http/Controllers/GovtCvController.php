<?php

namespace App\Http\Controllers;

use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Models\GovtOfficial;
use App\Services\GovtCvs\GovtCvPresenter;
use App\Services\GovtCvs\GovtOfficialDirectory;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Response;

/**
 * Public side of the Government CVs & Tenure Tracker (`السير الذاتية للمسؤولين`):
 * the directory index, chronological movements feed, official profile detail page,
 * and visitor JSON API endpoints.
 */
class GovtCvController extends Controller
{
    // The lists are the same for every caller (published officials only), so
    // they are publicly cacheable; short, because a publish should show soon.
    private const API_MAX_AGE = 60;

    private const FILTER_MAX = 120;

    public function __construct(
        private readonly GovtOfficialDirectory $directory,
        private readonly GovtCvPresenter $presenter,
    ) {}

    public function index(): Response
    {
        return inertia('GovtCvs/Index', $this->directory->index(includeOptions: false, compact: true));
    }

    public function movements(): Response
    {
        return inertia('GovtCvs/Movements', $this->directory->movements(includeOptions: false, compact: true));
    }

    public function show(Request $request, string $slug): Response
    {
        $official = $this->findPublished($slug);
        SeoMeta::remember($request, 'govtcv', $official);

        $detail = $this->presenter->publicDetail($official);

        return inertia('GovtCvs/Show', [
            'official' => $detail,
            'related_promises' => $detail['related_promises'] ?? [],
            'tierlist_link' => $detail['tierlist_link'] ?? null,
            'official_entity_link' => $detail['official_entity_link'] ?? null,
            'house_link' => $detail['house_link'] ?? null,
            'ministry_links' => $detail['ministry_links'] ?? [],
        ]);
    }

    // ── Public JSON API ────────────────────────────────────────────────

    public function apiIndex(Request $request): JsonResponse
    {
        $payload = $this->directory->index($this->extractFilters($request));

        $response = $this->listEnvelope($payload['officials'], $payload);
        CachedJson::share($request, $response, self::API_MAX_AGE);

        return $response;
    }

    public function apiShow(Request $request, string $slug): JsonResponse
    {
        $official = $this->findPublished($slug);
        $detail = $this->presenter->publicDetail($official);

        return Envelope::make($detail);
    }

    public function apiMovements(Request $request): JsonResponse
    {
        $payload = $this->directory->movements($this->extractFilters($request));

        $response = $this->listEnvelope($payload['movements'], $payload);
        CachedJson::share($request, $response, self::API_MAX_AGE);

        return $response;
    }

    public function apiOptions(Request $request): JsonResponse
    {
        $options = $this->directory->options();

        $response = Envelope::make($options);
        CachedJson::share($request, $response, self::API_MAX_AGE);

        return $response;
    }

    /**
     * A directory listing: the rows are `data`, the institutions they point at
     * are `included.institutions`, and stats, filters and options are `meta`.
     *
     * The keys are written out (not filtered) so the generated contract can
     * read the shape of each one.
     *
     * @param  array<int, array<string, mixed>>  $rows
     * @param  array<string, mixed>  $payload
     */
    private function listEnvelope(array $rows, array $payload): JsonResponse
    {
        $meta = ['stats' => $payload['stats'], 'filters' => $payload['filters']];

        if (isset($payload['options'])) {
            $meta['options'] = $payload['options'];
        }

        return Envelope::make(
            $rows,
            included: ['institutions' => $payload['institutions']],
            meta: $meta,
        );
    }

    private function findPublished(string $slug): GovtOfficial
    {
        return $this->directory->publishedBySlug($slug) ?? abort(404);
    }

    /**
     * The filters as plain, bounded text. A value that is not a string
     * (`?q[]=x`) is read as no filter, where the directory's string cast
     * would crash the request.
     *
     * @return array<string, string>
     */
    private function extractFilters(Request $request): array
    {
        $filters = [];
        foreach (['q', 'status', 'tier', 'institution_id', 'phase', 'cv_completeness', 'end_reason', 'event_kind'] as $key) {
            $value = $request->query($key);
            if (is_string($value)) {
                $filters[$key] = mb_substr($value, 0, self::FILTER_MAX);
            }
        }

        return $filters;
    }
}
