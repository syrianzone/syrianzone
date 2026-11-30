<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\GovtOfficial;
use App\Services\Search\GlobalSearch;
use App\Services\Search\SearchRules;
use App\Support\ArabicSearch;
use Illuminate\Http\Request;

class GlobalSearchController extends Controller
{
    public function __construct(private readonly GlobalSearch $search) {}

    public function search(Request $request)
    {
        $validated = $request->validate(SearchRules::globalSearch());

        $q = trim((string) ($validated['q'] ?? ''));
        if (mb_strlen($q) < 2) {
            return response()->json([
                'routes' => [],
                'places' => [],
                'phonebook' => [],
                'officials' => [],
                'govapps' => [],
                'govtcvs' => [],
            ]);
        }

        $q = mb_substr($q, 0, 80);
        // Arabic text is compared folded to folded (`*_fold` columns); the
        // English and numeric columns keep the raw pattern. Both escape the
        // LIKE wildcards so a query containing % or _ stays a literal.
        $like = '%'.addcslashes($q, '%_\\').'%';
        $folded = ArabicSearch::fold($q);
        $foldLike = '%'.addcslashes($folded === '' ? $q : $folded, '%_\\').'%';

        $routes = $this->search->routes($like, $foldLike)
            ->map(fn ($r) => [
                'id' => $r->id,
                'cityId' => $r->city_id,
                'nameAr' => $r->name_ar,
                'nameEn' => $r->name_en,
            ])
            ->values();

        $places = $this->search->places($foldLike)
            ->map(fn ($p) => [
                'id' => $p->id,
                'name' => $p->name,
                'category' => $p->category,
            ])
            ->values();

        $phonebook = $this->search->phonebook($like, $foldLike)
            ->map(fn ($e) => [
                'id' => $e->id,
                'nameAr' => $e->name_ar,
                'nameEn' => $e->name_en,
                'number' => $e->number,
            ])
            ->values();

        $officials = $this->search->officials($like, $foldLike)
            ->map(fn ($o) => [
                'id' => $o->id,
                'nameAr' => $o->name_ar ?: $o->name,
                'nameEn' => $o->name,
                'categoryId' => $o->category_id,
            ])
            ->values();

        $govapps = $this->search->govApps($like, $foldLike)
            ->map(fn ($g) => [
                'id' => $g->id,
                'nameAr' => $g->name_ar ?: $g->name,
                'nameEn' => $g->name,
            ])
            ->values();

        $govtcvs = $this->search->govtCvs($like, $foldLike)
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
            ->values();

        return response()->json([
            'routes' => $routes,
            'places' => $places,
            'phonebook' => $phonebook,
            'officials' => $officials,
            'govapps' => $govapps,
            'govtcvs' => $govtcvs,
        ]);
    }
}
