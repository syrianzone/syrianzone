<?php

use App\Models\Place;
use App\Services\Places\PlaceGovernorates;
use Illuminate\Support\Facades\Cache;

test('GET /mishwar passes initial approved places and indexable governorate hub links', function () {
    PlaceGovernorates::forget();

    // 3 approved places in Hama (meets default min_governorate_places = 3)
    $hama1 = Place::factory()->approved()->create([
        'name' => 'نواعير حماة',
        'category' => 'historical',
        'lat' => 35.1318,
        'lng' => 36.7578,
    ]);
    $hama2 = Place::factory()->approved()->create([
        'name' => 'قلعة حماة',
        'category' => 'historical',
        'lat' => 35.1350,
        'lng' => 36.7500,
    ]);
    $hama3 = Place::factory()->approved()->create([
        'name' => 'حديقة أم الحسن',
        'category' => 'natural',
        'lat' => 35.1330,
        'lng' => 36.7550,
    ]);

    // 1 approved place in Aleppo (below threshold -> included in initialPlaces, excluded from governorateHubs)
    $aleppo = Place::factory()->approved()->create([
        'name' => 'قلعة حلب',
        'category' => 'historical',
        'lat' => 36.1992,
        'lng' => 37.1626,
    ]);

    // 1 pending place in Hama (must not appear in initialPlaces or hub counts)
    Place::factory()->create([
        'name' => 'مكان بانتظار الموافقة',
        'status' => 'pending',
        'lat' => 35.1320,
        'lng' => 36.7560,
    ]);

    PlaceGovernorates::forget();

    $this->get('/mishwar')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Places/Index')
            ->missing('initialBounds')
            ->where('initialPlaces.current_page', 1)
            ->where('initialPlaces.last_page', 1)
            ->where('initialPlaces.total', 4)
            ->has('initialPlaces.data', 4)
            ->where('initialPlaces.data', function ($items) use ($hama1, $hama2, $hama3, $aleppo) {
                $urls = collect($items)->pluck('url')->all();
                $names = collect($items)->pluck('name')->all();

                return in_array($hama1->publicPath(), $urls, true)
                    && in_array($hama2->publicPath(), $urls, true)
                    && in_array($hama3->publicPath(), $urls, true)
                    && in_array($aleppo->publicPath(), $urls, true)
                    && ! in_array('مكان بانتظار الموافقة', $names, true);
            })
            ->has('governorateHubs', 1)
            ->where('governorateHubs.0', [
                'id' => 'hama',
                'name_ar' => 'حماة',
                'count' => 3,
                'url' => '/mishwar/hama',
            ])
        );
});
