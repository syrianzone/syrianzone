<?php

namespace App\Http\Controllers;

use App\Services\Compass\CompassRoster;
use App\Services\Compass\CompassRuns;
use App\Support\Compass\CompassStats;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;

class CompassController extends Controller
{
    public function __construct(
        private readonly CompassRoster $roster,
        private readonly CompassRuns $runs,
    ) {}

    public function index()
    {
        return Inertia::render('Compass/Index', [
            'figures' => $this->roster->enabledFigures(),
            'personas' => $this->roster->enabledPersonas(),
        ]);
    }

    /**
     * Public aggregate statistics: counts, per-length averages and the average
     * answer to any single question. Deliberately excludes anything that could
     * single out a run (consistency, recent submissions, timestamps).
     */
    public function stats()
    {
        return Inertia::render('Compass/Stats', [
            'stats' => $this->publicStats(),
            'personas' => $this->roster->personaNames(includeDisabled: true),
        ]);
    }

    /** Public shared-result page: reconstructs the card from stored answers. */
    public function shared($shareId)
    {
        $row = $this->runs->findShared($shareId);
        if (! $row) {
            abort(404);
        }

        return Inertia::render('Compass/Shared', [
            'version' => $row->version,
            'answers' => $row->answers,
            'shareId' => $shareId,
            'figures' => $this->roster->enabledFigures(),
            'personas' => $this->roster->enabledPersonas(),
        ]);
    }

    /**
     * Aggregate the anonymous, consented runs. Cached because it walks every
     * row's answers; the store/destroy endpoints forget the key on change.
     *
     * A "scope" is `all` or one of the three quiz lengths, so the same numbers
     * can be read overall or per length. Only aggregate counts are exposed — no
     * row can be traced back to a person.
     *
     * @return array<string, mixed>
     */
    private function publicStats(): array
    {
        return Cache::remember(
            CompassStats::PUBLIC_CACHE_KEY,
            now()->addMinutes(10),
            fn () => CompassStats::aggregateAnonymous()
        );
    }
}
