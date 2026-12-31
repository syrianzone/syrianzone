<?php

namespace App\Services\Places;

use App\Models\Place;
use App\Services\GuideLevelService;
use Illuminate\Support\Facades\Cache;

/**
 * The public guides leaderboard: the top 20 contributors of approved places,
 * ranked by one metric. Banned and deleted accounts never appear.
 */
class GuideLeaderboard
{
    public const SORTS = ['points', 'submissions', 'saves', 'recent'];

    public function __construct(
        private readonly GuideLevelService $levels,
    ) {}

    /**
     * The top 20 guides for one sort, ranked from 1. Cached for five minutes;
     * moderation and saves do not flush it, by design.
     *
     * @param  'points'|'submissions'|'saves'|'recent'  $sort
     * @return list<array{rank: int, user_id: int, name: string, avatar_url: ?string, approved_count: int, saves_total: int, recent_count: int, points: int, level: int}>
     */
    public function top(string $sort): array
    {
        $rows = Cache::flexible(self::cacheKey($sort), [300, 600], fn () => $this->rank($sort));

        $ranked = [];
        foreach ($rows as $i => $row) {
            $ranked[] = ['rank' => $i + 1, ...$row];
        }

        return $ranked;
    }

    /**
     * Drops every sort's cached board, for a caller that rewrote places in
     * bulk (the staging seeder) and cannot wait out the five minutes.
     */
    public static function forget(): void
    {
        foreach (self::SORTS as $sort) {
            Cache::forget(self::cacheKey($sort));
        }
    }

    private static function cacheKey(string $sort): string
    {
        return "places:guides:v2:{$sort}";
    }

    /**
     * @return list<array{user_id: int, name: string, avatar_url: ?string, approved_count: int, saves_total: int, recent_count: int, points: int, level: int}>
     */
    private function rank(string $sort): array
    {
        // No SQL limit: the points ranking needs every contributor's points
        // first. Fine at community scale (one grouped row per contributor);
        // revisit past ~10k contributors.
        $grouped = Place::where('places.status', 'approved')
            ->join('users', 'users.id', '=', 'places.user_id')
            ->whereNull('users.deleted_at')
            ->where('users.is_banned', false)
            ->selectRaw(
                'places.user_id, users.name, users.avatar_url, count(*) as approved_count, '
                .'coalesce(sum(places.saves_count), 0) as saves_total, '
                .'sum(case when places.approved_at >= ? then 1 else 0 end) as recent_count',
                [now()->subDays(30)]
            )
            ->groupBy('places.user_id', 'users.name', 'users.avatar_url')
            ->get();

        $userIds = [];
        foreach ($grouped as $r) {
            $userIds[] = (int) $r->user_id;
        }
        $pointsByUser = $this->levels->forUsers($userIds);

        $rows = [];
        foreach ($grouped as $r) {
            $userId = (int) $r->user_id;
            $entry = $pointsByUser[$userId] ?? ['points' => 0, 'level' => 1];
            $rows[] = [
                'user_id' => $userId,
                'name' => (string) $r->name,
                'avatar_url' => $r->avatar_url === null ? null : (string) $r->avatar_url,
                'approved_count' => (int) $r->approved_count,
                'saves_total' => (int) $r->saves_total,
                'recent_count' => (int) $r->recent_count,
                'points' => (int) $entry['points'],
                'level' => (int) $entry['level'],
            ];
        }

        $metric = ['points' => 'points', 'submissions' => 'approved_count', 'saves' => 'saves_total', 'recent' => 'recent_count'][$sort];
        usort($rows, fn ($a, $b) => [$b[$metric], $b['points'], $a['user_id']] <=> [$a[$metric], $a['points'], $b['user_id']]);

        return array_slice($rows, 0, 20);
    }
}
