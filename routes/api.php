<?php

use App\Http\Controllers\AmanController;
use App\Http\Controllers\AmanLinkController;
use App\Http\Controllers\AnswersController;
use App\Http\Controllers\Api\AtlasController;
use App\Http\Controllers\Api\CompassResultController;
use App\Http\Controllers\Api\CompassShareController;
use App\Http\Controllers\Api\CompassStatsController;
use App\Http\Controllers\Api\V1\GlobalSearchController;
use App\Http\Controllers\Api\V1\PoiSearchController;
use App\Http\Controllers\Api\V1\TransitController;
use App\Http\Controllers\Api\V1\VotingDataController;
use App\Http\Controllers\AppIconController;
use App\Http\Controllers\ArbaaController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BoardController;
use App\Http\Controllers\CardController;
use App\Http\Controllers\ChessController;
use App\Http\Controllers\ChessReactionController;
use App\Http\Controllers\ContributorController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DirectorySuggestionController;
use App\Http\Controllers\EventsController;
use App\Http\Controllers\FakeNewsTestController;
use App\Http\Controllers\FeedController;
use App\Http\Controllers\GovtCvController;
use App\Http\Controllers\GuessWhoController;
use App\Http\Controllers\HotelController;
use App\Http\Controllers\MetricsController;
use App\Http\Controllers\NotificationsController;
use App\Http\Controllers\OfficialsGameController;
use App\Http\Controllers\PlaceController;
use App\Http\Controllers\PlaceDiscoveryController;
use App\Http\Controllers\PlaceEditSuggestionController;
use App\Http\Controllers\PlaceEngagementController;
use App\Http\Controllers\PlaceReportController;
use App\Http\Controllers\PollController;
use App\Http\Controllers\PrayerController;
use App\Http\Controllers\PromiseController;
use App\Http\Controllers\QuranBookmarkController;
use App\Http\Controllers\RadioUsageController;
use App\Http\Controllers\Recipes\MealPlanApiController;
use App\Http\Controllers\Recipes\RecipeApiController;
use App\Http\Controllers\Recipes\RecipeListApiController;
use App\Http\Controllers\Recipes\RecipeReportApiController;
use App\Http\Controllers\SiteNavigationAdminController;
use App\Http\Controllers\TransitStudioController;
use App\Http\Controllers\UserSettingsController;
use App\Http\Controllers\WeatherController;
use App\Services\Atlas\AtlasRules;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Shared Definitions
|--------------------------------------------------------------------------
| Modules served under more than one prefix are defined once below and
| mounted at every prefix they answer on, so an endpoint, a throttle or a
| capability cannot land on one URL and not its twin.
*/

// The Guess Who game. Its moves go over Reverb; these create, join, act and
// read the authoritative state, and authorize the room's presence channel.
Route::prefix('v1/guesswho')->group(function () {
    Route::post('/rooms', [GuessWhoController::class, 'createRoom'])
        ->middleware('throttle:10,1')
        ->name('api.v1.guesswho.rooms.store');
    Route::post('/rooms/{roomCode}/join', [GuessWhoController::class, 'joinRoom'])
        ->middleware('throttle:30,1')
        ->name('api.v1.guesswho.rooms.join');
    Route::post('/rooms/{roomCode}/actions', [GuessWhoController::class, 'action'])
        ->middleware('throttle:120,1')
        ->name('api.v1.guesswho.rooms.actions.store');
    Route::get('/rooms/{roomCode}/state', [GuessWhoController::class, 'state'])
        ->middleware('throttle:60,1')
        ->name('api.v1.guesswho.rooms.state');
    Route::post('/broadcasting/auth', [GuessWhoController::class, 'authenticateBroadcasting'])
        ->middleware('throttle:30,1')
        ->name('api.v1.guesswho.broadcasting.auth');
});

// Online «الأربعة تربح» (four in a row). Reads are public (spectators
// welcome); writes need a signed-in account (session + CSRF or Bearer).
// Each throttle has its own key (the third argument), so one endpoint's
// traffic never counts against another's.
Route::prefix('v1/arbaa')->group(function () {
    Route::get('/games', [ArbaaController::class, 'lobby'])
        ->middleware('throttle:60,1,arbaa-lobby')
        ->name('api.v1.arbaa.games.index');
    Route::get('/games/{code}', [ArbaaController::class, 'show'])
        ->where('code', '[a-z0-9]{8}')
        ->middleware('throttle:120,1,arbaa-show')
        ->name('api.v1.arbaa.games.show');
    Route::get('/leaderboard', [ArbaaController::class, 'leaderboard'])
        ->middleware('throttle:60,1,arbaa-leaderboard')
        ->name('api.v1.arbaa.leaderboard');
    Route::get('/players/{handle}', [ArbaaController::class, 'player'])
        ->where('handle', '[^/]{1,40}')
        ->middleware('throttle:60,1,arbaa-player')
        ->name('api.v1.arbaa.players.show');

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/me', [ArbaaController::class, 'me'])
            ->middleware('throttle:60,1,arbaa-me')
            ->name('api.v1.arbaa.me.show');
        Route::put('/me', [ArbaaController::class, 'updateMe'])
            ->middleware('throttle:10,1,arbaa-handle')
            ->name('api.v1.arbaa.me.update');
        Route::post('/games', [ArbaaController::class, 'store'])
            ->middleware('throttle:10,1,arbaa-create')
            ->name('api.v1.arbaa.games.store');
        Route::post('/games/{code}/join', [ArbaaController::class, 'join'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,arbaa-join')
            ->name('api.v1.arbaa.games.join');
        Route::post('/games/{code}/moves', [ArbaaController::class, 'move'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:120,1,arbaa-move')
            ->name('api.v1.arbaa.games.moves.store');
        Route::post('/games/{code}/resign', [ArbaaController::class, 'resign'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,arbaa-resign')
            ->name('api.v1.arbaa.games.resign');
        Route::post('/games/{code}/cancel', [ArbaaController::class, 'cancel'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,arbaa-cancel')
            ->name('api.v1.arbaa.games.cancel');
    });
});

// Online «شطرنج» (chess), built like «الأربعة تربح» above: public reads,
// signed-in writes, one throttle key per endpoint.
Route::prefix('v1/chess')->group(function () {
    Route::get('/games', [ChessController::class, 'lobby'])
        ->middleware('throttle:60,1,chess-lobby')
        ->name('api.v1.chess.games.index');
    Route::get('/games/{code}', [ChessController::class, 'show'])
        ->where('code', '[a-z0-9]{8}')
        ->middleware('throttle:120,1,chess-show')
        ->name('api.v1.chess.games.show');
    Route::get('/leaderboard', [ChessController::class, 'leaderboard'])
        ->middleware('throttle:60,1,chess-leaderboard')
        ->name('api.v1.chess.leaderboard');
    Route::get('/players/{handle}', [ChessController::class, 'player'])
        ->where('handle', '[^/]{1,40}')
        ->middleware('throttle:60,1,chess-player')
        ->name('api.v1.chess.players.show');

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/me', [ChessController::class, 'me'])
            ->middleware('throttle:60,1,chess-me')
            ->name('api.v1.chess.me.show');
        Route::put('/me', [ChessController::class, 'updateMe'])
            ->middleware('throttle:10,1,chess-handle')
            ->name('api.v1.chess.me.update');
        Route::post('/games', [ChessController::class, 'store'])
            ->middleware('throttle:10,1,chess-create')
            ->name('api.v1.chess.games.store');
        Route::post('/games/{code}/join', [ChessController::class, 'join'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,chess-join')
            ->name('api.v1.chess.games.join');
        Route::get('/games/{code}/reactions', [ChessReactionController::class, 'index'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:120,1,chess-reactions-read')
            ->name('api.v1.chess.games.reactions.index');
        Route::post('/games/{code}/reactions', [ChessReactionController::class, 'store'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:12,1,chess-reactions-write')
            ->name('api.v1.chess.games.reactions.store');
        Route::post('/games/{code}/moves', [ChessController::class, 'move'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:180,1,chess-move')
            ->name('api.v1.chess.games.moves.store');
        Route::post('/games/{code}/resign', [ChessController::class, 'resign'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,chess-resign')
            ->name('api.v1.chess.games.resign');
        Route::post('/games/{code}/draw', [ChessController::class, 'draw'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,chess-draw')
            ->name('api.v1.chess.games.draw');
        Route::post('/games/{code}/cancel', [ChessController::class, 'cancel'])
            ->where('code', '[a-z0-9]{8}')
            ->middleware('throttle:30,1,chess-cancel')
            ->name('api.v1.chess.games.cancel');
    });
});

// Online tables: «طرنيب» and «تركس» (four-seat card tables), «لودو» and «برسيس»
// (two to four seats, dice and shells drawn on the server). Built like the
// games above: public reads, signed-in writes, one throttle key per endpoint.
// A table read is session-or-bearer (api_user), so a seated player gets its
// own hand back; nobody else's is ever sent.
Route::prefix('v1/cards/{game}')->where(['game' => 'tarneeb|trix|ludo|barsis', 'code' => '[a-z0-9]{8}'])->group(function () {
    Route::get('/tables', [CardController::class, 'lobby'])
        ->middleware('throttle:60,1,cards-lobby')
        ->name('api.v1.cards.tables.index');
    Route::get('/tables/{code}', [CardController::class, 'show'])
        ->middleware(['api_user', 'throttle:240,1,cards-show'])
        ->name('api.v1.cards.tables.show');
    Route::get('/leaderboard', [CardController::class, 'leaderboard'])
        ->middleware('throttle:60,1,cards-leaderboard')
        ->name('api.v1.cards.leaderboard');
    Route::get('/players/{handle}', [CardController::class, 'player'])
        ->where('handle', '[^/]{1,40}')
        ->middleware('throttle:60,1,cards-player')
        ->name('api.v1.cards.players.show');

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/me', [CardController::class, 'me'])
            ->middleware('throttle:60,1,cards-me')
            ->name('api.v1.cards.me.show');
        Route::put('/me', [CardController::class, 'updateMe'])
            ->middleware('throttle:10,1,cards-handle')
            ->name('api.v1.cards.me.update');
        Route::post('/tables', [CardController::class, 'store'])
            ->middleware('throttle:10,1,cards-create')
            ->name('api.v1.cards.tables.store');
        Route::post('/tables/{code}/join', [CardController::class, 'join'])
            ->middleware('throttle:30,1,cards-join')
            ->name('api.v1.cards.tables.join');
        Route::post('/tables/{code}/leave', [CardController::class, 'leave'])
            ->middleware('throttle:30,1,cards-leave')
            ->name('api.v1.cards.tables.leave');
        Route::post('/tables/{code}/start', [CardController::class, 'start'])
            ->middleware('throttle:30,1,cards-start')
            ->name('api.v1.cards.tables.start');
        Route::post('/tables/{code}/actions', [CardController::class, 'act'])
            ->middleware('throttle:120,1,cards-act')
            ->name('api.v1.cards.tables.actions.store');
        Route::post('/tables/{code}/reclaim', [CardController::class, 'reclaim'])
            ->middleware('throttle:30,1,cards-reclaim')
            ->name('api.v1.cards.tables.reclaim');
        Route::post('/tables/{code}/cancel', [CardController::class, 'cancel'])
            ->middleware('throttle:30,1,cards-cancel')
            ->name('api.v1.cards.tables.cancel');
    });
});

Route::prefix('v1')->group(function () {
    Route::prefix('auth')->group(function () {
        Route::post('/google/token', [AuthController::class, 'googleToken'])
            ->middleware('throttle:20,1')
            ->name('api.v1.auth.google.token');

        Route::middleware('auth:sanctum')->group(function () {
            Route::post('/logout', [AuthController::class, 'apiLogout'])
                ->middleware('throttle:30,1')
                ->name('api.v1.auth.logout');
            Route::post('/logout-devices', [AuthController::class, 'apiLogoutAllDevices'])
                ->middleware('throttle:10,1')
                ->name('api.v1.auth.logout-devices');
            // Rotates the caller's mobile token: a new token with a fresh
            // expiry, the old one deleted. Mobile tokens only.
            Route::post('/token/refresh', [AuthController::class, 'refreshToken'])
                ->middleware('throttle:10,1')
                ->name('api.v1.auth.token.refresh');
        });
    });

    Route::middleware('auth:sanctum')->group(function () {
        // The signed-in user (session or Bearer token); a guest, an expired
        // or a revoked token gets 401, which is how a client knows to sign in
        // again. Shares one definition with the Inertia payload so this and
        // the initial page load can never disagree about the capabilities.
        Route::get('/user', [AuthController::class, 'currentUser'])
            ->middleware('throttle:60,1')
            ->name('api.v1.user.show');

        Route::patch('/account', [DashboardController::class, 'updateAccount'])
            ->middleware('throttle:20,1,account-update')
            ->name('api.v1.account.update');
        Route::post('/account/avatar', [DashboardController::class, 'updateAvatar'])
            ->middleware('throttle:10,1')
            ->name('api.v1.account.avatar.store');
        Route::delete('/account', [DashboardController::class, 'deleteAccount'])
            ->middleware('throttle:5,1,account-delete')
            ->name('api.v1.account.destroy');

        // User settings & Quran radio usage API endpoints
        Route::prefix('user')->group(function () {
            Route::patch('/settings', [UserSettingsController::class, 'update'])
                ->middleware('throttle:60,1')
                ->name('api.v1.user.settings.update');

            Route::post('/radio-usage', [RadioUsageController::class, 'add'])
                ->middleware('throttle:60,1')
                ->name('api.v1.user.radio-usage.store');
            Route::delete('/radio-usage', [RadioUsageController::class, 'clear'])
                ->middleware('throttle:10,1')
                ->name('api.v1.user.radio-usage.destroy');
        });

        // Board layout sync. Session + CSRF or Sanctum Bearer token.
        Route::get('/board', [BoardController::class, 'show'])
            ->middleware('throttle:60,1')
            ->name('api.v1.board.show');
        Route::put('/board', [BoardController::class, 'update'])
            ->middleware('throttle:60,1')
            ->name('api.v1.board.update');

        // Quran Ayah bookmarks (logged-in only). Session + CSRF or Sanctum Bearer token.
        Route::get('/quran-bookmarks', [QuranBookmarkController::class, 'index'])
            ->middleware('throttle:60,1')
            ->name('api.v1.quran-bookmarks.index');
        Route::post('/quran-bookmarks', [QuranBookmarkController::class, 'store'])
            ->middleware('throttle:60,1')
            ->name('api.v1.quran-bookmarks.store');
        Route::delete('/quran-bookmarks/{surah}/{ayah}', [QuranBookmarkController::class, 'destroy'])
            ->whereNumber('surah')->whereNumber('ayah')
            ->middleware('throttle:60,1')
            ->name('api.v1.quran-bookmarks.destroy');
    });

    Route::get('/navigation', [SiteNavigationAdminController::class, 'show'])
        ->middleware(['api_user', 'throttle:60,1'])
        ->name('api.v1.navigation.show');

    // 1. Cross-module global search.
    Route::get('/search/global', [GlobalSearchController::class, 'search'])
        ->middleware('throttle:60,1')
        ->name('api.v1.search.global');

    // 2. Transit API: the public network reads and Transit Studio.
    Route::prefix('transit')->group(function () {
        Route::middleware('throttle:60,1')->group(function () {
            Route::get('/cities', [TransitController::class, 'getCities'])
                ->name('api.v1.transit.cities.index');
            Route::get('/cities/{id}/routes', [TransitController::class, 'getRoutes'])
                ->name('api.v1.transit.cities.routes.index');
            Route::get('/cities/{id}/map-data', [TransitController::class, 'getMapData'])
                ->name('api.v1.transit.cities.map-data');
            Route::get('/stops/nearby', [TransitController::class, 'getNearbyStops'])
                ->name('api.v1.transit.stops.nearby');
            Route::get('/search', [TransitController::class, 'search'])
                ->name('api.v1.transit.search');
            // POI search (mosques, cafes…) for the transit map: Photon first,
            // Google Places fallback on thin results.
            Route::get('/pois', [PoiSearchController::class, 'search'])
                ->name('api.v1.transit.pois.index');
        });

        // Transit Studio submissions and edits require sign-in.
        // Iterative editing (admin geometry fixes, owner resubmits): 10/min
        // blocks legitimate rapid saving, so edits allow the same coarse rate
        // as the other authed read/write endpoints, while new submissions keep
        // the tighter studio-submit throttle as a spam backstop.
        Route::middleware('auth:sanctum')->group(function () {
            Route::post('/studio/routes', [TransitStudioController::class, 'store'])
                ->middleware('throttle:studio-submit')
                ->name('api.v1.transit.studio.routes.store');
            Route::get('/studio/routes', [TransitStudioController::class, 'index'])
                ->middleware('throttle:60,1')
                ->name('api.v1.transit.studio.routes.index');
            Route::get('/studio/routes/{id}', [TransitStudioController::class, 'show'])
                ->middleware('throttle:60,1')
                ->name('api.v1.transit.studio.routes.show');
            Route::put('/studio/routes/{id}', [TransitStudioController::class, 'update'])
                ->middleware('throttle:60,1')
                ->name('api.v1.transit.studio.routes.update');
            Route::delete('/studio/routes/{id}', [TransitStudioController::class, 'destroy'])
                ->middleware('throttle:10,1')
                ->name('api.v1.transit.studio.routes.destroy');
            Route::get('/studio/routes/{id}/from-route', [TransitStudioController::class, 'showForEdit'])
                ->middleware('throttle:60,1')
                ->name('api.v1.transit.studio.routes.from-route');
        });
    });

    Route::prefix('compass')->group(function () {
        Route::middleware(['auth:sanctum', 'throttle:60,1'])->group(function () {
            Route::get('/results', [CompassResultController::class, 'index'])
                ->name('api.v1.compass.results.index');
            // Its own counter (the prefix): inside the group's unprefixed
            // 60/min, an unprefixed 20/min would share that key and count each
            // request twice, refusing the 11th instead of the 21st.
            Route::post('/results', [CompassResultController::class, 'store'])
                ->middleware('throttle:20,1,compass-results')
                ->name('api.v1.compass.results.store');
            Route::delete('/results', [CompassResultController::class, 'destroyAll'])
                ->name('api.v1.compass.results.destroy-all');
            Route::delete('/results/{id}', [CompassResultController::class, 'destroy'])
                ->name('api.v1.compass.results.destroy');
        });
        Route::middleware('throttle:30,1')->group(function () {
            // Share is account-independent: anyone can create/read a share key.
            Route::post('/shares', [CompassShareController::class, 'store'])
                ->name('api.v1.compass.shares.store');
            Route::get('/shares/{shareId}', [CompassShareController::class, 'show'])
                ->name('api.v1.compass.shares.show');

            // Anonymous stats submission (opt-in), open to guests and users.
            // api_user: the limiter gives a signed-in (Bearer) user their own
            // counter instead of the guest one their shared IP is on.
            Route::post('/stats', [CompassStatsController::class, 'store'])
                ->middleware(['api_user', 'throttle:compass-stats'])
                ->name('api.v1.compass.stats.store');
            Route::delete('/stats', [CompassStatsController::class, 'destroy'])
                ->name('api.v1.compass.stats.destroy');
        });
    });

    // Static /places/* paths must register before /places/{id}.
    // `api_user` because reads are public but a Bearer token still decides what
    // the caller may see (own pending places, own saves).
    Route::middleware(['api_user', 'throttle:60,1'])->group(function () {
        Route::get('/places/map', [PlaceController::class, 'mapData'])
            ->name('api.v1.places.map');
        Route::get('/places/nearby', [PlaceController::class, 'nearby'])
            ->name('api.v1.places.nearby');
        Route::get('/places/geocode', [PlaceController::class, 'geocode'])
            ->middleware('throttle:places-geocode')
            ->name('api.v1.places.geocode');
        Route::get('/places/photos', [PlaceDiscoveryController::class, 'photos'])
            ->name('api.v1.places.photos');
        Route::get('/places', [PlaceController::class, 'index'])
            ->name('api.v1.places.index');
        Route::get('/guides', [PlaceDiscoveryController::class, 'guides'])
            ->name('api.v1.guides.index');
        Route::get('/places/{id}', [PlaceController::class, 'show'])
            ->whereNumber('id')
            ->name('api.v1.places.show');

        // HalaSyria hotels (cached in local DB, synced every 2 days)
        Route::get('/hotels/map', [HotelController::class, 'mapData'])
            ->name('api.v1.hotels.map');
        Route::get('/hotels', [HotelController::class, 'index'])
            ->name('api.v1.hotels.index');
        Route::get('/hotels/{id}', [HotelController::class, 'show'])
            ->whereNumber('id')
            ->name('api.v1.hotels.show');
    });

    // Hidden Places: authenticated writes (session + CSRF or Sanctum Bearer token)
    Route::middleware('auth:sanctum')->group(function () {
        // No per-user submission cap: moderation gates everything to the public map,
        // so this throttle is only a flood backstop no normal use touches.
        Route::post('/places', [PlaceController::class, 'store'])
            ->middleware('throttle:places-submit')
            ->name('api.v1.places.store');
        Route::get('/my/places', [PlaceController::class, 'mine'])
            ->middleware('throttle:60,1')
            ->name('api.v1.my.places.index');
        // Every accepted move re-enters the moderation queue, so mirror the
        // store() coarse shield instead of a per-minute rate.
        Route::patch('/my/places/{id}/location', [PlaceController::class, 'updateLocation'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.places.location.update');
        // Owner mutations share the same coarse hourly shield: every accepted
        // content change re-enters the moderation queue.
        Route::patch('/my/places/{id}', [PlaceController::class, 'updateDetails'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.places.update');
        Route::post('/my/places/{id}/photos', [PlaceController::class, 'addPhoto'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.places.photos.store');
        Route::post('/my/places/{id}/resubmit', [PlaceController::class, 'resubmit'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.places.resubmit');
        Route::delete('/my/places/{id}', [PlaceController::class, 'destroy'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.places.destroy');
        Route::delete('/my/place-photos/{id}', [PlaceController::class, 'deletePhoto'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.place-photos.destroy');
        Route::post('/my/place-photos/{id}/rotate', [PlaceController::class, 'rotatePhoto'])
            ->whereNumber('id')->middleware('throttle:20,60')
            ->name('api.v1.my.place-photos.rotate');
        Route::get('/my/saves', [PlaceEngagementController::class, 'mySaves'])
            ->middleware('throttle:60,1')
            ->name('api.v1.my.saves.index');

        Route::post('/places/{id}/save', [PlaceEngagementController::class, 'save'])
            ->whereNumber('id')->middleware('throttle:60,1')
            ->name('api.v1.places.save.store');
        Route::delete('/places/{id}/save', [PlaceEngagementController::class, 'unsave'])
            ->whereNumber('id')->middleware('throttle:60,1')
            ->name('api.v1.places.save.destroy');
        // One report per user per place (unique index); the throttle only caps
        // a user flooding the moderation queue across many places.
        Route::post('/places/{id}/report', [PlaceReportController::class, 'store'])
            ->whereNumber('id')->middleware('throttle:10,60')
            ->name('api.v1.places.report.store');
        Route::post('/places/{id}/edit-suggestions', [PlaceEditSuggestionController::class, 'store'])
            ->whereNumber('id')->middleware('throttle:15,60')
            ->name('api.v1.places.edit-suggestions.store');
    });

    // Promises tracker (عداد الوعود): visitor input. Suggestions and reports
    // need a signed-in account and land in the review queue; the "will it be
    // kept?" vote is open to guests under its own `promise-voting` limiter.
    Route::get('/promises/speakers', [PromiseController::class, 'speakers'])
        ->middleware('throttle:public-api')
        ->name('api.v1.promises.speakers');
    Route::middleware('auth:sanctum')->group(function () {
        Route::post('/promises', [PromiseController::class, 'storeSuggestion'])
            ->middleware('throttle:10,60')
            ->name('api.v1.promises.store');
        Route::post('/promises/{number}/reports', [PromiseController::class, 'storeReport'])
            ->where('number', '[0-9]{1,9}')->middleware('throttle:20,60')
            ->name('api.v1.promises.reports.store');
    });
    // `api_user` resolves a mobile Bearer token so its vote is keyed to the
    // account (like a web session's) and throttled per account, not per IP.
    // It must run before the throttle, which reads the user.
    Route::post('/promises/{number}/vote', [PromiseController::class, 'vote'])
        ->where('number', '[0-9]{1,9}')->middleware(['api_user', 'throttle:promise-voting'])
        ->name('api.v1.promises.vote');

    // Government officials CVs & office movements (السير الذاتية للمسؤولين)
    Route::middleware('throttle:public-api')->prefix('govtcvs')->group(function () {
        Route::get('/', [GovtCvController::class, 'apiIndex'])
            ->name('api.v1.govtcvs.index');
        Route::get('/options', [GovtCvController::class, 'apiOptions'])
            ->name('api.v1.govtcvs.options');
        Route::get('/movements', [GovtCvController::class, 'apiMovements'])
            ->name('api.v1.govtcvs.movements');
        Route::get('/{slug}', [GovtCvController::class, 'apiShow'])
            ->where('slug', '[a-z0-9-]+')
            ->name('api.v1.govtcvs.show');
    });

    // Public add / suggest-change submissions across directory modules
    // (`martyrs` is temporarily omitted while /martyrs is disabled.)
    Route::middleware(['auth:sanctum', 'throttle:15,60'])->group(function () {
        Route::post('/suggestions/{module}', [DirectorySuggestionController::class, 'store'])
            ->whereIn('module', ['govtcvs', 'syofficial', 'govapps', 'phonebook', 'abroad', 'sites', 'jobs', 'codex', 'justice'])
            ->name('api.v1.suggestions.store');
    });

    // Never exposes voter identifiers (voter_key, ip_hash, user_agent) or polls.user_id.
    // api_user: a poll that is not running is readable by a polls editor only,
    // whether signed in by session or by Bearer token.
    Route::middleware(['api_user', 'throttle:public-api'])->group(function () {
        Route::get('/polls', [VotingDataController::class, 'index'])
            ->name('api.v1.polls.index');
        Route::get('/polls/{idOrSlug}', [PollController::class, 'show'])
            ->name('api.v1.polls.show');
        Route::get('/polls/{idOrSlug}/candidates', [VotingDataController::class, 'candidates'])
            ->name('api.v1.polls.candidates.index');
        Route::get('/polls/{idOrSlug}/scores', [VotingDataController::class, 'scores'])
            ->name('api.v1.polls.scores.index');
        Route::get('/polls/{idOrSlug}/ballots', [VotingDataController::class, 'ballots'])
            ->name('api.v1.polls.ballots.index');
        Route::get('/polls/{idOrSlug}/leaderboard', [PollController::class, 'leaderboard'])
            ->name('api.v1.polls.leaderboard');
    });

    // api_user: a signed-in voter's ballot is keyed to the account.
    Route::post('/polls/{idOrSlug}/ballots', [PollController::class, 'submit'])
        ->middleware(['api_user', 'throttle:voting'])
        ->name('api.v1.polls.ballots.store');

    // Public read-only widgets.
    Route::middleware('throttle:60,1')->group(function () {
        Route::get('/contributors', [ContributorController::class, 'index'])->name('api.v1.contributors.index');
        Route::get('/contributors/{contributor}', [ContributorController::class, 'show'])
            ->where('contributor', '[0-9]{1,18}')
            ->name('api.v1.contributors.show');
        Route::get('/weather', [WeatherController::class, 'show'])->name('api.v1.weather.show');
        Route::get('/answers', [AnswersController::class, 'index'])->name('api.v1.answers.index');
        Route::get('/events/today', [EventsController::class, 'today'])->name('api.v1.events.today');
        Route::get('/feed', [FeedController::class, 'show'])->name('api.v1.feed.show');
        Route::get('/prayer-times', [PrayerController::class, 'show'])->name('api.v1.prayer-times.show');
        Route::get('/app-icon', [AppIconController::class, 'show'])->name('api.v1.app-icon.show');
    });

    Route::get('/metrics', [MetricsController::class, 'index'])
        ->middleware('throttle:10,1')
        ->name('api.v1.metrics.index');

    Route::middleware('throttle:public-api')->group(function () {
        Route::get('/atlas', [AtlasController::class, 'index'])
            ->name('api.v1.atlas.index');
        Route::get('/atlas/environment', [AtlasController::class, 'environment'])
            ->name('api.v1.atlas.environment');
        // Before units.show, whose pattern would take `gov:aleppo/history` for a unit id.
        Route::get('/atlas/units/{unit}/history', [AtlasController::class, 'history'])
            ->where('unit', AtlasRules::UNIT_PATTERN)
            ->name('api.v1.atlas.units.history');
        Route::get('/atlas/units/{unit}', [AtlasController::class, 'unit'])
            ->where('unit', AtlasRules::UNIT_PATTERN)
            ->name('api.v1.atlas.units.show');
    });

    Route::put('/push-subscription', [NotificationsController::class, 'update'])
        ->middleware('throttle:60,1,push-subscription')
        ->name('api.v1.push-subscription.update');

    Route::prefix('fakenews')->group(function () {
        Route::get('/stats', [FakeNewsTestController::class, 'stats'])->middleware('throttle:60,1,fakenews-stats')->name('api.v1.fakenews.stats');
        Route::post('/answer', [FakeNewsTestController::class, 'recordAnswer'])->middleware('throttle:120,1')->name('api.v1.fakenews.answer');
        Route::post('/result', [FakeNewsTestController::class, 'recordResult'])->middleware('throttle:30,1')->name('api.v1.fakenews.result');
    });

    Route::prefix('aman')->group(function () {
        Route::post('/links/check', [AmanLinkController::class, 'check'])->middleware('throttle:30,1,aman-links')->name('api.v1.aman.links.check');
        Route::post('/links/report', [AmanLinkController::class, 'report'])->middleware('throttle:5,1,aman-link-reports')->name('api.v1.aman.links.report');
        Route::get('/stats', [AmanController::class, 'stats'])->middleware('throttle:60,1,aman-stats')->name('api.v1.aman.stats');
        Route::post('/answer', [AmanController::class, 'recordAnswer'])->middleware('throttle:120,1')->name('api.v1.aman.answer');
        Route::post('/result', [AmanController::class, 'recordResult'])->middleware('throttle:30,1')->name('api.v1.aman.result');
    });

    Route::prefix('games/officials')->group(function () {
        Route::get('/stats', [OfficialsGameController::class, 'stats'])->middleware('throttle:60,1,officials-quiz-stats')->name('api.v1.games.officials.stats');
        Route::post('/answer', [OfficialsGameController::class, 'recordAnswer'])->middleware('throttle:180,1')->name('api.v1.games.officials.answer');
        Route::post('/result', [OfficialsGameController::class, 'recordResult'])->middleware('throttle:30,1')->name('api.v1.games.officials.result');
    });

    // Wasfatna (وصفاتنا): public reads + authenticated contributor writes.
    // Static /recipes/* routes register before /recipes/{slug}.
    Route::middleware('throttle:60,1')->group(function () {
        Route::get('/recipes', [RecipeApiController::class, 'index'])->name('api.v1.recipes.index');
        Route::get('/recipes/today', [RecipeApiController::class, 'ofTheDay'])->name('api.v1.recipes.today');
        Route::get('/recipes/cities', [RecipeApiController::class, 'cities'])->name('api.v1.recipes.cities');
        Route::get('/recipes/tags', [RecipeApiController::class, 'tags'])->name('api.v1.recipes.tags');
        Route::get('/recipes/ingredients', [RecipeApiController::class, 'ingredients'])->name('api.v1.recipes.ingredients');
        Route::post('/recipes/random', [RecipeApiController::class, 'random'])->name('api.v1.recipes.random');
        Route::get('/recipes/authors/{userId}', [RecipeApiController::class, 'author'])
            ->whereNumber('userId')
            ->name('api.v1.recipes.author');
        Route::get('/recipes/{slug}/variations', [RecipeApiController::class, 'variations'])
            ->name('api.v1.recipes.variations');
        Route::get('/recipes/{slug}', [RecipeApiController::class, 'show'])
            ->middleware('api_user')
            ->name('api.v1.recipes.show');

        Route::get('/recipe-lists', [RecipeListApiController::class, 'publicIndex'])
            ->name('api.v1.recipe-lists.index');
        Route::get('/recipe-lists/{id}', [RecipeListApiController::class, 'show'])
            ->whereNumber('id')
            ->middleware('api_user')
            ->name('api.v1.recipe-lists.show');

        Route::get('/meal-plans/presets', [MealPlanApiController::class, 'presets'])
            ->name('api.v1.meal-plans.presets');
        Route::get('/meal-plans/public', [MealPlanApiController::class, 'publicIndex'])
            ->name('api.v1.meal-plans.public');
        Route::get('/meal-plans/shared/{token}', [MealPlanApiController::class, 'shared'])
            ->name('api.v1.meal-plans.shared');
    });

    Route::middleware(['auth:sanctum', 'throttle:60,1'])->group(function () {
        Route::get('/me/recipes', [RecipeApiController::class, 'mine'])->name('api.v1.me.recipes.index');
        Route::post('/recipes', [RecipeApiController::class, 'store'])->name('api.v1.recipes.store');
        Route::put('/recipes/{recipe}', [RecipeApiController::class, 'update'])
            ->whereNumber('recipe')
            ->name('api.v1.recipes.update');
        Route::post('/recipes/{recipe}/unpublish', [RecipeApiController::class, 'unpublish'])
            ->whereNumber('recipe')
            ->name('api.v1.recipes.unpublish');
        Route::delete('/recipes/{recipe}', [RecipeApiController::class, 'destroy'])
            ->whereNumber('recipe')
            ->name('api.v1.recipes.destroy');
        Route::get('/recipes/{recipe}/revisions', [RecipeApiController::class, 'revisions'])
            ->whereNumber('recipe')
            ->name('api.v1.recipes.revisions.index');
        Route::delete('/recipes/{recipe}/revisions', [RecipeApiController::class, 'clearRevisions'])
            ->whereNumber('recipe')
            ->name('api.v1.recipes.revisions.clear');

        Route::get('/me/recipe-lists', [RecipeListApiController::class, 'mine'])
            ->name('api.v1.me.recipe-lists.index');
        Route::post('/recipe-lists', [RecipeListApiController::class, 'store'])
            ->name('api.v1.recipe-lists.store');
        Route::put('/recipe-lists/{recipeList}', [RecipeListApiController::class, 'update'])
            ->whereNumber('recipeList')
            ->name('api.v1.recipe-lists.update');
        Route::delete('/recipe-lists/{recipeList}', [RecipeListApiController::class, 'destroy'])
            ->whereNumber('recipeList')
            ->name('api.v1.recipe-lists.destroy');
        Route::post('/recipe-lists/{recipeList}/toggle-recipe', [RecipeListApiController::class, 'toggleRecipe'])
            ->whereNumber('recipeList')
            ->name('api.v1.recipe-lists.toggle-recipe');
        Route::post('/recipe-lists/{recipeList}/publish', [RecipeListApiController::class, 'requestPublish'])
            ->whereNumber('recipeList')
            ->name('api.v1.recipe-lists.publish');
        Route::post('/recipe-lists/{recipeList}/unpublish', [RecipeListApiController::class, 'unpublish'])
            ->whereNumber('recipeList')
            ->name('api.v1.recipe-lists.unpublish');

        Route::get('/me/meal-plans', [MealPlanApiController::class, 'mine'])
            ->name('api.v1.me.meal-plans.index');
        Route::post('/meal-plans', [MealPlanApiController::class, 'store'])
            ->name('api.v1.meal-plans.store');
        Route::get('/meal-plans/{mealPlan}', [MealPlanApiController::class, 'show'])
            ->whereNumber('mealPlan')
            ->name('api.v1.meal-plans.show');
        Route::put('/meal-plans/{mealPlan}', [MealPlanApiController::class, 'update'])
            ->whereNumber('mealPlan')
            ->name('api.v1.meal-plans.update');
        Route::delete('/meal-plans/{mealPlan}', [MealPlanApiController::class, 'destroy'])
            ->whereNumber('mealPlan')
            ->name('api.v1.meal-plans.destroy');
        Route::post('/meal-plans/{mealPlan}/toggle-public', [MealPlanApiController::class, 'togglePublic'])
            ->whereNumber('mealPlan')
            ->name('api.v1.meal-plans.toggle-public');
        Route::post('/meal-plans/{mealPlan}/entries', [MealPlanApiController::class, 'storeEntry'])
            ->whereNumber('mealPlan')
            ->name('api.v1.meal-plans.entries.store');
        Route::put('/meal-plans/{mealPlan}/entries/{entry}', [MealPlanApiController::class, 'updateEntry'])
            ->whereNumber('mealPlan')
            ->whereNumber('entry')
            ->name('api.v1.meal-plans.entries.update');
        Route::post('/meal-plans/{mealPlan}/entries/{entry}/toggle', [MealPlanApiController::class, 'toggleEntry'])
            ->whereNumber('mealPlan')
            ->whereNumber('entry')
            ->name('api.v1.meal-plans.entries.toggle');
        Route::delete('/meal-plans/{mealPlan}/entries/{entry}', [MealPlanApiController::class, 'destroyEntry'])
            ->whereNumber('mealPlan')
            ->whereNumber('entry')
            ->name('api.v1.meal-plans.entries.destroy');
        Route::post('/meal-plans/{mealPlan}/random-fill', [MealPlanApiController::class, 'randomFill'])
            ->whereNumber('mealPlan')
            ->name('api.v1.meal-plans.random-fill');

        Route::get('/me/recipe-reports', [RecipeReportApiController::class, 'mine'])
            ->name('api.v1.me.recipe-reports.index');
        Route::post('/recipe-reports', [RecipeReportApiController::class, 'store'])
            ->name('api.v1.recipe-reports.store');
    });

    require __DIR__.'/api-public-civic.php';
});

require __DIR__.'/api-bootstrap.php';
require __DIR__.'/api-civic-crud.php';

// The admin JSON API: Bearer tokens without CSRF, sessions with it.
require __DIR__.'/admin.php';
