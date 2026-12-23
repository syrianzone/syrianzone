<?php

use App\Services\Stats\PlatformStatsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

test('GET /stats renders the revamped Stats page with public-safe aggregated stats and omits user counts', function () {
    app(PlatformStatsService::class)->forgetCache();

    $this->get('/stats')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Stats')
            ->has('stats', fn (Assert $stats) => $stats
                ->has('generated_at')
                ->has('overview', fn (Assert $overview) => $overview
                    ->has('total_civic_records')
                    ->has('total_interactions')
                    ->has('total_votes')
                    ->has('total_promises')
                    ->missing('total_users')
                )
                ->has('civic', fn (Assert $civic) => $civic
                    ->has('promises', fn (Assert $p) => $p
                        ->has('total')
                        ->has('speakers')
                        ->has('updates')
                        ->has('fulfillment_rate')
                        ->has('votes', fn (Assert $v) => $v
                            ->has('total')
                            ->has('believes')
                            ->has('doubts')
                            ->has('belief_rate')
                        )
                        ->has('by_state')
                        ->has('top_sectors')
                        ->has('top_speakers')
                        ->has('most_trusted_speakers')
                        ->has('most_voted_promises')
                    )
                    ->has('polls', fn (Assert $p) => $p
                        ->has('total_polls')
                        ->has('active_polls')
                        ->has('total_votes')
                        ->has('core_candidates')
                        ->has('top_officials')
                        ->has('bottom_officials')
                        ->has('most_voted_official')
                        ->has('daily_trend')
                    )
                    ->has('compass', fn (Assert $c) => $c
                        ->has('total')
                        ->has('by_version')
                        ->has('top_personas')
                    )
                    ->has('gov_web', fn (Assert $g) => $g
                        ->has('total')
                        ->has('up')
                        ->has('degraded')
                        ->has('down')
                        ->has('unchecked')
                        ->has('average_score')
                    )
                    ->has('representation', fn (Assert $r) => $r
                        ->has('officials', fn (Assert $o) => $o
                            ->has('total')
                            ->has('by_tier')
                            ->missing('male')
                            ->missing('female')
                        )
                        ->has('house', fn (Assert $h) => $h
                            ->has('total')
                            ->has('top_governorates')
                            ->missing('male')
                            ->missing('female')
                            ->missing('female_share')
                        )
                    )
                )
                ->has('games', fn (Assert $games) => $games
                    ->has('quizzes.total_runs')
                    ->has('quizzes.aman.hardest_trap')
                    ->has('quizzes.fakenews.trickiest_claim')
                    ->has('quizzes.officials.most_recognized')
                    ->has('quizzes.officials.hardest_official')
                    ->has('multiplayer.total_games')
                    ->has('multiplayer.active_now')
                    ->has('multiplayer.chess')
                    ->has('multiplayer.arbaa')
                    ->has('multiplayer.cards')
                    ->has('multiplayer.guesswho')
                )
                ->has('community', fn (Assert $community) => $community
                    ->has('transit.top_cities')
                    ->has('mishwar.top_places')
                    ->has('recipes')
                    ->has('directories')
                    ->has('directories_total')
                    ->missing('users')
                )
                ->has('analytics')
            )
        );
});
