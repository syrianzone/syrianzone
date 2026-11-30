<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Models\Promise;
use App\Services\Promises\PromiseDirectory;
use App\Services\Promises\PromisePresenter;
use App\Support\Facts;
use App\Support\Governorates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the promises tracker (`عداد الوعود`).
 */
class PromisesPublicApiController extends Controller
{
    private const MAX_AGE = 60;

    public function __construct(
        private readonly PromisePresenter $presenter,
        private readonly PromiseDirectory $promises,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $index = $this->presenter->index();
        $promises = $index['promises'];

        $query = mb_substr(self::text($request, 'q'), 0, 120);
        $state = self::text($request, 'state') ?: self::text($request, 'status');
        $sector = self::text($request, 'sector');
        $governorate = self::text($request, 'governorate');
        $speakerId = self::text($request, 'speaker_id');
        $institutionId = self::text($request, 'institution_id');

        $filtered = $this->presenter->filter($promises, $query, $state, $sector, $governorate, $speakerId, $institutionId);

        return CachedJson::make($request, [
            'data' => [
                'promises' => $filtered,
                'stats' => $index['stats'],
                'filters' => $index['filters'],
                'due_soon_days' => $index['dueSoonDays'],
            ],
            'meta' => [
                'count' => count($filtered),
                'total' => count($promises),
                'filters' => [
                    'q' => $query !== '' ? $query : null,
                    'state' => $state !== '' ? $state : null,
                    'sector' => $sector !== '' ? $sector : null,
                    'governorate' => $governorate !== '' ? $governorate : null,
                    'speaker_id' => $speakerId !== '' ? $speakerId : null,
                    'institution_id' => $institutionId !== '' ? $institutionId : null,
                ],
            ],
        ], self::MAX_AGE);
    }

    /**
     * A filter as text. Anything that is not a plain string (`?q[]=x`) is
     * read as no filter, where a string cast would crash the request.
     */
    private static function text(Request $request, string $key): string
    {
        $value = $request->query($key);

        return is_string($value) ? trim($value) : '';
    }

    public function options(Request $request): JsonResponse
    {
        $payload = [
            'data' => [
                'sectors' => $this->promises->sectorOptions(),
                'governorates' => Governorates::options(),
                'statuses' => Facts::promiseStatuses(),
                'states' => Facts::promiseStates(),
                'venues' => Facts::promiseVocabulary('venues'),
                'source_types' => Facts::promiseVocabulary('source_types'),
                'earliest_statement_date' => Promise::EARLIEST_STATEMENT_DATE,
                'due_soon_days' => Promise::DUE_SOON_DAYS,
            ],
            'meta' => [
                'today' => Promise::today()->format('Y-m-d'),
            ],
        ];

        $etag = '"'.sha1((string) json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)).'"';
        $headers = [
            'Cache-Control' => 'public, max-age=300',
            'ETag' => $etag,
        ];

        if ($request->header('If-None-Match') === $etag) {
            return response()->json(null, 304, $headers);
        }

        return response()->json($payload, 200, $headers);
    }

    public function show(Request $request, int $number): JsonResponse
    {
        $promise = $this->promises->findPublishedForDetailOrFail($number);

        return CachedJson::make($request, [
            'data' => $this->presenter->detail($promise),
            'meta' => [
                'number' => $promise->number,
            ],
        ], self::MAX_AGE);
    }
}
