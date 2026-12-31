<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\NewsMap\NewsMapRules;
use App\Services\NewsMap\NewsStories;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public, read-only API of the news map. */
class NewsStoriesApiController extends Controller
{
    /**
     * What official channels announced that changes a place, newest first, from
     * the first day to the last (days in Damascus, both included). Each story
     * links to its newest post; `steps` are the posts that told it, in order.
     * `meta.read_at` is when the channels were last read.
     */
    public function index(Request $request, NewsStories $stories): JsonResponse
    {
        $range = $request->validate(NewsMapRules::publicIndex());
        $items = $stories->between($range['from'] ?? null, $range['to'] ?? null);

        $response = Envelope::make($items, meta: ['total' => count($items), 'read_at' => $stories->readAt()]);
        $response->setEncodingOptions($response->getEncodingOptions() | JSON_UNESCAPED_UNICODE);   // half the size: the news is Arabic
        CachedJson::share($request, $response);

        return $response;
    }
}
