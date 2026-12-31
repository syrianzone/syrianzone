<?php

use App\Http\Controllers\Api\AbroadApiController;
use App\Http\Controllers\Api\CivicContentApiController;
use App\Http\Controllers\Api\CodexApiController;
use App\Http\Controllers\Api\CompassPublicApiController;
use App\Http\Controllers\Api\EmergencyAlertsApiController;
use App\Http\Controllers\Api\GovAppsApiController;
use App\Http\Controllers\Api\GovernoratesApiController;
use App\Http\Controllers\Api\GovWebApiController;
use App\Http\Controllers\Api\JobsApiController;
use App\Http\Controllers\Api\MinistriesApiController;
use App\Http\Controllers\Api\NewsStoriesApiController;
use App\Http\Controllers\Api\PhonebookApiController;
use App\Http\Controllers\Api\PromisesPublicApiController;
use App\Http\Controllers\Api\SyOfficialApiController;
use App\Http\Controllers\Api\UniversitiesApiController;
use App\Http\Controllers\Api\WildlifeApiController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public Civic Read-Only API Routes (mounted inside `/api/v1/` in routes/api.php)
|--------------------------------------------------------------------------
|
| Strictly read-only public civic datasets with ETag + Cache-Control support
| and `throttle:public-api` rate limiting. Zero PII.
|
*/

Route::middleware('throttle:public-api')->group(function () {
    Route::get('/phonebook', [PhonebookApiController::class, 'index'])
        ->name('api.v1.phonebook.index');

    Route::get('/syofficial', [SyOfficialApiController::class, 'index'])
        ->name('api.v1.syofficial.index');

    Route::get('/govapps', [GovAppsApiController::class, 'index'])
        ->name('api.v1.govapps.index');
    Route::get('/govapps/{id}', [GovAppsApiController::class, 'show'])
        ->where('id', '[A-Za-z0-9_-]+')
        ->name('api.v1.govapps.show');

    Route::get('/wildlife', [WildlifeApiController::class, 'index'])
        ->name('api.v1.wildlife.index');
    Route::get('/wildlife/{slug}', [WildlifeApiController::class, 'show'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.wildlife.show');

    // Public read-only listing/options/detail alongside existing /promises/speakers
    Route::get('/promises', [PromisesPublicApiController::class, 'index'])
        ->name('api.v1.promises.index');
    Route::get('/promises/options', [PromisesPublicApiController::class, 'options'])
        ->name('api.v1.promises.options');
    Route::get('/promises/{number}', [PromisesPublicApiController::class, 'show'])
        ->where('number', '[0-9]{1,9}')
        ->name('api.v1.promises.show');

    Route::get('/ministries', [MinistriesApiController::class, 'index'])
        ->name('api.v1.ministries.index');
    Route::get('/ministries/{slug}', [MinistriesApiController::class, 'show'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.ministries.show');

    // Government Website Observatory (/gov-web): NANS guidelines & monthly audits.
    Route::get('/gov-web', [GovWebApiController::class, 'index'])
        ->name('api.v1.gov-web.index');
    Route::get('/gov-web/rules', [GovWebApiController::class, 'rules'])
        ->name('api.v1.gov-web.rules');
    Route::get('/gov-web/{slug}', [GovWebApiController::class, 'show'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.gov-web.show');

    Route::get('/governorates', [GovernoratesApiController::class, 'index'])
        ->name('api.v1.governorates.index');
    Route::get('/governorates/{id}', [GovernoratesApiController::class, 'show'])
        ->where('id', '[a-z0-9-]+')
        ->name('api.v1.governorates.show');

    // Syrians abroad: a directory of sources per host country (/abroad).
    Route::get('/abroad/countries', [AbroadApiController::class, 'countries'])
        ->name('api.v1.abroad.countries.index');
    Route::get('/abroad/countries/{slug}', [AbroadApiController::class, 'country'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.abroad.countries.show');
    Route::get('/abroad/resources', [AbroadApiController::class, 'resources'])
        ->name('api.v1.abroad.resources.index');

    // Jobs announced on the official pages of Syrian institutions (/jobs).
    Route::get('/jobs', [JobsApiController::class, 'index'])
        ->name('api.v1.jobs.index');

    // Syrian universities directory & campus map (/universities).
    Route::get('/universities', [UniversitiesApiController::class, 'index'])
        ->name('api.v1.universities.index');
    Route::get('/universities/{slug}', [UniversitiesApiController::class, 'show'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.universities.show');

    // What official channels announced that changes a place (the news map).
    Route::get('/news-stories', [NewsStoriesApiController::class, 'index'])
        ->name('api.v1.news-stories.index');

    // National early warning and emergency alerts (ClimWeb / CAP 1.2).
    Route::get('/alerts', [EmergencyAlertsApiController::class, 'index'])
        ->name('api.v1.alerts.index');
    Route::get('/alerts/active', [EmergencyAlertsApiController::class, 'active'])
        ->name('api.v1.alerts.active');
    Route::get('/alerts/{slug}', [EmergencyAlertsApiController::class, 'show'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.alerts.show');

    // Syrian Codex: open-source projects and GitHub contributors directory (/codex).
    Route::get('/codex/projects', [CodexApiController::class, 'projects'])
        ->name('api.v1.codex.projects.index');
    Route::get('/codex/projects/{slug}', [CodexApiController::class, 'showProject'])
        ->where('slug', '[a-z0-9-]+')
        ->name('api.v1.codex.projects.show');
    Route::get('/codex/developers', [CodexApiController::class, 'developers'])
        ->name('api.v1.codex.developers.index');

    // Content that ships with the site: the priorities simulator and justice.
    Route::get('/priorities', [CivicContentApiController::class, 'priorities'])
        ->name('api.v1.priorities.index');
    Route::get('/justice', [CivicContentApiController::class, 'justice'])
        ->name('api.v1.justice.index');

    Route::get('/compass/stats', [CompassPublicApiController::class, 'stats'])
        ->name('api.v1.compass.stats.index');
    Route::get('/compass/config', [CompassPublicApiController::class, 'config'])
        ->name('api.v1.compass.config');
});
