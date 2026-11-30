<?php

namespace App\Services\Promises;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Promises\PromiseActionException;
use App\Models\Promise;
use App\Models\PromiseSector;
use App\Support\Auth\Actor;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Promise sectors (electricity, housing, …), as staff manage them.
 * Transport-free, so the dashboard and the agent tools share one set of rules.
 *
 * Rules that must not be relaxed:
 *  - A sector's id is its permanent slug; only its label and icon change.
 *  - A sector used by any promise, including a deleted one, cannot be
 *    deleted; hiding it keeps those promises intact.
 *  - New sectors join the end of the order.
 */
class PromiseSectorService
{
    public function __construct(private readonly PromisePolicy $policy) {}

    /**
     * @throws PromiseActionException<404> notFound
     */
    public function find(string $id): PromiseSector
    {
        return PromiseSector::find($id) ?? throw PromiseActionException::notFound('القطاع');
    }

    /** @return Collection<int, PromiseSector> */
    public function list(): Collection
    {
        return PromiseSector::query()->withCount('promises')->orderBy('order_column')->get();
    }

    /** @return array<int, string> every sector id, in display order */
    public function ids(): array
    {
        return PromiseSector::query()->orderBy('order_column')->pluck('id')->all();
    }

    /**
     * @param  array{id: string, label: string, icon?: string|null}  $data  validated input
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function create(Actor $actor, array $data): PromiseSector
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        return PromiseSector::create([
            'id' => $data['id'],
            'label' => $data['label'],
            'icon' => $data['icon'] ?? null,
            'order_column' => ((int) PromiseSector::max('order_column')) + 1,
            'is_active' => true,
        ]);
    }

    /**
     * Change the label, and the icon when it is given.
     *
     * @param  array{label: string, icon?: string|null}  $data  validated input
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function update(Actor $actor, PromiseSector $sector, array $data): PromiseSector
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        $sector->update(Arr::only($data, ['label', 'icon']));

        return $sector->loadCount('promises');
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function setActive(Actor $actor, PromiseSector $sector, bool $active): PromiseSector
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        $sector->update(['is_active' => $active]);

        return $sector->loadCount('promises');
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<422> sectorInUse
     */
    public function delete(Actor $actor, PromiseSector $sector): void
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        $count = Promise::withTrashed()->where('sector_id', $sector->id)->count();
        if ($count > 0) {
            throw PromiseActionException::sectorInUse($count);
        }

        $sector->delete();
    }

    /**
     * What is wrong with a proposed order, by kind: ids that name no sector,
     * ids given twice, and sectors left out. A partial list would leave the
     * sectors it skips colliding with the positions it assigns, so an order
     * must name every sector exactly once. Empty when the order is complete.
     *
     * @param  array<int, string>  $ids
     * @return array<string, list<string>>
     */
    public function orderProblems(array $ids): array
    {
        $known = $this->ids();

        return array_filter([
            'Unknown' => array_values(array_diff($ids, $known)),
            'Repeated' => array_values(array_unique(array_diff_assoc($ids, array_unique($ids)))),
            'Missing' => array_values(array_diff($known, $ids)),
        ]);
    }

    /**
     * Number the given sectors in this order, from zero.
     *
     * @param  array<int, string>  $ids
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorder(Actor $actor, array $ids): void
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        DB::transaction(function () use ($ids) {
            foreach (array_values($ids) as $i => $id) {
                PromiseSector::whereKey($id)->update(['order_column' => $i]);
            }

            // A query-builder update fires no model event, and the sector order
            // is part of the cached /promises payload.
            PromiseIndexCache::flush();
        });
    }
}
