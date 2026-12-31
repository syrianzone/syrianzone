<?php

use App\Http\Controllers\Admin\GovWebAdminController;
use App\Http\Controllers\Admin\MinistryAdminController;
use App\Http\Controllers\Admin\WildlifeAdminController;
use App\Http\Middleware\AuditAdminWrites;
use App\Http\Middleware\FirstPartyAdminTransport;
use Illuminate\Support\Facades\Route;

// Admin JSON API v1 routes for Wildlife, GovWeb Observatory, and Ministries Hierarchy (ADM-H1).
// Intended to be required at top-level from routes/admin.php.
Route::prefix('v1/admin')
    ->middleware(['auth:sanctum', FirstPartyAdminTransport::class, 'throttle:120,1', AuditAdminWrites::class])
    ->group(function () {
        // Wildlife guide (/admin/wildlife): drafts, review/publish workflow, ordering and deletion.
        Route::prefix('wildlife')
            ->middleware('wildlife_admin')
            ->where(['slug' => '[a-z0-9]+(?:-[a-z0-9]+)*'])
            ->group(function () {
                Route::get('/options', [WildlifeAdminController::class, 'options'])
                    ->middleware('wildlife_admin:any')
                    ->name('api.v1.admin.wildlife.options');
                Route::get('/species', [WildlifeAdminController::class, 'index'])
                    ->middleware('wildlife_admin:any')
                    ->name('api.v1.admin.wildlife.species.index');
                Route::get('/species/{slug}', [WildlifeAdminController::class, 'show'])
                    ->middleware('wildlife_admin:any')
                    ->name('api.v1.admin.wildlife.species.show');
                Route::post('/species', [WildlifeAdminController::class, 'store'])
                    ->middleware('wildlife_admin:wildlife.edit')
                    ->name('api.v1.admin.wildlife.species.store');
                Route::put('/species/{slug}/draft', [WildlifeAdminController::class, 'updateDraft'])
                    ->middleware('wildlife_admin:wildlife.edit')
                    ->name('api.v1.admin.wildlife.species.draft.update');
                Route::delete('/species/{slug}/draft', [WildlifeAdminController::class, 'discardDraft'])
                    ->middleware('wildlife_admin:wildlife.edit')
                    ->name('api.v1.admin.wildlife.species.draft.discard');
                Route::post('/species/{slug}/publish', [WildlifeAdminController::class, 'publish'])
                    ->middleware('wildlife_admin:wildlife.publish')
                    ->name('api.v1.admin.wildlife.species.publish');
                Route::post('/species/{slug}/unpublish', [WildlifeAdminController::class, 'unpublish'])
                    ->middleware('wildlife_admin:wildlife.publish')
                    ->name('api.v1.admin.wildlife.species.unpublish');
                Route::post('/species/{slug}/move', [WildlifeAdminController::class, 'move'])
                    ->middleware('wildlife_admin:wildlife.edit')
                    ->name('api.v1.admin.wildlife.species.move');
                Route::delete('/species/{slug}', [WildlifeAdminController::class, 'destroy'])
                    ->middleware('wildlife_admin:wildlife.delete')
                    ->name('api.v1.admin.wildlife.species.destroy');
            });

        // GovWeb Observatory (/admin/gov-web): tracked sites, manual NANS checks, scan recording, and directory sync.
        Route::prefix('gov-web')
            ->middleware('govweb_admin')
            ->where(['slug' => '[a-z0-9-]+'])
            ->group(function () {
                Route::get('/sites', [GovWebAdminController::class, 'index'])
                    ->middleware('govweb_admin:any')
                    ->name('api.v1.admin.gov-web.sites.index');
                Route::post('/sites', [GovWebAdminController::class, 'upsert'])
                    ->middleware('govweb_admin:govweb.edit')
                    ->name('api.v1.admin.gov-web.sites.upsert');
                Route::post('/sync', [GovWebAdminController::class, 'sync'])
                    ->middleware('govweb_admin:govweb.scan')
                    ->name('api.v1.admin.gov-web.sync');
                Route::get('/sites/{slug}', [GovWebAdminController::class, 'show'])
                    ->middleware('govweb_admin:any')
                    ->name('api.v1.admin.gov-web.sites.show');
                Route::post('/sites/{slug}/audits', [GovWebAdminController::class, 'recordAudit'])
                    ->middleware('govweb_admin:govweb.scan')
                    ->name('api.v1.admin.gov-web.sites.audits.store');
                Route::put('/sites/{slug}/manual-checks', [GovWebAdminController::class, 'updateManualChecks'])
                    ->middleware('govweb_admin:govweb.edit')
                    ->name('api.v1.admin.gov-web.sites.manual-checks.update');
            });

        // Ministries hierarchy (/admin/ministries): leadership tiers and subordinate bodies.
        Route::prefix('ministries')
            ->middleware('govtcvs_admin')
            ->group(function () {
                Route::get('/hierarchy', [MinistryAdminController::class, 'index'])
                    ->middleware('govtcvs_admin:govtcvs.slots')
                    ->name('api.v1.admin.ministries.hierarchy.index');
                Route::post('/bodies', [MinistryAdminController::class, 'saveBody'])
                    ->middleware('govtcvs_admin:govtcvs.slots')
                    ->name('api.v1.admin.ministries.bodies.save');
                Route::delete('/bodies/{bodyId}', [MinistryAdminController::class, 'destroyBody'])
                    ->whereUuid('bodyId')
                    ->middleware('govtcvs_admin:govtcvs.slots')
                    ->name('api.v1.admin.ministries.bodies.destroy');
            });
    });
