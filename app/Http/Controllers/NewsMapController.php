<?php

namespace App\Http\Controllers;

use App\Services\NewsMap\NewsStories;
use Carbon\CarbonImmutable;
use Inertia\Inertia;
use Inertia\Response;

/** /news-map: what official channels announced that changes a place, on the map. */
class NewsMapController extends Controller
{
    /** The page opens with the last days; the browser asks for the rest. */
    private const FIRST_DAYS = 7;

    public function index(NewsStories $stories): Response
    {
        $readAt = $stories->readAt() ?? CarbonImmutable::now('Asia/Damascus')->toIso8601String();
        $from = CarbonImmutable::parse($readAt)->subDays(self::FIRST_DAYS)->toDateString();

        return Inertia::render('NewsMap/Index', [
            'stories' => $stories->between($from),
            'readAt' => $readAt,
            'from' => $from,
        ]);
    }
}
