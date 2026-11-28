<?php

use App\Http\Controllers\Admin\CrossingAdminController;
use App\Http\Controllers\Admin\HouseAdminController;
use App\Http\Controllers\Admin\SyrianSiteAdminController;
use App\Http\Middleware\AuditAdminWrites;
use App\Http\Middleware\FirstPartyAdminTransport;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Admin JSON API (/api/v1/admin/*)
|--------------------------------------------------------------------------
|
| Required from routes/api.php, so it runs in the `api` middleware group
| rather than `web`:
|
|   - a first-party Bearer token (the mobile app) writes without CSRF;
|   - the browser admin pages still authenticate with their session, and
|     Sanctum's stateful check (statefulApi) still enforces CSRF for them.
|
| FirstPartyAdminTransport refuses agent tokens (they use /mcp) and banned
| owners, and marks every answer no-store.
|
| AuditAdminWrites records every successful write in admin_audit_events: who,
| over a session or which Bearer token, the route, its parameters and the
| redacted input.
|
| Module admin routes move here from routes/web.php one module at a time
| (docs/architecture/api-platform-plan.md, Phase 2).
|
*/

Route::prefix('v1/admin')
    ->middleware(['auth:sanctum', FirstPartyAdminTransport::class, 'throttle:120,1', AuditAdminWrites::class])
    ->group(function () {
        // Civic datasets: Crossings, Syrian Sites and House Members 2026.
        Route::middleware('superadmin')->group(function () {
            Route::prefix('crossings')->group(function () {
                Route::get('/', [CrossingAdminController::class, 'index'])
                    ->name('api.v1.admin.crossings.index');
                Route::post('/', [CrossingAdminController::class, 'store'])
                    ->name('api.v1.admin.crossings.store');
                Route::put('/{id}', [CrossingAdminController::class, 'update'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.crossings.update');
                Route::patch('/{id}', [CrossingAdminController::class, 'update'])
                    ->whereNumber('id');
                Route::delete('/{id}', [CrossingAdminController::class, 'destroy'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.crossings.destroy');
            });

            Route::prefix('sites')->group(function () {
                Route::get('/', [SyrianSiteAdminController::class, 'index'])
                    ->name('api.v1.admin.sites.index');
                Route::post('/', [SyrianSiteAdminController::class, 'store'])
                    ->name('api.v1.admin.sites.store');
                Route::put('/{id}', [SyrianSiteAdminController::class, 'update'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.sites.update');
                Route::patch('/{id}', [SyrianSiteAdminController::class, 'update'])
                    ->whereNumber('id');
                Route::delete('/{id}', [SyrianSiteAdminController::class, 'destroy'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.sites.destroy');
            });

            Route::prefix('house/members')->group(function () {
                Route::get('/', [HouseAdminController::class, 'index'])
                    ->name('api.v1.admin.house.members.index');
                Route::post('/', [HouseAdminController::class, 'store'])
                    ->name('api.v1.admin.house.members.store');
                Route::put('/{id}', [HouseAdminController::class, 'update'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.house.members.update');
                Route::patch('/{id}', [HouseAdminController::class, 'update'])
                    ->whereNumber('id');
                Route::delete('/{id}', [HouseAdminController::class, 'destroy'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.house.members.destroy');
            });
        });
    });
