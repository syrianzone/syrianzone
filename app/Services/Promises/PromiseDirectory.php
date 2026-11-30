<?php

namespace App\Services\Promises;

use App\Models\Promise;
use App\Models\PromiseSector;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * Finding promises for the pages and the JSON API. Writes go through the
 * editor, moderation and submission services; shapes through PromisePresenter.
 */
class PromiseDirectory
{
    /** A published promise by its public number, or null. */
    public function findPublished(int $number): ?Promise
    {
        return Promise::published()->where('number', $number)->first();
    }

    /**
     * A published promise with everything its public detail shows, its
     * updates in the order they happened.
     *
     * @throws ModelNotFoundException
     */
    public function findPublishedForDetailOrFail(int $number): Promise
    {
        return Promise::published()
            ->with([...PromisePresenter::PUBLIC_WITH, 'updates' => fn ($q) => $q->orderBy('happened_on')->orderBy('id')])
            ->where('number', $number)
            ->firstOrFail();
    }

    /**
     * Every promise for the admin list, most recently edited first, with its
     * speaker, submitter, source count and pending report count.
     *
     * @return Collection<int, Promise>
     */
    public function forAdminList(): Collection
    {
        return $this->adminListQuery()->get();
    }

    /**
     * The admin list narrowed for an agent: by review status and verdict
     * ("all" for either), a title search, and a cap.
     *
     * @return Collection<int, Promise>
     */
    public function forAdminSearch(string $reviewStatus, string $status, string $search, int $limit): Collection
    {
        $query = $this->adminListQuery();

        if ($reviewStatus !== 'all') {
            $query->where('review_status', $reviewStatus);
        }

        if ($status !== 'all') {
            $query->where('status', $status);
        }

        if ($search !== '') {
            $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $search).'%';
            $query->where('title', 'like', $like);
        }

        return $query->limit($limit)->get();
    }

    /** @return Builder<Promise> */
    private function adminListQuery(): Builder
    {
        return Promise::query()
            ->with(['speaker', 'submitter'])
            ->withCount(['sources', 'reports as pending_reports_count' => fn ($q) => $q->where('status', 'pending')])
            ->orderByDesc('updated_at');
    }

    /**
     * The active sectors in order, as options.
     *
     * @return list<array{id: string, label: string, icon: string|null}>
     */
    public function sectorOptions(): array
    {
        $options = [];
        foreach (PromiseSector::active()->orderBy('order_column')->get() as $sector) {
            $options[] = $sector->toOption();
        }

        return $options;
    }
}
