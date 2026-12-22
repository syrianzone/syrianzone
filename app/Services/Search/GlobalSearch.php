<?php

namespace App\Services\Search;

use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\OfficialEntity;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\Recipe;
use App\Models\Route;
use App\Support\ArabicSearch;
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
    /** A query shorter than this answers nothing. */
    public const MIN_LENGTH = 2;

    /** Only this much of a query is searched. */
    public const MAX_LENGTH = 80;

    /**
     * A few matches per module for one query, keyed by module. Every module
     * is always present, as an empty list when it has no match or the query
     * is too short to search.
     *
     * @return array{
     *     routes: list<array{id: string, cityId: string, nameAr: string, nameEn: string|null}>,
     *     places: list<array{id: int, name: string, category: string}>,
     *     phonebook: list<array{id: string, nameAr: string, nameEn: string|null, number: string}>,
     *     officials: list<array{id: string, nameAr: string, nameEn: string, categoryId: string}>,
     *     govapps: list<array{id: string, nameAr: string, nameEn: string}>,
     *     govtcvs: list<array{id: string, slug: string, nameAr: string, honorificAr: string|null, roleTitleAr: string|null, institutionNameAr: string|null, officeStatus: string}>,
     *     recipes: list<array{id: int, slug: string, name: string, difficulty: string, cityName: string|null, imageThumbUrl: string|null}>
     * }
     */
    public function results(string $query): array
    {
        $q = trim($query);
        if (mb_strlen($q) < self::MIN_LENGTH) {
            return ['routes' => [], 'places' => [], 'phonebook' => [], 'officials' => [], 'govapps' => [], 'govtcvs' => [], 'recipes' => []];
        }

        $q = mb_substr($q, 0, self::MAX_LENGTH);
        // Arabic text is compared folded to folded (`*_fold` columns); the
        // English and numeric columns keep the raw pattern, with Western
        // digits so «١١٠» finds the number 110. Both escape the LIKE
        // wildcards so a query containing % or _ stays a literal.
        $like = '%'.addcslashes(ArabicSearch::westernDigits($q), '%_\\').'%';
        $folded = ArabicSearch::fold($q);
        $foldLike = '%'.addcslashes($folded === '' ? $q : $folded, '%_\\').'%';

        return [
            'routes' => $this->routes($like, $foldLike)
                ->map(fn (Route $r) => [
                    'id' => $r->id,
                    'cityId' => $r->city_id,
                    'nameAr' => $r->name_ar,
                    'nameEn' => $r->name_en,
                ])
                ->values()
                ->all(),
            'places' => $this->places($foldLike)
                ->map(fn (Place $p) => [
                    'id' => $p->id,
                    'name' => $p->name,
                    'category' => $p->category,
                ])
                ->values()
                ->all(),
            'phonebook' => $this->phonebook($like, $foldLike)
                ->map(fn (PhonebookEntry $e) => [
                    'id' => $e->id,
                    'nameAr' => $e->name_ar,
                    'nameEn' => $e->name_en,
                    'number' => $e->number,
                ])
                ->values()
                ->all(),
            'officials' => $this->officials($like, $foldLike)
                ->map(fn (OfficialEntity $o) => [
                    'id' => $o->id,
                    'nameAr' => $o->name_ar ?: $o->name,
                    'nameEn' => $o->name,
                    'categoryId' => $o->category_id,
                ])
                ->values()
                ->all(),
            'govapps' => $this->govApps($like, $foldLike)
                ->map(fn (GovApp $g) => [
                    'id' => $g->id,
                    'nameAr' => $g->name_ar ?: $g->name,
                    'nameEn' => $g->name,
                ])
                ->values()
                ->all(),
            'govtcvs' => $this->govtCvs($like, $foldLike)
                ->map(function (GovtOfficial $official) {
                    $primaryTenure = $official->tenures->first();

                    return [
                        'id' => $official->id,
                        'slug' => $official->slug,
                        'nameAr' => $official->display_name_ar ?: $official->full_name_ar,
                        'honorificAr' => $official->honorific_ar,
                        'roleTitleAr' => $primaryTenure?->role_title_ar,
                        'institutionNameAr' => $primaryTenure?->institution_name_ar,
                        'officeStatus' => $official->office_status,
                    ];
                })
                ->values()
                ->all(),
            'recipes' => $this->recipes($foldLike)
                ->map(function (Recipe $recipe): array {
                    $cityName = ($recipe->city && $recipe->city->slug !== 'general' && $recipe->city->name !== 'غير محدد')
                        ? $recipe->city->name
                        : null;

                    return [
                        'id' => (int) $recipe->id,
                        'slug' => $recipe->slug,
                        'name' => $recipe->name,
                        'difficulty' => $recipe->difficulty,
                        'cityName' => $cityName,
                        'imageThumbUrl' => $recipe->image_thumb_url,
                    ];
                })
                ->values()
                ->all(),
        ];
    }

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

    /**
     * Approved recipes matching folded name, description, or normalized ingredient.
     *
     * @return Collection<int, Recipe>
     */
    public function recipes(string $foldLike): Collection
    {
        return Recipe::approved()
            ->with('city:id,name,slug')
            ->where(function ($query) use ($foldLike): void {
                $query->where('name_fold', 'like', $foldLike)
                    ->orWhere('description_fold', 'like', $foldLike)
                    ->orWhereHas('ingredients', fn ($iq) => $iq->where('normalized_name', 'like', $foldLike));
            })
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get(['id', 'slug', 'name', 'difficulty', 'recipe_city_id', 'image_path', 'image_thumb_path']);
    }
}
