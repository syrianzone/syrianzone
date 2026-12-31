<?php

use App\Http\Controllers\AbroadAdminController;
use App\Http\Controllers\Admin\CodexAdminController;
use App\Http\Controllers\Admin\CrossingAdminController;
use App\Http\Controllers\Admin\DirectoryParityAdminController;
use App\Http\Controllers\Admin\HouseAdminController;
use App\Http\Controllers\Admin\NewsMapAdminController;
use App\Http\Controllers\Admin\SyrianSiteAdminController;
use App\Http\Controllers\Admin\UsersAdminController;
use App\Http\Controllers\ApiTokenAdminController;
use App\Http\Controllers\AssetUploadController;
use App\Http\Controllers\CandidateController;
use App\Http\Controllers\CandidateGroupController;
use App\Http\Controllers\CompassAdminController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DirectorySuggestionAdminController;
use App\Http\Controllers\GovAppsAdminController;
use App\Http\Controllers\GovtCvAdminController;
use App\Http\Controllers\GuessWhoAdminController;
use App\Http\Controllers\IncomingSuggestionsAdminController;
use App\Http\Controllers\JobsAdminController;
use App\Http\Controllers\MartyrsAdminController;
use App\Http\Controllers\PhonebookAdminController;
use App\Http\Controllers\PlaceAdminController;
use App\Http\Controllers\PlaceEditSuggestionController;
use App\Http\Controllers\PlaceReportController;
use App\Http\Controllers\PollController;
use App\Http\Controllers\PromisesAdminController;
use App\Http\Controllers\Recipes\RecipeAdminApiController;
use App\Http\Controllers\Recipes\RecipeAiAdminController;
use App\Http\Controllers\SiteNavigationAdminController;
use App\Http\Controllers\SitePopupAdminController;
use App\Http\Controllers\SyOfficialAdminController;
use App\Http\Controllers\TransitAdminController;
use App\Http\Controllers\TransitImportController;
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
|   - the browser admin pages authenticate with their session, and Sanctum's
|     stateful check (statefulApi) enforces CSRF for them.
|
| FirstPartyAdminTransport refuses every Bearer token (mobile tokens until an
| app admin feature exists; agent tokens use /mcp) and banned owners, and
| marks every answer no-store.
|
| AuditAdminWrites records every successful write in admin_audit_events: who,
| the route, its parameters and the redacted input.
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
            Route::put('news-stories/{story}', [NewsMapAdminController::class, 'update'])
                ->whereNumber('story')
                ->name('api.v1.admin.news-stories.update');

            Route::prefix('crossings')->group(function () {
                Route::get('/', [CrossingAdminController::class, 'index'])
                    ->name('api.v1.admin.crossings.index');
                Route::post('/', [CrossingAdminController::class, 'store'])
                    ->name('api.v1.admin.crossings.store');
                Route::put('/{id}', [CrossingAdminController::class, 'update'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.crossings.update');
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
                Route::delete('/{id}', [SyrianSiteAdminController::class, 'destroy'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.sites.destroy');

                Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                    ->defaults('module', 'sites')
                    ->name('api.v1.admin.sites.suggestions.index');
                Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                    ->whereNumber('id')->defaults('module', 'sites')
                    ->name('api.v1.admin.sites.suggestions.accept');
                Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                    ->whereNumber('id')->defaults('module', 'sites')
                    ->name('api.v1.admin.sites.suggestions.dismiss');
            });

            Route::prefix('house/members')->group(function () {
                Route::get('/', [HouseAdminController::class, 'index'])
                    ->name('api.v1.admin.house.members.index');
                Route::post('/', [HouseAdminController::class, 'store'])
                    ->name('api.v1.admin.house.members.store');
                Route::put('/{id}', [HouseAdminController::class, 'update'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.house.members.update');
                Route::delete('/{id}', [HouseAdminController::class, 'destroy'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.house.members.destroy');
            });

            Route::prefix('directories')->group(function () {
                Route::get('/host-lookup', [DirectoryParityAdminController::class, 'hostLookup'])
                    ->name('api.v1.admin.directories.host-lookup');
                Route::get('/parity-audit', [DirectoryParityAdminController::class, 'parityAudit'])
                    ->name('api.v1.admin.directories.parity-audit');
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
            Route::put('/evidence/{evidenceId}', [GovtCvAdminController::class, 'updateEvidence'])
                ->whereUuid('evidenceId')->middleware('govtcvs_admin:govtcvs.edit')
                ->name('api.v1.admin.govtcvs.evidence.update');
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

        // Community places (مشوار): moderation, edits, photos and reports.
        // The admin page (/admin/places) stays in routes/web.php. The module
        // keeps its own 60-per-minute limit inside the group's 120; the prefix
        // gives it its own counter, since two unprefixed numeric throttles
        // share one key and would count every request twice.
        Route::middleware(['places_admin', 'throttle:60,1,places-admin'])->group(function () {
            Route::get('/places', [PlaceAdminController::class, 'index'])
                ->middleware('places_admin:any')
                ->name('api.v1.admin.places.index');
            Route::get('/places/audit', [PlaceAdminController::class, 'audit'])
                ->middleware('places_admin:places.review')
                ->name('api.v1.admin.places.audit');
            Route::post('/places/merge', [PlaceAdminController::class, 'merge'])
                ->middleware('places_admin:places.delete')
                ->name('api.v1.admin.places.merge');
            Route::post('/places/{id}/approve', [PlaceAdminController::class, 'approve'])->whereNumber('id')
                ->middleware('places_admin:places.approve')
                ->name('api.v1.admin.places.approve');
            Route::post('/places/{id}/reject', [PlaceAdminController::class, 'reject'])->whereNumber('id')
                ->middleware('places_admin:places.approve')
                ->name('api.v1.admin.places.reject');
            Route::patch('/places/{id}', [PlaceAdminController::class, 'update'])->whereNumber('id')
                ->middleware('places_admin:places.edit')
                ->name('api.v1.admin.places.update');
            Route::delete('/places/{id}', [PlaceAdminController::class, 'destroy'])->whereNumber('id')
                ->middleware('places_admin:places.delete')
                ->name('api.v1.admin.places.destroy');
            // Adding a photo creates content on someone else's submission, so it
            // is an edit of the place, not a photo-moderation action. Rotating,
            // replacing and deleting operate on photos that already exist, which
            // is what places.moderate_photos covers.
            Route::post('/places/{id}/photos', [PlaceAdminController::class, 'addPhoto'])->whereNumber('id')
                ->middleware('places_admin:places.edit')
                ->name('api.v1.admin.places.photos.store');
            Route::post('/place-photos/{id}/rotate', [PlaceAdminController::class, 'rotatePhoto'])->whereNumber('id')
                ->middleware('places_admin:places.moderate_photos')
                ->name('api.v1.admin.place-photos.rotate');
            Route::post('/place-photos/{id}/replace', [PlaceAdminController::class, 'replacePhoto'])->whereNumber('id')
                ->middleware('places_admin:places.moderate_photos')
                ->name('api.v1.admin.place-photos.replace');
            Route::delete('/place-photos/{id}', [PlaceAdminController::class, 'deletePhoto'])->whereNumber('id')
                ->middleware('places_admin:places.moderate_photos')
                ->name('api.v1.admin.place-photos.destroy');
            Route::get('/place-reports', [PlaceReportController::class, 'index'])
                ->middleware('places_admin:places.review')
                ->name('api.v1.admin.place-reports.index');
            // Upholding a report unpublishes the place, which is an approval decision.
            Route::post('/place-reports/{id}/resolve', [PlaceReportController::class, 'resolve'])->whereNumber('id')
                ->middleware('places_admin:places.approve')
                ->name('api.v1.admin.place-reports.resolve');
            Route::get('/place-edit-suggestions', [PlaceEditSuggestionController::class, 'index'])
                ->middleware('places_admin:places.review')
                ->name('api.v1.admin.place-edit-suggestions.index');
            Route::post('/place-edit-suggestions/{id}/approve', [PlaceEditSuggestionController::class, 'approve'])->whereNumber('id')
                ->middleware('places_admin:places.edit')
                ->name('api.v1.admin.place-edit-suggestions.approve');
            Route::post('/place-edit-suggestions/{id}/reject', [PlaceEditSuggestionController::class, 'reject'])->whereNumber('id')
                ->middleware('places_admin:places.review')
                ->name('api.v1.admin.place-edit-suggestions.reject');
        });

        // Transit (المواصلات): route drafts, published routes, their stops
        // and geometry, and the import tool. The admin pages (/admin/transit,
        // /transit/admin) stay in routes/web.php. Writes outside a moderator's
        // governorate scope are refused by the controller.
        Route::middleware('transit_admin')->group(function () {
            Route::get('/route-drafts', [TransitAdminController::class, 'index'])
                ->middleware('transit_admin:transit.review_drafts')
                ->name('api.v1.admin.transit.drafts.index');
            Route::post('/route-drafts/{id}/approve', [TransitAdminController::class, 'approve'])
                ->middleware('transit_admin:transit.approve')
                ->name('api.v1.admin.transit.drafts.approve');
            Route::post('/route-drafts/{id}/reject', [TransitAdminController::class, 'reject'])
                ->middleware('transit_admin:transit.reject')
                ->name('api.v1.admin.transit.drafts.reject');

            Route::get('/routes', [TransitAdminController::class, 'getPublishedRoutes'])
                ->middleware('transit_admin:any')
                ->name('api.v1.admin.transit.routes.index');
            Route::get('/routes/logs', [TransitAdminController::class, 'getLogs'])
                ->middleware('transit_admin:any')
                ->name('api.v1.admin.transit.routes.logs');
            Route::get('/routes/{id}/geojson', [TransitAdminController::class, 'getRouteGeoJson'])
                ->middleware('transit_admin:any')
                ->name('api.v1.admin.transit.routes.geojson');
            Route::patch('/routes/{id}/status', [TransitAdminController::class, 'updateRouteStatus'])
                ->middleware('transit_admin:transit.edit_routes')
                ->name('api.v1.admin.transit.routes.status');
            Route::put('/routes/{id}', [TransitAdminController::class, 'updateRoute'])
                ->middleware('transit_admin:transit.edit_routes')
                ->name('api.v1.admin.transit.routes.update');
            Route::delete('/routes/{id}', [TransitAdminController::class, 'destroy'])
                ->middleware('transit_admin:transit.delete_routes')
                ->name('api.v1.admin.transit.routes.destroy');
            Route::post('/routes/{id}/move', [TransitAdminController::class, 'moveRoute'])
                ->middleware('transit_admin:transit.edit_routes')
                ->name('api.v1.admin.transit.routes.move');
            Route::post('/routes/combine', [TransitAdminController::class, 'combineRoutes'])
                ->middleware('transit_admin:transit.edit_routes')
                ->name('api.v1.admin.transit.routes.combine');
            Route::post('/routes/split', [TransitAdminController::class, 'splitRoute'])
                ->middleware('transit_admin:transit.edit_routes')
                ->name('api.v1.admin.transit.routes.split');
            Route::get('/routes/{id}/stops', [TransitAdminController::class, 'getRouteStops'])
                ->middleware('transit_admin:any')
                ->name('api.v1.admin.transit.routes.stops');
            // Preview responses are cached per-mid for an hour, so repeated
            // reviews are cheap: allow an admin-friendly rate instead of
            // blocking legitimate retry loops with 429s. The prefix gives the
            // limit its own counter, apart from the group's.
            Route::post('/routes/import-preview', [TransitImportController::class, 'preview'])
                ->middleware(['transit_admin:transit.review_drafts', 'throttle:30,1,transit-import'])
                ->name('api.v1.admin.transit.import.preview');
            Route::post('/routes/import-publish', [TransitImportController::class, 'publish'])
                ->middleware(['transit_admin:transit.edit_routes', 'throttle:30,1,transit-import'])
                ->name('api.v1.admin.transit.import.publish');
        });

        // Promises tracker (عداد الوعود): promises, review queue, speakers,
        // sectors, verdicts and reschedules. The admin pages (/admin/promises*)
        // stay in routes/web.php.
        Route::prefix('promises')->middleware('promises_admin')->group(function () {
            Route::get('/speakers/search', [PromisesAdminController::class, 'searchSpeakers'])
                ->middleware('promises_admin:any')
                ->name('api.v1.admin.promises.speakers.search');
            Route::post('/upload-image', [PromisesAdminController::class, 'uploadImage'])
                ->middleware('promises_admin:promises.edit')
                ->name('api.v1.admin.promises.upload-image');
            Route::post('/speakers/upload-image', [PromisesAdminController::class, 'uploadImage'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.speakers.upload-image');

            Route::post('/', [PromisesAdminController::class, 'store'])
                ->middleware('promises_admin:promises.create')
                ->name('api.v1.admin.promises.store');
            Route::put('/{id}', [PromisesAdminController::class, 'update'])
                ->whereUuid('id')->middleware('promises_admin:promises.edit')
                ->name('api.v1.admin.promises.update');
            Route::delete('/{id}', [PromisesAdminController::class, 'destroy'])
                ->whereUuid('id')->middleware('promises_admin:promises.delete')
                ->name('api.v1.admin.promises.destroy');
            Route::post('/{id}/status', [PromisesAdminController::class, 'changeStatus'])
                ->whereUuid('id')->middleware('promises_admin:promises.rule')
                ->name('api.v1.admin.promises.status');
            Route::delete('/{id}/status/{updateId}', [PromisesAdminController::class, 'undoStatusChange'])
                ->whereUuid('id')->whereNumber('updateId')->middleware('promises_admin:promises.rule')
                ->name('api.v1.admin.promises.status.undo');
            Route::post('/{promise}/reschedule', [PromisesAdminController::class, 'reschedule'])
                ->whereUuid('promise')
                ->middleware('promises_admin:promises.rule')
                ->name('api.v1.admin.promises.reschedule');
            Route::post('/{id}/updates', [PromisesAdminController::class, 'addUpdate'])
                ->whereUuid('id')->middleware('promises_admin:promises.edit')
                ->name('api.v1.admin.promises.updates.store');
            Route::delete('/{id}/updates/{updateId}', [PromisesAdminController::class, 'removeUpdate'])
                ->whereUuid('id')->whereNumber('updateId')->middleware('promises_admin:promises.edit')
                ->name('api.v1.admin.promises.updates.destroy');
            Route::post('/{id}/publish', [PromisesAdminController::class, 'publish'])
                ->whereUuid('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.publish');
            Route::post('/{id}/unpublish', [PromisesAdminController::class, 'unpublish'])
                ->whereUuid('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.unpublish');
            Route::post('/{id}/reject', [PromisesAdminController::class, 'reject'])
                ->whereUuid('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.reject');

            Route::post('/speakers', [PromisesAdminController::class, 'storeSpeaker'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.speakers.store');
            Route::put('/speakers/{id}', [PromisesAdminController::class, 'updateSpeaker'])
                ->whereUuid('id')->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.speakers.update');
            Route::delete('/speakers/{id}', [PromisesAdminController::class, 'destroySpeaker'])
                ->whereUuid('id')->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.speakers.destroy');
            Route::post('/speakers/{id}/approve', [PromisesAdminController::class, 'approveSpeaker'])
                ->whereUuid('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.speakers.approve');
            Route::post('/speakers/{id}/reject', [PromisesAdminController::class, 'rejectSpeaker'])
                ->whereUuid('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.speakers.reject');

            Route::post('/reports/{id}/accept', [PromisesAdminController::class, 'acceptReport'])
                ->whereNumber('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.reports.accept');
            Route::post('/reports/{id}/dismiss', [PromisesAdminController::class, 'dismissReport'])
                ->whereNumber('id')->middleware('promises_admin:promises.review')
                ->name('api.v1.admin.promises.reports.dismiss');

            Route::post('/sectors', [PromisesAdminController::class, 'storeSector'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.sectors.store');
            Route::post('/sectors/reorder', [PromisesAdminController::class, 'reorderSectors'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.sectors.reorder');
            Route::put('/sectors/{id}', [PromisesAdminController::class, 'updateSector'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.sectors.update');
            Route::patch('/sectors/{id}/toggle', [PromisesAdminController::class, 'toggleSector'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.sectors.toggle');
            Route::delete('/sectors/{id}', [PromisesAdminController::class, 'destroySector'])
                ->middleware('promises_admin:promises.speakers')
                ->name('api.v1.admin.promises.sectors.destroy');
        });

        // The former Inertia-form admin areas: SyOfficial, GovApps, Phonebook,
        // Guess Who and the site settings (popup, navigation).
        Route::prefix('guesswho')->middleware('guesswho_admin')->group(function () {
            Route::post('/categories', [GuessWhoAdminController::class, 'storeCategory'])
                ->middleware('guesswho_admin:guesswho.manage')
                ->name('api.v1.admin.guesswho.categories.store');
            Route::put('/categories/{id}', [GuessWhoAdminController::class, 'updateCategory'])
                ->whereNumber('id')
                ->middleware('guesswho_admin:guesswho.manage')
                ->name('api.v1.admin.guesswho.categories.update');
            Route::delete('/categories/{id}', [GuessWhoAdminController::class, 'destroyCategory'])
                ->whereNumber('id')
                ->middleware('guesswho_admin:guesswho.manage')
                ->name('api.v1.admin.guesswho.categories.destroy');

            Route::post('/characters', [GuessWhoAdminController::class, 'storeCharacter'])
                ->middleware('guesswho_admin:guesswho.manage')
                ->name('api.v1.admin.guesswho.characters.store');
            Route::put('/characters/{id}', [GuessWhoAdminController::class, 'updateCharacter'])
                ->whereNumber('id')
                ->middleware('guesswho_admin:guesswho.manage')
                ->name('api.v1.admin.guesswho.characters.update');
            Route::delete('/characters/{id}', [GuessWhoAdminController::class, 'destroyCharacter'])
                ->whereNumber('id')
                ->middleware('guesswho_admin:guesswho.manage')
                ->name('api.v1.admin.guesswho.characters.destroy');
        });

        Route::prefix('syofficial')->middleware('syofficial_admin')->where(['id' => '[^/]{1,255}'])->group(function () {
            Route::post('/categories', [SyOfficialAdminController::class, 'storeCategory'])
                ->middleware('syofficial_admin:syofficial.create')
                ->name('api.v1.admin.syofficial.categories.store');
            Route::post('/categories/reorder', [SyOfficialAdminController::class, 'reorderCategories'])
                ->middleware('syofficial_admin:syofficial.reorder')
                ->name('api.v1.admin.syofficial.categories.reorder');
            Route::put('/categories/{id}', [SyOfficialAdminController::class, 'updateCategory'])
                ->middleware('syofficial_admin:syofficial.edit')
                ->name('api.v1.admin.syofficial.categories.update');
            Route::patch('/categories/{id}/toggle', [SyOfficialAdminController::class, 'toggleCategory'])
                ->middleware('syofficial_admin:syofficial.toggle')
                ->name('api.v1.admin.syofficial.categories.toggle');
            // Cascades to every entity in the category, so it is gated on delete
            // alone and not on any of the other four.
            Route::delete('/categories/{id}', [SyOfficialAdminController::class, 'destroyCategory'])
                ->middleware('syofficial_admin:syofficial.delete')
                ->name('api.v1.admin.syofficial.categories.destroy');

            Route::post('/entities', [SyOfficialAdminController::class, 'storeEntity'])
                ->middleware('syofficial_admin:syofficial.create')
                ->name('api.v1.admin.syofficial.entities.store');
            // Before {id}: a static segment must not be swallowed by the update
            // route, which is what made this unreachable.
            Route::post('/entities/reorder', [SyOfficialAdminController::class, 'reorderEntities'])
                ->middleware('syofficial_admin:syofficial.reorder')
                ->name('api.v1.admin.syofficial.entities.reorder');
            Route::put('/entities/{id}', [SyOfficialAdminController::class, 'updateEntity'])
                ->middleware('syofficial_admin:syofficial.edit')
                ->name('api.v1.admin.syofficial.entities.update');
            Route::patch('/entities/{id}/toggle', [SyOfficialAdminController::class, 'toggleEntity'])
                ->middleware('syofficial_admin:syofficial.toggle')
                ->name('api.v1.admin.syofficial.entities.toggle');
            Route::delete('/entities/{id}', [SyOfficialAdminController::class, 'destroyEntity'])
                ->middleware('syofficial_admin:syofficial.delete')
                ->name('api.v1.admin.syofficial.entities.destroy');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'syofficial')
                ->middleware('syofficial_admin:any')
                ->name('api.v1.admin.syofficial.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'syofficial')
                ->middleware('syofficial_admin:syofficial.edit')
                ->name('api.v1.admin.syofficial.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'syofficial')
                ->middleware('syofficial_admin:syofficial.edit')
                ->name('api.v1.admin.syofficial.suggestions.dismiss');
        });

        Route::prefix('govapps')->middleware('govapps_admin')->where(['id' => '[^/]{1,255}'])->group(function () {
            Route::post('/', [GovAppsAdminController::class, 'store'])
                ->middleware('govapps_admin:govapps.create')
                ->name('api.v1.admin.govapps.store');
            Route::post('/reorder', [GovAppsAdminController::class, 'reorder'])
                ->middleware('govapps_admin:govapps.reorder')
                ->name('api.v1.admin.govapps.reorder');
            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'govapps')
                ->middleware('govapps_admin:any')
                ->name('api.v1.admin.govapps.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'govapps')
                ->middleware('govapps_admin:govapps.edit')
                ->name('api.v1.admin.govapps.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'govapps')
                ->middleware('govapps_admin:govapps.edit')
                ->name('api.v1.admin.govapps.suggestions.dismiss');
            Route::put('/{id}', [GovAppsAdminController::class, 'update'])
                ->middleware('govapps_admin:govapps.edit')
                ->name('api.v1.admin.govapps.update');
            Route::patch('/{id}/toggle', [GovAppsAdminController::class, 'toggle'])
                ->middleware('govapps_admin:govapps.toggle')
                ->name('api.v1.admin.govapps.toggle');
            Route::post('/{id}/restore', [GovAppsAdminController::class, 'restore'])
                ->middleware('govapps_admin:govapps.delete')
                ->name('api.v1.admin.govapps.restore');
            Route::delete('/{id}', [GovAppsAdminController::class, 'destroy'])
                ->middleware('govapps_admin:govapps.delete')
                ->name('api.v1.admin.govapps.destroy');
        });

        Route::prefix('phonebook')->middleware('phonebook_admin')->where(['id' => '[^/]{1,128}'])->group(function () {
            Route::post('/categories', [PhonebookAdminController::class, 'storeCategory'])
                ->middleware('phonebook_admin:phonebook.create')
                ->name('api.v1.admin.phonebook.categories.store');
            Route::post('/categories/reorder', [PhonebookAdminController::class, 'reorderCategories'])
                ->middleware('phonebook_admin:phonebook.reorder')
                ->name('api.v1.admin.phonebook.categories.reorder');
            Route::put('/categories/{id}', [PhonebookAdminController::class, 'updateCategory'])
                ->middleware('phonebook_admin:phonebook.edit')
                ->name('api.v1.admin.phonebook.categories.update');
            Route::patch('/categories/{id}/toggle', [PhonebookAdminController::class, 'toggleCategoryActive'])
                ->middleware('phonebook_admin:phonebook.toggle')
                ->name('api.v1.admin.phonebook.categories.toggle');
            Route::delete('/categories/{id}', [PhonebookAdminController::class, 'destroyCategory'])
                ->middleware('phonebook_admin:phonebook.delete')
                ->name('api.v1.admin.phonebook.categories.destroy');

            Route::post('/entries', [PhonebookAdminController::class, 'storeEntry'])
                ->middleware('phonebook_admin:phonebook.create')
                ->name('api.v1.admin.phonebook.entries.store');
            // Before {id}: a static segment must not be swallowed by the
            // update route, which is what made this unreachable.
            Route::post('/entries/reorder', [PhonebookAdminController::class, 'reorderEntries'])
                ->middleware('phonebook_admin:phonebook.reorder')
                ->name('api.v1.admin.phonebook.entries.reorder');
            Route::put('/entries/{id}', [PhonebookAdminController::class, 'updateEntry'])
                ->middleware('phonebook_admin:phonebook.edit')
                ->name('api.v1.admin.phonebook.entries.update');
            Route::patch('/entries/{id}/toggle', [PhonebookAdminController::class, 'toggleEntryActive'])
                ->middleware('phonebook_admin:phonebook.toggle')
                ->name('api.v1.admin.phonebook.entries.toggle');
            Route::delete('/entries/{id}', [PhonebookAdminController::class, 'destroyEntry'])
                ->middleware('phonebook_admin:phonebook.delete')
                ->name('api.v1.admin.phonebook.entries.destroy');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'phonebook')
                ->middleware('phonebook_admin:any')
                ->name('api.v1.admin.phonebook.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'phonebook')
                ->middleware('phonebook_admin:phonebook.edit')
                ->name('api.v1.admin.phonebook.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'phonebook')
                ->middleware('phonebook_admin:phonebook.edit')
                ->name('api.v1.admin.phonebook.suggestions.dismiss');
        });

        Route::prefix('abroad')->middleware('abroad_admin')->where(['slug' => '[a-z0-9-]+'])->group(function () {
            Route::post('/countries', [AbroadAdminController::class, 'storeCountry'])
                ->middleware('abroad_admin:abroad.create')
                ->name('api.v1.admin.abroad.countries.store');
            Route::post('/resources', [AbroadAdminController::class, 'storeResource'])
                ->middleware('abroad_admin:abroad.create')
                ->name('api.v1.admin.abroad.resources.store');
            Route::put('/resources/{slug}', [AbroadAdminController::class, 'updateResource'])
                ->middleware('abroad_admin:abroad.edit')
                ->name('api.v1.admin.abroad.resources.update');
            Route::patch('/resources/{slug}/toggle', [AbroadAdminController::class, 'toggleResource'])
                ->middleware('abroad_admin:abroad.toggle')
                ->name('api.v1.admin.abroad.resources.toggle');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'abroad')
                ->middleware('abroad_admin:any')
                ->name('api.v1.admin.abroad.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'abroad')
                ->middleware('abroad_admin:abroad.edit')
                ->name('api.v1.admin.abroad.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'abroad')
                ->middleware('abroad_admin:abroad.edit')
                ->name('api.v1.admin.abroad.suggestions.dismiss');
        });

        Route::prefix('jobs')->middleware('jobs_admin')->where(['slug' => '[a-z0-9-]+'])->group(function () {
            Route::post('/', [JobsAdminController::class, 'store'])
                ->middleware('jobs_admin:jobs.create')
                ->name('api.v1.admin.jobs.store');
            Route::put('/{slug}', [JobsAdminController::class, 'update'])
                ->middleware('jobs_admin:jobs.edit')
                ->name('api.v1.admin.jobs.update');
            Route::patch('/{slug}/toggle', [JobsAdminController::class, 'toggle'])
                ->middleware('jobs_admin:jobs.toggle')
                ->name('api.v1.admin.jobs.toggle');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'jobs')
                ->middleware('jobs_admin:any')
                ->name('api.v1.admin.jobs.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'jobs')
                ->middleware('jobs_admin:jobs.edit')
                ->name('api.v1.admin.jobs.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'jobs')
                ->middleware('jobs_admin:jobs.edit')
                ->name('api.v1.admin.jobs.suggestions.dismiss');
        });

        Route::prefix('codex')->middleware('codex_admin')->group(function () {
            Route::get('/projects', [CodexAdminController::class, 'index'])
                ->middleware('codex_admin:any')
                ->name('api.v1.admin.codex.projects.index');
            Route::post('/projects', [CodexAdminController::class, 'store'])
                ->middleware('codex_admin:codex.create')
                ->name('api.v1.admin.codex.projects.store');
            Route::put('/projects/{id}', [CodexAdminController::class, 'update'])
                ->whereNumber('id')
                ->middleware('codex_admin:codex.edit')
                ->name('api.v1.admin.codex.projects.update');
            Route::patch('/projects/{id}/toggle', [CodexAdminController::class, 'toggle'])
                ->whereNumber('id')
                ->middleware('codex_admin:codex.toggle')
                ->name('api.v1.admin.codex.projects.toggle');
            Route::delete('/projects/{id}', [CodexAdminController::class, 'destroy'])
                ->whereNumber('id')
                ->middleware('codex_admin:codex.delete')
                ->name('api.v1.admin.codex.projects.destroy');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'codex')
                ->middleware('codex_admin:any')
                ->name('api.v1.admin.codex.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'codex')
                ->middleware('codex_admin:codex.edit')
                ->name('api.v1.admin.codex.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'codex')
                ->middleware('codex_admin:codex.edit')
                ->name('api.v1.admin.codex.suggestions.dismiss');
        });

        Route::prefix('martyrs')->middleware('martyrs_admin')->where(['slug' => '[a-z0-9-]+'])->group(function () {
            Route::put('/{slug}', [MartyrsAdminController::class, 'update'])
                ->middleware('martyrs_admin:martyrs.edit')
                ->name('api.v1.admin.martyrs.update');

            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'martyrs')
                ->middleware('martyrs_admin:any')
                ->name('api.v1.admin.martyrs.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'martyrs')
                ->middleware('martyrs_admin:martyrs.edit')
                ->name('api.v1.admin.martyrs.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'martyrs')
                ->middleware('martyrs_admin:martyrs.edit')
                ->name('api.v1.admin.martyrs.suggestions.dismiss');
        });

        Route::prefix('justice')->middleware('justice_admin')->group(function () {
            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'justice')
                ->middleware('justice_admin:any')
                ->name('api.v1.admin.justice.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'justice')
                ->middleware('justice_admin:justice.edit')
                ->name('api.v1.admin.justice.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'justice')
                ->middleware('justice_admin:justice.edit')
                ->name('api.v1.admin.justice.suggestions.dismiss');
        });

        Route::prefix('universities')->middleware('universities_admin')->group(function () {
            Route::get('/suggestions', [DirectorySuggestionAdminController::class, 'index'])
                ->defaults('module', 'universities')
                ->middleware('universities_admin:any')
                ->name('api.v1.admin.universities.suggestions.index');
            Route::post('/suggestions/{id}/accept', [DirectorySuggestionAdminController::class, 'accept'])
                ->whereNumber('id')->defaults('module', 'universities')
                ->middleware('universities_admin:universities.edit')
                ->name('api.v1.admin.universities.suggestions.accept');
            Route::post('/suggestions/{id}/dismiss', [DirectorySuggestionAdminController::class, 'dismiss'])
                ->whereNumber('id')->defaults('module', 'universities')
                ->middleware('universities_admin:universities.edit')
                ->name('api.v1.admin.universities.suggestions.dismiss');
        });

        Route::middleware('site_admin')->group(function () {
            Route::get('/site-popup', [SitePopupAdminController::class, 'show'])
                ->middleware('site_admin:site.popup')
                ->name('api.v1.admin.site-popup.show');
            Route::put('/site-popup', [SitePopupAdminController::class, 'update'])
                ->middleware('site_admin:site.popup')
                ->name('api.v1.admin.site-popup.update');
            Route::put('/navigation', [SiteNavigationAdminController::class, 'update'])
                ->middleware('site_admin:site.navigation')
                ->name('api.v1.admin.navigation.update');
        });

        // Polls, candidate groups and candidates: one editable surface, the
        // dashboard's poll editor. Each write names its own capability.
        Route::prefix('polls')->middleware('polls_admin')->group(function () {
            Route::post('/', [PollController::class, 'store'])
                ->middleware('polls_admin:polls.create')
                ->name('api.v1.admin.polls.store');
            Route::put('/{id}', [PollController::class, 'update'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.update');
            Route::delete('/{id}', [PollController::class, 'destroy'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.delete')
                ->name('api.v1.admin.polls.destroy');

            // Candidates and candidate groups are the editable content of a
            // poll. Creating them is part of building a poll, so it takes
            // polls.create; changing them takes polls.edit; removing them takes
            // polls.delete. That is what makes polls.create sufficient to
            // assemble a poll and no more.
            //
            // These are spelled out rather than declared with apiResource
            // because apiResource attaches one middleware string to the whole
            // resource, and `any` here would let a create-only user delete.
            // Read-only, and tagged `any` to keep the previous breadth: any
            // single polls capability could read these before, and reads are
            // not the risk writes are. Only mutating actions are separated.
            Route::get('/candidate-groups', [CandidateGroupController::class, 'index'])
                ->middleware('polls_admin:any')
                ->name('api.v1.admin.polls.candidate-groups.index');
            Route::get('/candidate-groups/{id}', [CandidateGroupController::class, 'show'])
                ->whereUuid('id')
                ->middleware('polls_admin:any')
                ->name('api.v1.admin.polls.candidate-groups.show');
            Route::post('/candidate-groups', [CandidateGroupController::class, 'store'])
                ->middleware('polls_admin:polls.create')
                ->name('api.v1.admin.polls.candidate-groups.store');
            Route::put('/candidate-groups/{id}', [CandidateGroupController::class, 'update'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.candidate-groups.update');
            Route::delete('/candidate-groups/{id}', [CandidateGroupController::class, 'destroy'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.delete')
                ->name('api.v1.admin.polls.candidate-groups.destroy');
            Route::post('/candidate-groups/reorder', [CandidateGroupController::class, 'reorder'])
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.candidate-groups.reorder');
            Route::post('/candidate-groups/{id}/default', [CandidateGroupController::class, 'setDefault'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.candidate-groups.default');

            Route::post('/candidates', [CandidateController::class, 'store'])
                ->middleware('polls_admin:polls.create')
                ->name('api.v1.admin.polls.candidates.store');
            Route::put('/candidates/{id}', [CandidateController::class, 'update'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.candidates.update');
            Route::delete('/candidates/{id}', [CandidateController::class, 'destroy'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.delete')
                ->name('api.v1.admin.polls.candidates.destroy');
            Route::patch('/candidates/{id}/archive', [CandidateController::class, 'archive'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.candidates.archive');
            Route::patch('/candidates/{id}/restore', [CandidateController::class, 'restore'])
                ->whereUuid('id')
                ->middleware('polls_admin:polls.edit')
                ->name('api.v1.admin.polls.candidates.restore');
        });

        // Compass: the figure and persona rosters behind the political compass.
        Route::prefix('compass/figures')
            ->middleware(['compass_admin', 'compass_admin:compass.figures'])
            ->group(function () {
                Route::get('/', [CompassAdminController::class, 'figuresList'])
                    ->name('api.v1.admin.compass.figures.index');
                Route::post('/', [CompassAdminController::class, 'storeFigure'])
                    ->name('api.v1.admin.compass.figures.store');
                Route::post('/upload-image', [CompassAdminController::class, 'uploadFigureImage'])
                    ->name('api.v1.admin.compass.figures.upload-image');
                Route::put('/{id}', [CompassAdminController::class, 'updateFigure'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.compass.figures.update');
                Route::delete('/{id}', [CompassAdminController::class, 'destroyFigure'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.compass.figures.destroy');
                Route::patch('/{id}/toggle', [CompassAdminController::class, 'toggleFigure'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.compass.figures.toggle');
            });

        Route::prefix('compass/personas')
            ->middleware(['compass_admin', 'compass_admin:compass.personas'])
            ->group(function () {
                Route::get('/', [CompassAdminController::class, 'personasList'])
                    ->name('api.v1.admin.compass.personas.index');
                Route::post('/', [CompassAdminController::class, 'storePersona'])
                    ->name('api.v1.admin.compass.personas.store');
                Route::put('/{id}', [CompassAdminController::class, 'updatePersona'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.compass.personas.update');
                Route::delete('/{id}', [CompassAdminController::class, 'destroyPersona'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.compass.personas.destroy');
                Route::patch('/{id}/toggle', [CompassAdminController::class, 'togglePersona'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.compass.personas.toggle');
            });

        // Users and permissions: account CRUD is superadmin-only; banning
        // takes `users.ban`.
        Route::prefix('users')->group(function () {
            Route::middleware('superadmin')->group(function () {
                Route::post('/', [UsersAdminController::class, 'store'])
                    ->name('api.v1.admin.users.store');
                Route::put('/{id}', [UsersAdminController::class, 'update'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.users.update');
                Route::delete('/{id}', [UsersAdminController::class, 'destroy'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.users.destroy');
                Route::post('/{id}/restore', [UsersAdminController::class, 'restore'])
                    ->whereNumber('id')
                    ->name('api.v1.admin.users.restore');

                // Revoking every token of a user also ends that user's mobile
                // sessions, so it is a leak response, not self-service.
                Route::delete('/{userId}/api-tokens', [ApiTokenAdminController::class, 'revokeAllForUser'])
                    ->whereNumber('userId')
                    ->middleware('agent_tokens')
                    ->name('api.v1.admin.users.api-tokens.destroy-all');
            });

            Route::patch('/{id}/ban', [DashboardController::class, 'setBan'])
                ->middleware(['users_admin', 'users_admin:users.ban'])
                ->name('api.v1.admin.users.ban');
        });

        // Agent API tokens (docs/modules/agent-mcp.md): any account holding a
        // capability, for its own tokens; superadmins manage everyone's.
        // `agent_tokens` refuses bearer-token callers, so a token can never
        // mint itself a wider one.
        Route::prefix('api-tokens')->middleware('agent_tokens')->group(function () {
            Route::post('/', [ApiTokenAdminController::class, 'store'])
                ->name('api.v1.admin.api-tokens.store');
            Route::delete('/{id}', [ApiTokenAdminController::class, 'destroy'])
                ->whereNumber('id')
                ->name('api.v1.admin.api-tokens.destroy');
        });

        // The hosted-file manager (`assets.manage`, held by superadmins).
        Route::prefix('assets')->middleware(['assets_admin', 'assets_admin:assets.manage'])->group(function () {
            Route::get('/list', [AssetUploadController::class, 'list'])->name('api.v1.admin.assets.index');
            Route::post('/upload', [AssetUploadController::class, 'store'])->name('api.v1.admin.assets.store');
            Route::delete('/delete', [AssetUploadController::class, 'destroy'])->name('api.v1.admin.assets.destroy');
        });

        // The cross-section incoming suggestions overview: the controller
        // scopes it to the caller's capabilities.
        Route::get('/suggestions/overview', [IncomingSuggestionsAdminController::class, 'index'])
            ->name('api.v1.admin.suggestions.overview');

        // Recipes (وصفاتنا): moderation, reports, lists, taxonomy, presets,
        // settings, AI assistant, and bulk JSON import.
        Route::prefix('recipes')->middleware('recipes_admin')->group(function () {
            Route::get('/', [RecipeAdminApiController::class, 'index'])
                ->middleware('recipes_admin:recipes.review,recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.index');

            Route::post('/bulk', [RecipeAdminApiController::class, 'bulk'])
                ->middleware('recipes_admin:recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.bulk');
            Route::post('/bulk-import', [RecipeAiAdminController::class, 'bulkImport'])
                ->middleware('recipes_admin:recipes.import')
                ->name('api.v1.admin.recipes.bulk-import');

            Route::get('/reports', [RecipeAdminApiController::class, 'reportsIndex'])
                ->middleware('recipes_admin:recipes.review,recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.reports.index');
            Route::post('/reports/bulk', [RecipeAdminApiController::class, 'reportsBulk'])
                ->middleware('recipes_admin:recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.reports.bulk');
            Route::put('/reports/{report}', [RecipeAdminApiController::class, 'reportsUpdate'])
                ->whereNumber('report')
                ->middleware('recipes_admin:recipes.approve')
                ->name('api.v1.admin.recipes.reports.update');
            Route::delete('/reports/{report}', [RecipeAdminApiController::class, 'reportsDestroy'])
                ->whereNumber('report')
                ->middleware('recipes_admin:recipes.delete')
                ->name('api.v1.admin.recipes.reports.destroy');

            Route::get('/lists', [RecipeAdminApiController::class, 'listsIndex'])
                ->middleware('recipes_admin:recipes.review,recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.lists.index');
            Route::post('/lists/bulk', [RecipeAdminApiController::class, 'listsBulk'])
                ->middleware('recipes_admin:recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.lists.bulk');
            Route::post('/lists/{recipeList}/approve', [RecipeAdminApiController::class, 'listsApprove'])
                ->whereNumber('recipeList')
                ->middleware('recipes_admin:recipes.approve')
                ->name('api.v1.admin.recipes.lists.approve');
            Route::post('/lists/{recipeList}/reject', [RecipeAdminApiController::class, 'listsReject'])
                ->whereNumber('recipeList')
                ->middleware('recipes_admin:recipes.approve')
                ->name('api.v1.admin.recipes.lists.reject');

            Route::get('/cities', [RecipeAdminApiController::class, 'citiesIndex'])
                ->middleware('recipes_admin:recipes.review,recipes.edit')
                ->name('api.v1.admin.recipes.cities.index');
            Route::post('/cities', [RecipeAdminApiController::class, 'citiesStore'])
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.cities.store');
            Route::put('/cities/{city}', [RecipeAdminApiController::class, 'citiesUpdate'])
                ->whereNumber('city')
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.cities.update');
            Route::delete('/cities/{city}', [RecipeAdminApiController::class, 'citiesDestroy'])
                ->whereNumber('city')
                ->middleware('recipes_admin:recipes.delete')
                ->name('api.v1.admin.recipes.cities.destroy');

            Route::get('/tags', [RecipeAdminApiController::class, 'tagsIndex'])
                ->middleware('recipes_admin:recipes.review,recipes.edit')
                ->name('api.v1.admin.recipes.tags.index');
            Route::post('/tags', [RecipeAdminApiController::class, 'tagsStore'])
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.tags.store');
            Route::put('/tags/{tag}', [RecipeAdminApiController::class, 'tagsUpdate'])
                ->whereNumber('tag')
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.tags.update');
            Route::delete('/tags/{tag}', [RecipeAdminApiController::class, 'tagsDestroy'])
                ->whereNumber('tag')
                ->middleware('recipes_admin:recipes.delete')
                ->name('api.v1.admin.recipes.tags.destroy');

            Route::get('/anonymous-authors', [RecipeAdminApiController::class, 'anonymousAuthorsIndex'])
                ->middleware('recipes_admin:recipes.review,recipes.edit')
                ->name('api.v1.admin.recipes.anonymous-authors.index');
            Route::post('/anonymous-authors', [RecipeAdminApiController::class, 'anonymousAuthorsStore'])
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.anonymous-authors.store');

            Route::get('/meal-plan-presets', [RecipeAdminApiController::class, 'presetsIndex'])
                ->middleware('recipes_admin:recipes.review,recipes.edit')
                ->name('api.v1.admin.recipes.meal-plan-presets.index');
            Route::post('/meal-plan-presets', [RecipeAdminApiController::class, 'presetsStore'])
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.meal-plan-presets.store');
            Route::put('/meal-plan-presets/{preset}', [RecipeAdminApiController::class, 'presetsUpdate'])
                ->whereNumber('preset')
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.meal-plan-presets.update');
            Route::delete('/meal-plan-presets/{preset}', [RecipeAdminApiController::class, 'presetsDestroy'])
                ->whereNumber('preset')
                ->middleware('recipes_admin:recipes.delete')
                ->name('api.v1.admin.recipes.meal-plan-presets.destroy');

            Route::get('/settings', [RecipeAdminApiController::class, 'settingsShow'])
                ->middleware('recipes_admin:recipes.review,recipes.edit')
                ->name('api.v1.admin.recipes.settings.show');
            Route::put('/settings', [RecipeAdminApiController::class, 'settingsUpdate'])
                ->middleware('recipes_admin:recipes.edit')
                ->name('api.v1.admin.recipes.settings.update');

            Route::get('/ai/models', [RecipeAiAdminController::class, 'models'])
                ->middleware('recipes_admin:recipes.ai')
                ->name('api.v1.admin.recipes.ai.models');
            Route::post('/ai/process', [RecipeAiAdminController::class, 'process'])
                ->middleware('recipes_admin:recipes.ai')
                ->name('api.v1.admin.recipes.ai.process');
            Route::post('/ai/bulk-tag', [RecipeAiAdminController::class, 'bulkTag'])
                ->middleware('recipes_admin:recipes.ai')
                ->name('api.v1.admin.recipes.ai.bulk-tag');

            Route::get('/{recipe}', [RecipeAdminApiController::class, 'show'])
                ->whereNumber('recipe')
                ->middleware('recipes_admin:recipes.review,recipes.approve,recipes.delete')
                ->name('api.v1.admin.recipes.show');
            Route::post('/{recipe}/approve', [RecipeAdminApiController::class, 'approve'])
                ->whereNumber('recipe')
                ->middleware('recipes_admin:recipes.approve')
                ->name('api.v1.admin.recipes.approve');
            Route::post('/{recipe}/reject', [RecipeAdminApiController::class, 'reject'])
                ->whereNumber('recipe')
                ->middleware('recipes_admin:recipes.approve')
                ->name('api.v1.admin.recipes.reject');
            Route::post('/{recipe}/unpublish', [RecipeAdminApiController::class, 'unpublish'])
                ->whereNumber('recipe')
                ->middleware('recipes_admin:recipes.approve')
                ->name('api.v1.admin.recipes.unpublish');
            Route::delete('/{recipe}', [RecipeAdminApiController::class, 'destroy'])
                ->whereNumber('recipe')
                ->middleware('recipes_admin:recipes.delete')
                ->name('api.v1.admin.recipes.destroy');
        });
    });

require __DIR__.'/admin-parity-api.php';
