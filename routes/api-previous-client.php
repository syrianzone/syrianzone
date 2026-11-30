<?php

use App\Http\Controllers\Api\PopulationAtlasController;
use App\Http\Controllers\Api\V1\GlobalSearchController;
use App\Http\Controllers\Api\V1\PoiSearchController;
use App\Http\Controllers\Api\V1\TransitController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\TransitStudioController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| The previous web release's API paths (one release only)
|--------------------------------------------------------------------------
| Phase 3 moved the web client to one canonical /api/v1 path per endpoint.
| Pages opened before that deploy keep calling these older paths until they
| reload (ADR-0003), and shipped mobile builds call the Studio and account
| paths, so each answers once more, exactly as before (same
| controller, same throttles), marked with `previous_client`, which adds a
| `Deprecation` header. Unnamed, so they stay out of the spec. Delete this
| file, its require in routes/api.php and the `previous_client` blocks in
| routes/admin.php and routes/web.php in the next release.
*/

Route::middleware('previous_client')->group(function () {
    Route::prefix('v1')->group(function () {
        // Shipped mobile builds refresh the account here (null for a guest).
        Route::get('/auth/user', [AuthController::class, 'user'])
            ->middleware(['api_user', 'throttle:60,1']);

        Route::middleware('throttle:60,1')->group(function () {
            Route::get('/cities', [TransitController::class, 'getCities']);
            Route::get('/cities/{id}/routes', [TransitController::class, 'getRoutes']);
            Route::get('/cities/{id}/map-data', [TransitController::class, 'getMapData']);
            Route::get('/stops/nearby', [TransitController::class, 'getNearbyStops']);
            Route::get('/search', [TransitController::class, 'search']);
            Route::get('/geo/poi', [PoiSearchController::class, 'search']);
            Route::get('/global-search', [GlobalSearchController::class, 'search']);
        });

        Route::post('/studio/routes', [TransitStudioController::class, 'store'])
            ->middleware(['api_user', 'throttle:studio-submit']);
        Route::middleware('auth:sanctum')->group(function () {
            Route::get('/studio/routes', [TransitStudioController::class, 'index'])->middleware('throttle:60,1');
            Route::get('/studio/routes/{id}', [TransitStudioController::class, 'show']);
            Route::put('/studio/routes/{id}', [TransitStudioController::class, 'update'])->middleware('throttle:60,1');
            Route::delete('/studio/routes/{id}', [TransitStudioController::class, 'destroy'])->middleware('throttle:10,1');
            Route::get('/studio/routes/{id}/from-route', [TransitStudioController::class, 'showForEdit']);
        });
    });

    Route::middleware('throttle:60,1')->group(function () {
        Route::get('/population/master', [PopulationAtlasController::class, 'getData']);
        Route::get('/population/env-report', [PopulationAtlasController::class, 'getEnvironmentalDetails']);
    });
});
