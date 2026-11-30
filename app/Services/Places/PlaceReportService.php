<?php

namespace App\Services\Places;

use App\Models\Place;
use App\Models\PlaceReport;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/**
 * Visitor reports on published places, and the moderation queue for them.
 */
class PlaceReportService
{
    public const PER_PAGE = 20;

    /**
     * Files the user's report on a place, once: a second report by the same
     * user is the first one (check `wasRecentlyCreated`).
     *
     * @param  array{reason: string, details?: string|null}  $report
     */
    public function file(Place $place, int $userId, array $report): PlaceReport
    {
        return PlaceReport::firstOrCreate(
            ['place_id' => $place->id, 'user_id' => $userId],
            ['reason' => $report['reason'], 'details' => $report['details'] ?? null],
        );
    }

    /**
     * Reports in one status (or `all`), newest first, with their author and place.
     *
     * @return LengthAwarePaginator<int, PlaceReport>
     */
    public function queue(string $status): LengthAwarePaginator
    {
        $query = PlaceReport::with(['user', 'place'])->latest();
        if ($status !== 'all') {
            $query->where('status', $status);
        }

        return $query->paginate(self::PER_PAGE);
    }

    /**
     * One page of the agents' report queue: reports in one status (or `all`)
     * on places that still exist, newest first, with the author's and the
     * place's identifying columns.
     *
     * @return LengthAwarePaginator<int, PlaceReport>
     */
    public function page(string $status, int $perPage, int $page): LengthAwarePaginator
    {
        $query = PlaceReport::query()
            ->whereHas('place')
            ->with(['user:id,name', 'place:id,name,status'])
            ->latest();

        if ($status !== 'all') {
            $query->where('status', $status);
        }

        return $query->paginate($perPage, ['*'], 'page', $page);
    }

    /**
     * Closes an open report: `dismiss` marks it dismissed; `unpublish` resolves
     * every open report on its place. Null when the report was already handled,
     * so a stale admin tab cannot act on it twice. The caller unpublishes the
     * place itself, after this commits.
     *
     * @param  'dismiss'|'unpublish'  $action
     */
    public function closeOpen(int $id, string $action): ?PlaceReport
    {
        return DB::transaction(function () use ($id, $action) {
            $report = PlaceReport::lockForUpdate()->findOrFail($id);
            if ($report->status !== 'open') {
                return null;
            }

            if ($action === 'dismiss') {
                $report->update(['status' => 'dismissed']);
            } else {
                PlaceReport::where('place_id', $report->place_id)
                    ->where('status', 'open')
                    ->update(['status' => 'resolved']);
            }

            return $report;
        });
    }
}
