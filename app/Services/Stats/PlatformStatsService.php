<?php

namespace App\Services\Stats;

use App\Models\AbroadResource;
use App\Models\ArbaaGame;
use App\Models\CardTable;
use App\Models\ChessGame;
use App\Models\City;
use App\Models\CompassPersona;
use App\Models\Crossing;
use App\Models\DailyScore;
use App\Models\GharsPlant;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GovWebSite;
use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use App\Models\Hotel;
use App\Models\HouseMember2026;
use App\Models\JobListing;
use App\Models\MealPlan;
use App\Models\OfficialEntity;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\PlaceSave;
use App\Models\Poll;
use App\Models\Promise;
use App\Models\PromiseSector;
use App\Models\PromiseSpeaker;
use App\Models\PromiseUpdate;
use App\Models\Recipe;
use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\Stop;
use App\Models\SyrianSite;
use App\Models\WildlifeSpecies;
use App\Services\Aman\AmanStats;
use App\Services\Compass\CompassPublicStats;
use App\Services\FakeNews\FakeNewsStats;
use App\Services\Games\OfficialsQuizStats;
use App\Services\TierlistLeaderboard;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Aggregates public-safe, zero-PII statistics across every module of Syrian Zone
 * for the `/stats` hub. Deliberately omits private/account-level counts (such as
 * registered user totals, personal boards, or push subscriptions). Cached for
 * 5 minutes so public traffic never fans out aggregate queries per request.
 */
final class PlatformStatsService
{
    public const CACHE_KEY = 'platform_stats:v4';

    private const CACHE_TTL_SECONDS = 300;

    public function __construct(
        private readonly CompassPublicStats $compassStats,
        private readonly AmanStats $amanStats,
        private readonly FakeNewsStats $fakeNewsStats,
        private readonly OfficialsQuizStats $officialsQuizStats,
        private readonly TierlistLeaderboard $tierlistLeaderboard,
        private readonly Ga4AnalyticsService $ga4Analytics,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function snapshot(): array
    {
        return Cache::remember(
            self::CACHE_KEY,
            self::CACHE_TTL_SECONDS,
            fn (): array => $this->compute(),
        );
    }

    public function forgetCache(): void
    {
        Cache::forget(self::CACHE_KEY);
    }

    /**
     * @return array<string, mixed>
     */
    public function compute(): array
    {
        $promises = $this->promisesStats();
        $polls = $this->pollsStats();
        $compass = $this->compassSummary();
        $govWeb = $this->govWebStats();
        $representation = $this->representationStats();
        $games = $this->gamesStats();
        $community = $this->communityStats();

        $totalCivicRecords = $promises['total']
            + $community['transit']['routes']
            + $community['mishwar']['places']
            + $community['recipes']['approved']
            + $community['directories_total'];

        $totalInteractions = $polls['total_votes']
            + $compass['total']
            + $promises['votes']['total']
            + $games['quizzes']['total_runs']
            + $games['multiplayer']['total_games']
            + $community['mishwar']['saves'];

        return [
            'generated_at' => now()->toIso8601String(),
            'overview' => [
                'total_civic_records' => $totalCivicRecords,
                'total_interactions' => $totalInteractions,
                'total_votes' => $polls['total_votes'],
                'total_promises' => $promises['total'],
            ],
            'civic' => [
                'promises' => $promises,
                'polls' => $polls,
                'compass' => $compass,
                'gov_web' => $govWeb,
                'representation' => $representation,
            ],
            'games' => $games,
            'community' => $community,
            'analytics' => $this->ga4Analytics->snapshot(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function promisesStats(): array
    {
        if (! Schema::hasTable('promises')) {
            return [
                'total' => 0,
                'speakers' => 0,
                'updates' => 0,
                'fulfillment_rate' => null,
                'votes' => [
                    'total' => 0,
                    'believes' => 0,
                    'doubts' => 0,
                    'belief_rate' => null,
                ],
                'by_state' => [],
                'top_sectors' => [],
                'top_speakers' => [],
                'most_trusted_speakers' => [],
                'most_voted_promises' => [],
            ];
        }

        $published = Promise::published()
            ->get(['id', 'number', 'title', 'status', 'deadline_date', 'sector_id', 'speaker_id']);

        $today = Promise::today();
        $stateOrder = [
            'fulfilled',
            'partially_fulfilled',
            'in_progress',
            'pending',
            'overdue',
            'broken',
            'postponed',
            'retracted',
        ];
        $stateCounts = array_fill_keys($stateOrder, 0);

        foreach ($published as $promise) {
            $state = $promise->displayState($today);
            $stateCounts[$state] = ($stateCounts[$state] ?? 0) + 1;
        }

        $resolvedTotal = $stateCounts['fulfilled']
            + $stateCounts['partially_fulfilled']
            + $stateCounts['broken'];
        $fulfillmentRate = $resolvedTotal > 0
            ? round((($stateCounts['fulfilled'] + $stateCounts['partially_fulfilled']) / $resolvedTotal) * 100, 1)
            : null;

        $sectorLabels = Schema::hasTable('promise_sectors')
            ? PromiseSector::query()->pluck('label', 'id')->all()
            : [];

        $sectorGroups = $published
            ->filter(fn (Promise $p): bool => is_string($p->sector_id) && $p->sector_id !== '')
            ->groupBy('sector_id')
            ->map(fn ($items, string $sectorId): array => [
                'id' => $sectorId,
                'label' => (string) ($sectorLabels[$sectorId] ?? $sectorId),
                'count' => $items->count(),
            ])
            ->sortByDesc('count')
            ->take(6)
            ->values()
            ->all();

        $speakersById = Schema::hasTable('promise_speakers')
            ? PromiseSpeaker::query()->get(['id', 'name', 'title'])->keyBy('id')
            : collect();

        // Top speakers by promise count, with fulfilled & overdue breakdown
        $topSpeakers = $published
            ->filter(fn (Promise $p): bool => is_string($p->speaker_id) && $p->speaker_id !== '')
            ->groupBy('speaker_id')
            ->map(function ($items, string $speakerId) use ($speakersById, $today): array {
                $speaker = $speakersById->get($speakerId);
                $fulfilled = 0;
                $overdue = 0;
                foreach ($items as $p) {
                    $st = $p->displayState($today);
                    if ($st === 'fulfilled' || $st === 'partially_fulfilled') {
                        $fulfilled++;
                    } elseif ($st === 'overdue' || $st === 'broken') {
                        $overdue++;
                    }
                }

                return [
                    'id' => $speakerId,
                    'name' => (string) ($speaker?->name ?? 'متحدث'),
                    'title' => $speaker?->title ? (string) $speaker->title : null,
                    'total' => $items->count(),
                    'fulfilled' => $fulfilled,
                    'overdue' => $overdue,
                ];
            })
            ->sortByDesc('total')
            ->take(5)
            ->values()
            ->all();

        // Public promise votes ("هل سيتحقق؟"): overall belief + most trusted speakers + most voted promises
        $votesTotal = 0;
        $votesBelieves = 0;
        $votesDoubts = 0;
        $mostTrustedSpeakers = [];
        $mostVotedPromises = [];

        if (Schema::hasTable('promise_votes') && $published->isNotEmpty()) {
            $publishedIds = $published->pluck('id')->all();
            $publishedById = $published->keyBy('id');

            $voteRows = DB::table('promise_votes')
                ->whereIn('promise_id', $publishedIds)
                ->selectRaw('promise_id, SUM(CASE WHEN believes = 1 THEN 1 ELSE 0 END) as yes_count, COUNT(*) as total_count')
                ->groupBy('promise_id')
                ->get();

            $speakerVoteAgg = [];
            $promiseVoteList = [];

            foreach ($voteRows as $row) {
                $total = (int) $row->total_count;
                $yes = (int) $row->yes_count;
                $no = max(0, $total - $yes);

                $votesTotal += $total;
                $votesBelieves += $yes;
                $votesDoubts += $no;

                /** @var Promise|null $promise */
                $promise = $publishedById->get($row->promise_id);
                if ($promise === null) {
                    continue;
                }

                $speaker = $promise->speaker_id ? $speakersById->get($promise->speaker_id) : null;

                $promiseVoteList[] = [
                    'number' => $promise->number,
                    'title' => (string) $promise->title,
                    'speaker_name' => $speaker ? (string) $speaker->name : null,
                    'votes' => $total,
                    'belief_rate' => $total > 0 ? round(($yes / $total) * 100, 1) : 0.0,
                ];

                if (is_string($promise->speaker_id) && $promise->speaker_id !== '') {
                    if (! isset($speakerVoteAgg[$promise->speaker_id])) {
                        $speakerVoteAgg[$promise->speaker_id] = ['yes' => 0, 'total' => 0];
                    }
                    $speakerVoteAgg[$promise->speaker_id]['yes'] += $yes;
                    $speakerVoteAgg[$promise->speaker_id]['total'] += $total;
                }
            }

            usort($promiseVoteList, static fn (array $a, array $b): int => $b['votes'] <=> $a['votes']);
            $mostVotedPromises = array_slice($promiseVoteList, 0, 4);

            $speakerTrustList = [];
            foreach ($speakerVoteAgg as $speakerId => $agg) {
                if ($agg['total'] <= 0) {
                    continue;
                }
                $speaker = $speakersById->get($speakerId);
                $speakerTrustList[] = [
                    'id' => $speakerId,
                    'name' => (string) ($speaker?->name ?? 'متحدث'),
                    'title' => $speaker?->title ? (string) $speaker->title : null,
                    'votes' => $agg['total'],
                    'believes' => $agg['yes'],
                    'belief_rate' => round(($agg['yes'] / $agg['total']) * 100, 1),
                ];
            }

            usort($speakerTrustList, static function (array $a, array $b): int {
                $rateCmp = $b['belief_rate'] <=> $a['belief_rate'];
                if ($rateCmp !== 0) {
                    return $rateCmp;
                }

                return $b['votes'] <=> $a['votes'];
            });
            $mostTrustedSpeakers = array_slice($speakerTrustList, 0, 5);
        }

        return [
            'total' => $published->count(),
            'speakers' => Schema::hasTable('promise_speakers')
                ? PromiseSpeaker::where('status', 'approved')->count()
                : 0,
            'updates' => Schema::hasTable('promise_updates')
                ? PromiseUpdate::whereHas('promise', fn ($q) => $q->published())->count()
                : 0,
            'fulfillment_rate' => $fulfillmentRate,
            'votes' => [
                'total' => $votesTotal,
                'believes' => $votesBelieves,
                'doubts' => $votesDoubts,
                'belief_rate' => $votesTotal > 0 ? round(($votesBelieves / $votesTotal) * 100, 1) : null,
            ],
            'by_state' => $stateCounts,
            'top_sectors' => $sectorGroups,
            'top_speakers' => $topSpeakers,
            'most_trusted_speakers' => $mostTrustedSpeakers,
            'most_voted_promises' => $mostVotedPromises,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function pollsStats(): array
    {
        if (! Schema::hasTable('polls')) {
            return [
                'total_polls' => 0,
                'active_polls' => 0,
                'total_votes' => 0,
                'core_candidates' => 0,
                'top_officials' => [],
                'bottom_officials' => [],
                'most_voted_official' => null,
                'daily_trend' => [],
            ];
        }

        $totalPolls = Poll::count();
        $activePolls = Poll::where('is_active', true)->count();
        $totalVotes = Schema::hasTable('daily_scores')
            ? (int) DailyScore::sum('votes')
            : 0;

        $dailyTrend = [];
        if (Schema::hasTable('daily_scores')) {
            $rows = DB::table('daily_scores')
                ->selectRaw('day, SUM(votes) as votes')
                ->groupBy('day')
                ->orderByDesc('day')
                ->limit(30)
                ->get()
                ->reverse()
                ->values();

            $dailyTrend = $rows->map(fn ($row): array => [
                'day' => (string) $row->day,
                'votes' => (int) $row->votes,
            ])->all();
        }

        $topOfficials = [];
        $bottomOfficials = [];
        $mostVotedOfficial = null;
        $coreCandidates = 0;

        $corePoll = Poll::where('slug', Poll::coreSlug())
            ->where('is_active', true)
            ->first();
        if ($corePoll !== null) {
            try {
                $payload = $this->tierlistLeaderboard->publicPayload($corePoll, 'active');
                $rankingsMap = $payload['rankings'] instanceof \JsonSerializable
                    ? (array) $payload['rankings']->jsonSerialize()
                    : (array) $payload['rankings'];

                $allRanked = [];
                foreach ($rankingsMap as $items) {
                    if (! is_array($items)) {
                        continue;
                    }
                    foreach ($items as $item) {
                        $allRanked[] = $item;
                    }
                }

                $coreCandidates = count($allRanked);
                $voted = array_values(array_filter(
                    $allRanked,
                    static fn (array $i): bool => (int) ($i['votes'] ?? 0) > 0,
                ));

                $formatOfficial = static fn (array $item): array => [
                    'name' => (string) ($item['name'] ?? ''),
                    'title' => isset($item['title']) ? (string) $item['title'] : null,
                    'avg' => round((float) ($item['avg'] ?? 0), 2),
                    'votes' => (int) ($item['votes'] ?? 0),
                ];

                if ($voted !== []) {
                    $byAvg = $voted;
                    usort($byAvg, static function (array $a, array $b): int {
                        $avgCmp = ($b['avg'] ?? 0) <=> ($a['avg'] ?? 0);
                        if ($avgCmp !== 0) {
                            return $avgCmp;
                        }

                        return ($b['votes'] ?? 0) <=> ($a['votes'] ?? 0);
                    });

                    $topOfficials = array_map($formatOfficial, array_slice($byAvg, 0, 5));

                    if (count($byAvg) >= 6) {
                        $bottomOfficials = array_map($formatOfficial, array_reverse(array_slice($byAvg, -3)));
                    }

                    $byVotes = $voted;
                    usort($byVotes, static fn (array $a, array $b): int => ($b['votes'] ?? 0) <=> ($a['votes'] ?? 0));
                    $mostVotedOfficial = $formatOfficial($byVotes[0]);
                }
            } catch (\Throwable) {
                // Keep graceful empty values if leaderboard data is not yet seeded.
            }
        }

        return [
            'total_polls' => $totalPolls,
            'active_polls' => $activePolls,
            'total_votes' => $totalVotes,
            'core_candidates' => $coreCandidates,
            'top_officials' => $topOfficials,
            'bottom_officials' => $bottomOfficials,
            'most_voted_official' => $mostVotedOfficial,
            'daily_trend' => $dailyTrend,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function compassSummary(): array
    {
        if (! Schema::hasTable('compass_results')) {
            return [
                'total' => 0,
                'by_version' => ['short' => 0, 'standard' => 0, 'full' => 0],
                'top_personas' => [],
            ];
        }

        $stats = $this->compassStats->current();
        $personaNames = Schema::hasTable('compass_personas')
            ? CompassPersona::query()->pluck('name', 'slug')->all()
            : [];

        $spectrum = $stats['bySpectrum']['all'] ?? [];
        $spectrumTotal = array_sum(array_map(static fn (array $item): int => (int) $item['count'], $spectrum));

        $topPersonas = array_map(
            static fn (array $item): array => [
                'id' => (string) $item['id'],
                'name' => (string) ($personaNames[$item['id']] ?? $item['id']),
                'count' => (int) $item['count'],
                'share' => $spectrumTotal > 0 ? round(((int) $item['count'] / $spectrumTotal) * 100, 1) : 0.0,
            ],
            array_slice($spectrum, 0, 5),
        );

        return [
            'total' => (int) ($stats['total'] ?? 0),
            'by_version' => [
                'short' => (int) ($stats['byVersion']['short'] ?? 0),
                'standard' => (int) ($stats['byVersion']['standard'] ?? 0),
                'full' => (int) ($stats['byVersion']['full'] ?? 0),
            ],
            'top_personas' => $topPersonas,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function govWebStats(): array
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return [
                'total' => 0,
                'up' => 0,
                'degraded' => 0,
                'down' => 0,
                'unchecked' => 0,
                'average_score' => null,
            ];
        }

        $sites = GovWebSite::where('is_active', true)
            ->get(['latest_health_status', 'latest_score']);

        $up = 0;
        $degraded = 0;
        $down = 0;
        $unchecked = 0;
        $scores = [];

        foreach ($sites as $site) {
            $status = (string) ($site->latest_health_status ?? 'unchecked');
            match ($status) {
                'up' => $up++,
                'degraded', 'soft_404' => $degraded++,
                'down', 'geo_blocked' => $down++,
                default => $unchecked++,
            };

            if ($site->latest_score !== null) {
                $scores[] = (int) $site->latest_score;
            }
        }

        return [
            'total' => $sites->count(),
            'up' => $up,
            'degraded' => $degraded,
            'down' => $down,
            'unchecked' => $unchecked,
            'average_score' => $scores !== [] ? round(array_sum($scores) / count($scores), 1) : null,
        ];
    }

    /**
     * Public institutional metrics from Government CVs and the 2026 People's Assembly.
     *
     * @return array<string, mixed>
     */
    private function representationStats(): array
    {
        $officials = [
            'total' => 0,
            'by_tier' => [],
        ];

        if (Schema::hasTable('govt_officials')) {
            $officials['total'] = GovtOfficial::published()->count();

            $tiers = GovtOfficial::published()
                ->selectRaw('highest_tier, COUNT(*) as c')
                ->whereNotNull('highest_tier')
                ->groupBy('highest_tier')
                ->orderByDesc('c')
                ->limit(6)
                ->get();

            $officials['by_tier'] = $tiers->map(fn ($row): array => [
                'key' => (string) $row->highest_tier,
                'count' => (int) $row->c,
            ])->values()->all();
        }

        $house = [
            'total' => 0,
            'top_governorates' => [],
        ];

        if (Schema::hasTable('house_members_2026')) {
            $house['total'] = HouseMember2026::where('status', 'active')->count();
            $house['top_governorates'] = HouseMember2026::where('status', 'active')
                ->selectRaw('governorate_ar, COUNT(*) as c')
                ->whereNotNull('governorate_ar')
                ->where('governorate_ar', '!=', '')
                ->groupBy('governorate_ar')
                ->orderByDesc('c')
                ->limit(6)
                ->get()
                ->map(fn ($row): array => [
                    'name' => (string) $row->governorate_ar,
                    'count' => (int) $row->c,
                ])
                ->values()
                ->all();
        }

        return [
            'officials' => $officials,
            'house' => $house,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function gamesStats(): array
    {
        // 1. Aman digital safety + hardest trap
        $aman = [
            'total_runs' => 0,
            'average_score' => null,
            'total_answers' => 0,
            'safe_rate' => null,
            'hardest_trap' => null,
        ];
        if (Schema::hasTable('aman_item_stats') && Schema::hasTable('aman_simulator_score_stats')) {
            $snap = $this->amanStats->snapshot();
            $itemsMap = $snap['items'] instanceof \JsonSerializable
                ? (array) $snap['items']->jsonSerialize()
                : (array) $snap['items'];

            $safeSum = 0;
            $trappedSum = 0;
            $worstItemId = null;
            $worstRate = -1.0;
            $worstTotal = 0;

            foreach ($itemsMap as $itemId => $counts) {
                $safe = (int) ($counts['safe'] ?? 0);
                $trapped = (int) ($counts['trapped'] ?? 0);
                $safeSum += $safe;
                $trappedSum += $trapped;

                $itemTotal = $safe + $trapped;
                if ($itemTotal >= 3) {
                    $trapRate = ($trapped / $itemTotal) * 100;
                    if ($trapRate > $worstRate || ($trapRate === $worstRate && $itemTotal > $worstTotal)) {
                        $worstRate = $trapRate;
                        $worstItemId = (string) $itemId;
                        $worstTotal = $itemTotal;
                    }
                }
            }

            $hardestTrap = null;
            if ($worstItemId !== null && $worstRate > 0) {
                $title = $this->resolveAmanItemTitle($worstItemId);
                if ($title !== null) {
                    $hardestTrap = [
                        'id' => $worstItemId,
                        'title' => $title,
                        'trap_rate' => round($worstRate, 1),
                        'answers' => $worstTotal,
                    ];
                }
            }

            $answers = $safeSum + $trappedSum;
            $aman = [
                'total_runs' => (int) ($snap['total_runs'] ?? 0),
                'average_score' => $snap['average_score'],
                'total_answers' => $answers,
                'safe_rate' => $answers > 0 ? round(($safeSum / $answers) * 100, 1) : null,
                'hardest_trap' => $hardestTrap,
            ];
        }

        // 2. Fake News quiz + trickiest claim
        $fakeNews = [
            'total_runs' => 0,
            'average_score' => null,
            'total_answers' => 0,
            'accuracy_rate' => null,
            'trickiest_claim' => null,
        ];
        if (Schema::hasTable('fake_news_claim_stats') && Schema::hasTable('fake_news_score_stats')) {
            $snap = $this->fakeNewsStats->snapshot();
            $claimsMap = $snap['claims'] instanceof \JsonSerializable
                ? (array) $snap['claims']->jsonSerialize()
                : (array) $snap['claims'];

            /** @var array<int, array{id: string, text: string, answer: bool}> $claimsMeta */
            $claimsMeta = Facts::json('fake-news-claims');
            $metaById = [];
            foreach ($claimsMeta as $c) {
                $metaById[(string) $c['id']] = $c;
            }

            $answers = 0;
            $correctSum = 0;
            $trickiest = null;
            $highestWrongRate = -1.0;

            foreach ($claimsMap as $claimId => $counts) {
                $trueCount = (int) ($counts['true'] ?? 0);
                $falseCount = (int) ($counts['false'] ?? 0);
                $total = $trueCount + $falseCount;
                $answers += $total;

                $meta = $metaById[(string) $claimId] ?? null;
                if ($meta === null || $total === 0) {
                    continue;
                }

                $isTrue = (bool) $meta['answer'];
                $correct = $isTrue ? $trueCount : $falseCount;
                $wrong = $total - $correct;
                $correctSum += $correct;

                if ($total >= 2) {
                    $wrongRate = ($wrong / $total) * 100;
                    if ($wrongRate > $highestWrongRate) {
                        $highestWrongRate = $wrongRate;
                        $trickiest = [
                            'id' => (string) $claimId,
                            'text' => (string) $meta['text'],
                            'is_true' => $isTrue,
                            'wrong_rate' => round($wrongRate, 1),
                            'answers' => $total,
                        ];
                    }
                }
            }

            $fakeNews = [
                'total_runs' => (int) ($snap['total_runs'] ?? 0),
                'average_score' => $snap['average_score'],
                'total_answers' => $answers,
                'accuracy_rate' => $answers > 0 ? round(($correctSum / $answers) * 100, 1) : null,
                'trickiest_claim' => $highestWrongRate > 0 ? $trickiest : null,
            ];
        }

        // 3. Officials quiz + most recognized / hardest official
        $officialsQuiz = [
            'total_runs' => 0,
            'total_answers' => 0,
            'average_percentage' => null,
            'rounds' => [],
            'most_recognized' => null,
            'hardest_official' => null,
        ];
        if (Schema::hasTable('officials_quiz_mode_stats') && Schema::hasTable('officials_quiz_question_stats')) {
            $snap = $this->officialsQuizStats->snapshot();
            $modesMap = $snap['modes'] instanceof \JsonSerializable
                ? (array) $snap['modes']->jsonSerialize()
                : (array) $snap['modes'];
            $roundsMap = $snap['rounds'] instanceof \JsonSerializable
                ? (array) $snap['rounds']->jsonSerialize()
                : (array) $snap['rounds'];

            $totalRuns = 0;
            $weightedPct = 0.0;
            foreach ($modesMap as $modeData) {
                $runs = (int) ($modeData['runs'] ?? 0);
                $totalRuns += $runs;
                if ($runs > 0 && $modeData['average_percentage'] !== null) {
                    $weightedPct += $runs * (float) $modeData['average_percentage'];
                }
            }

            $totalAnswers = 0;
            $rounds = [];
            foreach ($roundsMap as $roundKey => $roundData) {
                $ans = (int) ($roundData['answers'] ?? 0);
                $totalAnswers += $ans;
                $rounds[] = [
                    'key' => (string) $roundKey,
                    'answers' => $ans,
                    'average_percentage' => $roundData['average_percentage'],
                ];
            }

            $mostRecognized = null;
            $hardestOfficial = null;
            $officialRows = DB::table('officials_quiz_question_stats')
                ->selectRaw('official_slug, SUM(correct_count) as c, SUM(wrong_count) as w')
                ->groupBy('official_slug')
                ->get()
                ->filter(fn ($r): bool => ((int) $r->c + (int) $r->w) >= 3)
                ->map(fn ($r): array => [
                    'slug' => (string) $r->official_slug,
                    'answers' => (int) $r->c + (int) $r->w,
                    'accuracy' => round(((int) $r->c / ((int) $r->c + (int) $r->w)) * 100, 1),
                ])
                ->values();

            if ($officialRows->isNotEmpty() && Schema::hasTable('govt_officials')) {
                $publishedNames = GovtOfficial::published()
                    ->whereIn('slug', $officialRows->pluck('slug')->all())
                    ->pluck('display_name_ar', 'slug')
                    ->all();

                $officialRows = $officialRows
                    ->filter(fn (array $row): bool => array_key_exists($row['slug'], $publishedNames))
                    ->values();

                $best = $officialRows->sortByDesc('accuracy')->first();
                $worst = $officialRows->sortBy('accuracy')->first();

                if ($best !== null) {
                    $mostRecognized = [
                        'slug' => $best['slug'],
                        'name' => (string) $publishedNames[$best['slug']],
                        'accuracy' => $best['accuracy'],
                        'answers' => $best['answers'],
                    ];
                }
                if ($worst !== null && $worst['slug'] !== ($best['slug'] ?? null)) {
                    $hardestOfficial = [
                        'slug' => $worst['slug'],
                        'name' => (string) $publishedNames[$worst['slug']],
                        'accuracy' => $worst['accuracy'],
                        'answers' => $worst['answers'],
                    ];
                }
            }

            $officialsQuiz = [
                'total_runs' => $totalRuns,
                'total_answers' => $totalAnswers,
                'average_percentage' => $totalRuns > 0 ? round($weightedPct / $totalRuns, 1) : null,
                'rounds' => $rounds,
                'most_recognized' => $mostRecognized,
                'hardest_official' => $hardestOfficial,
            ];
        }

        // 4. Multiplayer games
        $chess = $this->statusCounts('chess_games', ChessGame::ACTIVE, ChessGame::FINISHED);
        $arbaa = $this->statusCounts('arbaa_games', ArbaaGame::ACTIVE, ArbaaGame::FINISHED);

        $cardGames = [];
        foreach (CardTable::GAMES as $gameKey) {
            $cardGames[$gameKey] = ['total' => 0, 'active' => 0, 'finished' => 0];
        }
        if (Schema::hasTable('card_tables')) {
            $rows = DB::table('card_tables')
                ->selectRaw('game, status, COUNT(*) as aggregate')
                ->groupBy('game', 'status')
                ->get();

            foreach ($rows as $row) {
                $g = (string) $row->game;
                if (! isset($cardGames[$g])) {
                    continue;
                }
                $count = (int) $row->aggregate;
                $cardGames[$g]['total'] += $count;
                if ($row->status === CardTable::ACTIVE) {
                    $cardGames[$g]['active'] += $count;
                } elseif ($row->status === CardTable::FINISHED) {
                    $cardGames[$g]['finished'] += $count;
                }
            }
        }

        $guessWho = ['total' => 0, 'active' => 0, 'finished' => 0, 'categories' => 0, 'characters' => 0];
        if (Schema::hasTable('guess_who_games')) {
            $guessWho['total'] = GuessWhoGame::count();
            $guessWho['active'] = GuessWhoGame::whereIn('status', ['lobby', 'selecting', 'playing'])->count();
            $guessWho['finished'] = GuessWhoGame::where('status', 'finished')->count();
        }
        if (Schema::hasTable('guess_who_categories')) {
            $guessWho['categories'] = GuessWhoCategory::where('is_active', true)->count();
        }
        if (Schema::hasTable('guess_who_characters')) {
            $guessWho['characters'] = GuessWhoCharacter::where('is_active', true)->count();
        }

        $multiplayerTotal = $chess['total']
            + $arbaa['total']
            + $guessWho['total']
            + array_sum(array_column($cardGames, 'total'));

        $multiplayerActive = $chess['active']
            + $arbaa['active']
            + $guessWho['active']
            + array_sum(array_column($cardGames, 'active'));

        return [
            'quizzes' => [
                'total_runs' => $aman['total_runs'] + $fakeNews['total_runs'] + $officialsQuiz['total_runs'],
                'aman' => $aman,
                'fakenews' => $fakeNews,
                'officials' => $officialsQuiz,
            ],
            'multiplayer' => [
                'total_games' => $multiplayerTotal,
                'active_now' => $multiplayerActive,
                'chess' => $chess,
                'arbaa' => $arbaa,
                'cards' => $cardGames,
                'guesswho' => $guessWho,
            ],
        ];
    }

    private function resolveAmanItemTitle(string $itemId): ?string
    {
        /** @var array<int, array{id: string, hookTitle?: string}> $reels */
        $reels = Facts::json('aman-reels');
        foreach ($reels as $item) {
            if ((string) $item['id'] === $itemId && isset($item['hookTitle'])) {
                return (string) $item['hookTitle'];
            }
        }

        /** @var array<int, array{id: string, title?: string}> $simulator */
        $simulator = Facts::json('aman-simulator');
        foreach ($simulator as $item) {
            if ((string) $item['id'] === $itemId && isset($item['title'])) {
                return (string) $item['title'];
            }
        }

        return null;
    }

    /**
     * @return array{total: int, active: int, finished: int}
     */
    private function statusCounts(string $table, string $activeStatus, string $finishedStatus): array
    {
        if (! Schema::hasTable($table)) {
            return ['total' => 0, 'active' => 0, 'finished' => 0];
        }

        $rows = DB::table($table)
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $total = 0;
        foreach ($rows as $c) {
            $total += (int) $c;
        }

        return [
            'total' => $total,
            'active' => (int) ($rows[$activeStatus] ?? 0),
            'finished' => (int) ($rows[$finishedStatus] ?? 0),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function communityStats(): array
    {
        $topTransitCities = [];
        if (Schema::hasTable('routes') && Schema::hasTable('cities')) {
            $cityNames = City::query()->pluck('name_ar', 'id')->all();
            $topTransitCities = Route::where('status', 'published')
                ->selectRaw('city_id, COUNT(*) as c')
                ->whereNotNull('city_id')
                ->groupBy('city_id')
                ->orderByDesc('c')
                ->limit(5)
                ->get()
                ->map(fn ($row): array => [
                    'id' => (string) $row->city_id,
                    'name' => (string) ($cityNames[$row->city_id] ?? $row->city_id),
                    'routes' => (int) $row->c,
                ])
                ->values()
                ->all();
        }

        $transit = [
            'routes' => Schema::hasTable('routes') ? Route::where('status', 'published')->count() : 0,
            'stops' => Schema::hasTable('stops') ? Stop::count() : 0,
            'cities' => Schema::hasTable('cities') ? City::count() : 0,
            'approved_drafts' => Schema::hasTable('route_drafts') ? RouteDraft::where('status', 'approved')->count() : 0,
            'top_cities' => $topTransitCities,
        ];

        $topPlaces = [];
        if (Schema::hasTable('places') && Schema::hasTable('place_saves')) {
            $topPlaces = Place::where('status', 'approved')
                ->withCount('saves')
                ->orderByDesc('saves_count')
                ->limit(5)
                ->get(['id', 'name', 'category'])
                ->filter(fn (Place $p): bool => (int) $p->saves_count > 0)
                ->map(fn (Place $p): array => [
                    'id' => (int) $p->id,
                    'name' => (string) $p->name,
                    'category' => (string) $p->category,
                    'saves' => (int) $p->saves_count,
                ])
                ->values()
                ->all();
        }

        $mishwar = [
            'places' => Schema::hasTable('places') ? Place::where('status', 'approved')->count() : 0,
            'photos' => Schema::hasTable('place_photos')
                ? PlacePhoto::whereHas('place', fn ($q) => $q->where('status', 'approved'))->count()
                : 0,
            'saves' => Schema::hasTable('place_saves')
                ? PlaceSave::whereHas('place', fn ($q) => $q->where('status', 'approved'))->count()
                : 0,
            'top_places' => $topPlaces,
        ];

        $recipes = [
            'approved' => Schema::hasTable('recipes') ? Recipe::where('status', Recipe::STATUS_APPROVED)->count() : 0,
            'meal_plans' => Schema::hasTable('meal_plans') ? MealPlan::where('is_public', true)->count() : 0,
        ];

        $directories = [
            [
                'key' => 'syofficial',
                'label' => 'الجهات الرسمية',
                'href' => '/syofficial',
                'count' => Schema::hasTable('official_entities') ? OfficialEntity::where('is_active', true)->count() : 0,
            ],
            [
                'key' => 'govtcvs',
                'label' => 'السير الذاتية للمسؤولين',
                'href' => '/govtcvs',
                'count' => Schema::hasTable('govt_officials') ? GovtOfficial::published()->count() : 0,
            ],
            [
                'key' => 'house',
                'label' => 'أعضاء مجلس الشعب',
                'href' => '/house',
                'count' => Schema::hasTable('house_members_2026') ? HouseMember2026::where('status', 'active')->count() : 0,
            ],
            [
                'key' => 'phonebook',
                'label' => 'دليل الهاتف',
                'href' => '/phonebook',
                'count' => Schema::hasTable('phonebook_entries') ? PhonebookEntry::where('is_active', true)->count() : 0,
            ],
            [
                'key' => 'govapps',
                'label' => 'التطبيقات الحكومية',
                'href' => '/govapps',
                'count' => Schema::hasTable('gov_apps') ? GovApp::where('is_active', true)->count() : 0,
            ],
            [
                'key' => 'sites',
                'label' => 'دليل المواقع السورية',
                'href' => '/sites',
                'count' => Schema::hasTable('syrian_sites') ? SyrianSite::where('is_active', true)->count() : 0,
            ],
            [
                'key' => 'jobs',
                'label' => 'فرص العمل المفتوحة',
                'href' => '/jobs',
                'count' => Schema::hasTable('job_listings') ? JobListing::active()->open()->count() : 0,
            ],
            [
                'key' => 'abroad',
                'label' => 'السوريون في الخارج',
                'href' => '/abroad',
                'count' => Schema::hasTable('abroad_resources') ? AbroadResource::where('is_active', true)->count() : 0,
            ],
            [
                'key' => 'crossings',
                'label' => 'المعابر الحدودية',
                'href' => '/crossings',
                'count' => Schema::hasTable('crossings') ? Crossing::where('is_active', true)->count() : 0,
            ],
            [
                'key' => 'wild',
                'label' => 'الحياة البرية',
                'href' => '/wild',
                'count' => Schema::hasTable('wildlife_species')
                    ? WildlifeSpecies::where('is_hidden', false)->whereNotNull('record')->count()
                    : 0,
            ],
            [
                'key' => 'ghars',
                'label' => 'دليل النباتات (غرس)',
                'href' => '/ghars',
                'count' => Schema::hasTable('ghars_plants')
                    ? GharsPlant::where('is_hidden', false)->whereNotNull('record')->count()
                    : 0,
            ],
            [
                'key' => 'hotels',
                'label' => 'دليل الفنادق',
                'href' => '/mishwar',
                'count' => Schema::hasTable('hotels') ? Hotel::count() : 0,
            ],
        ];

        $directoriesTotal = array_sum(array_column($directories, 'count'));

        return [
            'transit' => $transit,
            'mishwar' => $mishwar,
            'recipes' => $recipes,
            'directories' => $directories,
            'directories_total' => $directoriesTotal,
        ];
    }
}
