<?php

namespace App\Services\Search;

use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\OfficialEntity;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\Route;
use Illuminate\Database\Eloquent\Collection;

/**
 * The per-module lookups behind the site-wide search box: a few matches each
 * from transit routes, places, the phonebook, SyOfficial, government apps and
 * government CVs.
 *
 * Every method takes the LIKE patterns the caller already escaped: `$like`
 * for English and numeric columns, `$foldLike` for the folded Arabic
 * (`*_fold`) columns.
 */
final class GlobalSearch
{
    /**
     * @return Collection<int, Route>
     */
    public function routes(string $like, string $foldLike): Collection
    {
        return Route::query()
            ->where('status', 'published')
            ->where(function ($query) use ($like, $foldLike) {
                $query->where('name_ar_fold', 'like', $foldLike)
                    ->orWhere('name_en', 'like', $like);
            })
            ->limit(5)
            ->get(['id', 'city_id', 'name_ar', 'name_en']);
    }

    /**
     * @return Collection<int, Place>
     */
    public function places(string $foldLike): Collection
    {
        return Place::query()
            ->where('status', 'approved')
            ->where(function ($query) use ($foldLike) {
                $query->where('name_fold', 'like', $foldLike)
                    ->orWhere('description_fold', 'like', $foldLike);
            })
            ->limit(5)
            ->get(['id', 'name', 'category']);
    }

    /**
     * @return Collection<int, PhonebookEntry>
     */
    public function phonebook(string $like, string $foldLike): Collection
    {
        return PhonebookEntry::query()
            ->where('is_active', true)
            ->whereHas('category', fn ($q) => $q->where('is_active', true))
            ->where(function ($query) use ($like, $foldLike) {
                $query->where('name_ar_fold', 'like', $foldLike)
                    ->orWhere('name_en', 'like', $like)
                    ->orWhere('number', 'like', $like);
            })
            ->orderBy('order_column')
            ->limit(5)
            ->get(['id', 'name_ar', 'name_en', 'number']);
    }

    /**
     * @return Collection<int, OfficialEntity>
     */
    public function officials(string $like, string $foldLike): Collection
    {
        return OfficialEntity::query()
            ->where('is_active', true)
            ->whereHas('category', fn ($q) => $q->where('is_active', true))
            ->where(function ($query) use ($like, $foldLike) {
                $query->where('name_ar_fold', 'like', $foldLike)
                    ->orWhere('name', 'like', $like)
                    ->orWhere('description_ar_fold', 'like', $foldLike);
            })
            ->orderBy('order_column')
            ->limit(5)
            ->get(['id', 'name_ar', 'name', 'category_id']);
    }

    /**
     * @return Collection<int, GovApp>
     */
    public function govApps(string $like, string $foldLike): Collection
    {
        return GovApp::query()
            ->where('is_active', true)
            ->where(function ($query) use ($like, $foldLike) {
                $query->where('name_ar_fold', 'like', $foldLike)
                    ->orWhere('name', 'like', $like)
                    ->orWhere('description_ar_fold', 'like', $foldLike);
            })
            ->orderBy('order_column')
            ->limit(4)
            ->get(['id', 'name_ar', 'name']);
    }

    /**
     * Published officials, those in office first, each with their tenures.
     *
     * @return Collection<int, GovtOfficial>
     */
    public function govtCvs(string $like, string $foldLike): Collection
    {
        return GovtOfficial::published()
            ->with(['tenures:id,official_id,role_title_ar,institution_name_ar,status,started_at'])
            ->where(function ($query) use ($like, $foldLike) {
                $query->where('display_name_ar_fold', 'like', $foldLike)
                    ->orWhere('full_name_ar_fold', 'like', $foldLike)
                    ->orWhere('full_name_en', 'like', $like)
                    ->orWhereHas('aliases', fn ($a) => $a->where('alias_ar_fold', 'like', $foldLike))
                    ->orWhereHas('tenures', fn ($t) => $t->where('role_title_ar_fold', 'like', $foldLike));
            })
            ->orderByRaw("CASE WHEN office_status = 'in_office' THEN 0 ELSE 1 END")
            ->orderBy('display_name_ar')
            ->limit(6)
            ->get(['id', 'slug', 'display_name_ar', 'full_name_ar', 'honorific_ar', 'office_status']);
    }
}
