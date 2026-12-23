<?php

namespace App\Http\Controllers;

use App\Services\Stats\PlatformStatsService;
use Inertia\Inertia;
use Inertia\Response;

class StatsController extends Controller
{
    public function __construct(
        private readonly PlatformStatsService $stats,
    ) {}

    public function index(): Response
    {
        return Inertia::render('Stats', [
            'stats' => $this->stats->snapshot(),
        ]);
    }
}
