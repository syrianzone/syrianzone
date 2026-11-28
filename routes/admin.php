<?php

use App\Http\Controllers\Admin\CrossingAdminController;
use App\Http\Controllers\Admin\HouseAdminController;
use App\Http\Controllers\Admin\SyrianSiteAdminController;
use App\Http\Controllers\DirectorySuggestionAdminController;
use App\Http\Controllers\GovtCvAdminController;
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

        // Government officials' CVs and office movements (السير الذاتية للمسؤولين):
        // officials, tenures, CV entries, sources, office slots and suggestions.
        // The admin pages (/admin/govtcvs*) stay in routes/web.php.
        Route::prefix('govtcvs')->middleware('govtcvs_admin')->group(function () {
            Route::get('/options', [GovtCvAdminController::class, 'options'])
                ->middleware('govtcvs_admin:any')
                ->name('api.v1.admin.govtcvs.options');
            Route::get('/officials', [GovtCvAdminController::class, 'listOfficials'])
                ->middleware('govtcvs_admin:any')
                ->name('api.v1.admin.govtcvs.officials.index');
            Route::get('/officials/{id}', [GovtCvAdminController::class, 'getOfficial'])
                ->whereUuid('id')->middleware('govtcvs_admin:any')
                ->name('api.v1.admin.govtcvs.officials.show');
            Route::post('/officials', [GovtCvAdminController::class, 'storeOfficial'])
                ->middleware('govtcvs_admin:govtcvs.create')
                ->name('api.v1.admin.govtcvs.officials.store');
            Route::put('/officials/{id}', [GovtCvAdminController::class, 'updateOfficial'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.officials.update');
            Route::delete('/officials/{id}', [GovtCvAdminController::class, 'destroyOfficial'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.delete')
                ->name('api.v1.admin.govtcvs.officials.destroy');
            Route::patch('/officials/{id}/publish', [GovtCvAdminController::class, 'publishOfficial'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.publish')
                ->name('api.v1.admin.govtcvs.officials.publish');
            Route::patch('/officials/{id}/archive', [GovtCvAdminController::class, 'archiveOfficial'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.publish')
                ->name('api.v1.admin.govtcvs.officials.archive');
            Route::post('/officials/{id}/portrait', [GovtCvAdminController::class, 'uploadPortrait'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.officials.portrait');

            Route::post('/officials/{id}/tenures', [GovtCvAdminController::class, 'storeTenure'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.tenures.store');
            Route::put('/tenures/{tenureId}', [GovtCvAdminController::class, 'updateTenure'])
                ->whereUuid('tenureId')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.tenures.update');
            Route::delete('/tenures/{tenureId}', [GovtCvAdminController::class, 'destroyTenure'])
                ->whereUuid('tenureId')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.tenures.destroy');

            Route::post('/officials/{id}/cv-entries', [GovtCvAdminController::class, 'storeCvEntry'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.cv-entries.store');
            Route::put('/cv-entries/{entryId}', [GovtCvAdminController::class, 'updateCvEntry'])
                ->whereUuid('entryId')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.cv-entries.update');
            Route::delete('/cv-entries/{entryId}', [GovtCvAdminController::class, 'destroyCvEntry'])
                ->whereUuid('entryId')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.cv-entries.destroy');
            Route::post('/officials/{id}/cv-entries/reorder', [GovtCvAdminController::class, 'reorderCvEntries'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.cv-entries.reorder');

            Route::post('/officials/{id}/evidence', [GovtCvAdminController::class, 'storeEvidence'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.evidence.store');
            Route::delete('/evidence/{evidenceId}', [GovtCvAdminController::class, 'destroyEvidence'])
                ->whereUuid('evidenceId')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.evidence.destroy');

            Route::get('/slots', [GovtCvAdminController::class, 'listSlots'])
                ->middleware('govtcvs_admin:any')
                ->name('api.v1.admin.govtcvs.slots.index');
            Route::post('/slots', [GovtCvAdminController::class, 'storeSlot'])
                ->middleware('govtcvs_admin:govtcvs.slots')
                ->name('api.v1.admin.govtcvs.slots.store');
            Route::put('/slots/{id}', [GovtCvAdminController::class, 'updateSlot'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.slots')
                ->name('api.v1.admin.govtcvs.slots.update');
            Route::delete('/slots/{id}', [GovtCvAdminController::class, 'destroySlot'])
                ->whereUuid('id')->middleware('govtcvs_admin:govtcvs.slots')
                ->name('api.v1.admin.govtcvs.slots.destroy');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'govtcvs')
                ->middleware('govtcvs_admin:any')
                ->name('api.v1.admin.govtcvs.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'govtcvs')
                ->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'govtcvs')
                ->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.suggestions.dismiss');
        });
    });
