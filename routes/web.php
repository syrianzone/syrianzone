<?php

use App\Http\Controllers\AboutController;
use App\Http\Controllers\AmanController;
use App\Http\Controllers\ApiTokenAdminController;
use App\Http\Controllers\AssetUploadController;
use App\Http\Controllers\AtlasController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BoardController;
use App\Http\Controllers\CandidateController;
use App\Http\Controllers\CandidateGroupController;
use App\Http\Controllers\CompassAdminController;
use App\Http\Controllers\CompassController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DevController;
use App\Http\Controllers\DirectorySuggestionAdminController;
use App\Http\Controllers\ExternalDataController;
use App\Http\Controllers\FakeNewsTestController;
use App\Http\Controllers\GovAppController;
use App\Http\Controllers\GovAppsAdminController;
use App\Http\Controllers\GovtCvAdminController;
use App\Http\Controllers\GovtCvController;
use App\Http\Controllers\GovWebController;
use App\Http\Controllers\GuessWhoAdminController;
use App\Http\Controllers\GuessWhoController;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\IncomingSuggestionsAdminController;
use App\Http\Controllers\IndexNowController;
use App\Http\Controllers\LegacyRedirectController;
use App\Http\Controllers\MinistryController;
use App\Http\Controllers\PhonebookAdminController;
use App\Http\Controllers\LlmsTxtController;
use App\Http\Controllers\OgCardController;
use App\Http\Controllers\PhonebookController;
use App\Http\Controllers\PlaceAdminController;
use App\Http\Controllers\PlaceHubController;
use App\Http\Controllers\PlaceController;
use App\Http\Controllers\PollController;
use App\Http\Controllers\PromiseController;
use App\Http\Controllers\PromisesAdminController;
use App\Http\Controllers\Recipes\RecipeAdminPageController;
use App\Http\Controllers\Recipes\RecipePageController;
use App\Http\Controllers\SitemapController;
use App\Http\Controllers\SiteNavigationAdminController;
use App\Http\Controllers\SitePopupAdminController;
use App\Http\Controllers\SyOfficialAdminController;
use App\Http\Controllers\SyOfficialController;
use App\Http\Middleware\FirstPartyAdminTransport;
use App\Models\City;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', [HomeController::class, 'index']);

// Caddy sends traffic only to an app container that answers 200 here.
// deploy.sh creates the draining flag in the outgoing container before it
// stops it, so Caddy moves traffic to the new release first and in-flight
// requests finish instead of being cut.
Route::get('/healthcheck', function () {
    if (file_exists(storage_path('framework/draining'))) {
        return response('draining', 503)->header('Content-Type', 'text/plain');
    }

    return response('OK', 200)->header('Content-Type', 'text/plain');
})->withoutMiddleware('web');

// Generated rather than shipped as a static file: polls and transit cities come
// from the database, so a checked-in sitemap.xml would drift the moment either
// changes. Cached for an hour inside the controller. Outside the web group for
// the same reason as the share cards below: a session cookie on the response
// stops Cloudflare from caching it.
Route::get('/sitemap.xml', [SitemapController::class, 'index'])
    ->withoutMiddleware('web');

Route::get('/sitemap-images.xml', [SitemapController::class, 'images'])
    ->withoutMiddleware('web');

// A Markdown index of the site for language-model tools (see Seo\LlmsTxt).
Route::get('/llms.txt', [LlmsTxtController::class, 'show'])
    ->withoutMiddleware('web');
Route::get('/llms-full.txt', [LlmsTxtController::class, 'showFull'])
    ->withoutMiddleware('web');

// Recipes Markdown exports for language-model tools (outside the web group so
// CDN caching is not suppressed by a session cookie). Static path before {slug}.md.
Route::get('/recipes/llms-full.txt', [RecipePageController::class, 'llmsFull'])
    ->withoutMiddleware('web')
    ->name('recipes.llms-full');
Route::get('/recipes/{slug}.md', [RecipePageController::class, 'markdown'])
    ->where('slug', '[^/]+')
    ->withoutMiddleware('web')
    ->name('recipes.markdown');

// IndexNow ownership verification key file. Answers only when {key} matches
// the configured key; everything else 404s.
Route::get('/{key}.txt', [IndexNowController::class, 'key'])
    ->where('key', '[A-Za-z0-9\-]+')
    ->withoutMiddleware('web');

// Share cards of single records, drawn on demand (see OgCardController). Kept
// out of the web group on purpose: a session cookie on the response would stop
// Cloudflare from caching the image.
Route::get('/og/r/{type}/{key}.{format}', [OgCardController::class, 'show'])
    ->where(['type' => '[a-z-]+', 'key' => '[A-Za-z0-9_\-]+', 'format' => 'png|jpg'])
    ->withoutMiddleware('web')
    ->middleware('throttle:300,1');

Route::get('/syofficial', [SyOfficialController::class, 'index']);
Route::get('/polls', [PollController::class, 'renderIndex']);
Route::get('/polls/{slug}', [PollController::class, 'renderShow']);
Route::get('/polls/{slug}/leaderboard', [PollController::class, 'renderLeaderboard']);

Route::get('/tierlist', [PollController::class, 'renderTierList']);
Route::get('/tierlist/leaderboard', [PollController::class, 'renderTierListLeaderboard']);
Route::get('/compass', [CompassController::class, 'index']);
Route::get('/compass/stats', [CompassController::class, 'stats']);
Route::get('/compass/s/{shareId}', [CompassController::class, 'shared']);
// Promises tracker (عداد الوعود). Unknown or unpublished numbers 404.
Route::get('/promises', [PromiseController::class, 'index']);
Route::get('/promises/suggest', [PromiseController::class, 'suggest']);
Route::get('/promises/{number}', [PromiseController::class, 'show'])->where('number', '[0-9]{1,9}');
// Government officials CVs & movements (السير الذاتية للمسؤولين).
Route::get('/govtcvs', [GovtCvController::class, 'index']);
Route::get('/govtcvs/movements', [GovtCvController::class, 'movements']);
Route::get('/govtcvs/{slug}', [GovtCvController::class, 'show'])->where('slug', '[a-z0-9-]+');
// Syrian ministries, historical portfolios & sovereign bodies (وزارات سوريا).
Route::get('/ministries', [MinistryController::class, 'index']);
Route::get('/ministries/{slug}', [MinistryController::class, 'show'])->where('slug', '[a-z0-9-]+');
// Government Website Observatory (مرصد المواقع الحكومية).
Route::get('/gov-web', [GovWebController::class, 'index'])->name('gov-web.index');
Route::get('/gov-web/{slug}', [GovWebController::class, 'show'])->where('slug', '[a-z0-9-]+')->name('gov-web.show');
Route::get('/priorities', function () {
    return Inertia::render('Priorities/Index');
});
Route::get('/roznama', function () {
    return Inertia::render('Roznama/Index', \App\Support\RoznamaToday::props());
});
Route::get('/roznama/year', function () {
    return Inertia::render('Roznama/Year', ['serverToday' => ['iso' => \App\Support\RoznamaToday::props()['serverToday']['iso']]]);
});
// Muslim Corner hub: one real route per tool, like the games hub. Each tool is
// a self-contained Inertia page under Pages/Muslim/. Legacy shared links that
// used the old ?tab= tabs land on the matching sub-page.
Route::get('/muslim', function () {
    $tab = request()->query('tab');
    if (in_array($tab, ['prayer', 'quran', 'radio'], true)) {
        return redirect("/muslim/{$tab}", 301);
    }

    return Inertia::render('Muslim/Index');
});
Route::get('/muslim/prayer', function () {
    $defaultCity = 'damascus';

    return Inertia::render('Muslim/Prayer/Index', [
        'initialCity' => null,
        'initialCityName' => null,
        'initialPrayer' => \App\Http\Controllers\PrayerController::timingsForGovernorate($defaultCity),
        'monthlyCalendar' => \App\Http\Controllers\PrayerController::monthlyCalendarForGovernorate($defaultCity),
        'qibla' => \App\Http\Controllers\PrayerController::qiblaForGovernorate($defaultCity),
        'todayInfo' => \App\Http\Controllers\PrayerController::todaySyriaInfo(),
    ]);
});
Route::get('/muslim/prayer/{city}', function (string $city) {
    $gov = \App\Support\Facts::governorate($city);
    abort_if($gov === null, 404);
    $id = (string) $gov['id'];

    return Inertia::render('Muslim/Prayer/Index', [
        'initialCity' => $id,
        'initialCityName' => (string) $gov['name_ar'],
        'initialPrayer' => \App\Http\Controllers\PrayerController::timingsForGovernorate($id),
        'monthlyCalendar' => \App\Http\Controllers\PrayerController::monthlyCalendarForGovernorate($id),
        'qibla' => \App\Http\Controllers\PrayerController::qiblaForGovernorate($id),
        'todayInfo' => \App\Http\Controllers\PrayerController::todaySyriaInfo(),
    ]);
})->where('city', '[a-z0-9-]+');
Route::get('/muslim/ramadan', function () {
    $imsakiya = \App\Support\Facts::imsakiya(1448);

    return Inertia::render('Muslim/Ramadan/Index', [
        'meta' => $imsakiya['meta'],
        'images' => \App\Support\Facts::ramadanImages(),
        'todayInfo' => \App\Http\Controllers\PrayerController::todaySyriaInfo(),
    ]);
});
Route::get('/muslim/ramadan/{city}', function (string $city) {
    $gov = \App\Support\Facts::governorate($city);
    abort_if($gov === null, 404);

    $id = (string) $gov['id'];
    $imsakiya = \App\Support\Facts::imsakiya(1448);
    $rows = $imsakiya['governorates'][$id] ?? null;
    abort_if(! is_array($rows), 404);

    $images = \App\Support\Facts::ramadanImages();

    return Inertia::render('Muslim/Ramadan/Show', [
        'city' => [
            'id' => $id,
            'nameAr' => (string) $gov['name_ar'],
            'nameEn' => (string) $gov['name_en'],
            'lat' => (float) $gov['lat'],
            'lng' => (float) $gov['lng'],
        ],
        'meta' => $imsakiya['meta'],
        'rows' => $rows,
        'image' => $images[$id] ?? null,
        'todayInfo' => \App\Http\Controllers\PrayerController::todaySyriaInfo(),
    ]);
})->where('city', '[a-z0-9-]+');
Route::get('/muslim/quran', function () {
    return Inertia::render('Muslim/Quran/Index');
});
Route::get('/muslim/qibla', function () {
    return Inertia::render('Muslim/Qibla/Index');
})->name('muslim.qibla');
Route::get('/muslim/adhkar', function () {
    return Inertia::render('Muslim/Adhkar/Index');
})->name('muslim.adhkar');
Route::get('/muslim/sham', function () {
    return Inertia::render('Muslim/Sham/Index');
})->name('muslim.sham');
Route::get('/muslim/radio', function () {
    return Inertia::render('Muslim/Radio/Index');
});

// Games hub: one real route per game, like /muslim. Each game is a
// self-contained Inertia page under Pages/Games/, and every score is
// device-local — there is no games API and nothing to guard.
Route::get('/games', function () {
    return Inertia::render('Games/Index');
});
Route::get('/games/2048', function () {
    return Inertia::render('Games/2048/Index');
});
Route::get('/games/solitaire', function () {
    return Inertia::render('Games/Solitare/Index');
});
Route::redirect('/games/solitare', '/games/solitaire', 301);
Route::get('/games/tarneeb', function () {
    return Inertia::render('Games/Tarneeb/Index');
});
Route::get('/games/trix', function () {
    return Inertia::render('Games/Trix/Index');
});
Route::get('/games/jisr', function () {
    return Inertia::render('Games/Jisr/Index');
});
Route::get('/games/arbaa', function () {
    return Inertia::render('Games/Arbaa/Index');
});
// Online «الأربعة تربح»: the leaderboard (indexed) and a game or a profile
// (noindex, SeoMeta::NOINDEX_PREFIXES). The JSON API is /api/v1/arbaa.
Route::get('/games/arbaa/leaderboard', [\App\Http\Controllers\ArbaaPageController::class, 'leaderboard']);
Route::get('/games/arbaa/play/{code}', [\App\Http\Controllers\ArbaaPageController::class, 'play'])
    ->where('code', '[a-z0-9]{8}');
Route::get('/games/arbaa/players/{handle}', [\App\Http\Controllers\ArbaaPageController::class, 'player'])
    ->where('handle', '[^/]{1,40}');
Route::get('/games/chess', function () {
    return Inertia::render('Games/Chess/Index');
});
// Online «شطرنج»: the leaderboard (indexed) and a game or a profile
// (noindex, SeoMeta::NOINDEX_PREFIXES). The JSON API is /api/v1/chess.
Route::get('/games/chess/leaderboard', [\App\Http\Controllers\ChessPageController::class, 'leaderboard']);
Route::get('/games/chess/play/{code}', [\App\Http\Controllers\ChessPageController::class, 'play'])
    ->where('code', '[a-z0-9]{8}');
Route::get('/games/chess/players/{handle}', [\App\Http\Controllers\ChessPageController::class, 'player'])
    ->where('handle', '[^/]{1,40}');
Route::get('/games/ludo', function () {
    return Inertia::render('Games/Ludo/Index');
});
Route::get('/games/microbus', function () {
    return Inertia::render('Games/Microbus/Index');
});

Route::get('/games/siniyeh', function () {
    return Inertia::render('Games/Siniyeh/Index');
});
Route::get('/games/kahraba', function () {
    return Inertia::render('Games/Kahraba/Index');
});
Route::get('/games/barsis', function () {
    return Inertia::render('Games/Barsis/Index');
});
Route::get('/games/tawla', function () {
    return Inertia::render('Games/Tawla/Index');
});
// «وجوه الدولة»: the pool of faces is read live from the Government CVs
// tracker, so the page needs a controller rather than a closure.
Route::get('/games/officials', [\App\Http\Controllers\OfficialsGameController::class, 'show']);
// Online «طرنيب», «تركس», «لودو» and «برسيس»: the leaderboard (indexed) and a
// table or a profile (noindex, SeoMeta::NOINDEX_PREFIXES). The JSON API is
// /api/v1/cards.
foreach (['tarneeb', 'trix', 'ludo', 'barsis'] as $cardGame) {
    Route::get("/games/{$cardGame}/leaderboard", [\App\Http\Controllers\CardPageController::class, 'leaderboard'])
        ->defaults('game', $cardGame);
    Route::get("/games/{$cardGame}/play/{code}", [\App\Http\Controllers\CardPageController::class, 'play'])
        ->defaults('game', $cardGame)->where('code', '[a-z0-9]{8}');
    Route::get("/games/{$cardGame}/players/{handle}", [\App\Http\Controllers\CardPageController::class, 'player'])
        ->defaults('game', $cardGame)->where('handle', '[^/]{1,40}');
}
// The games a phone can install as apps of their own (docs/modules/pwa.md).
Route::get('/games/{game}/manifest.json', [\App\Http\Controllers\GameAppController::class, 'manifest'])
    ->withoutMiddleware('web');
Route::get('/phonebook', [PhonebookController::class, 'index']);
Route::get('/shawarma', function () {
    return Inertia::render('Shawarma/Index');
});
Route::get('/justice', function () {
    return Inertia::render('Justice/Index');
});
// «في مثل هذا اليوم»: today is the date in Syria, not the visitor's or the server's.
Route::get('/on-this-day', function () {
    return Inertia::render('OnThisDay/Index', [
        'today' => \App\Http\Controllers\PrayerController::todaySyriaInfo()['iso'],
        'events' => \App\Support\Facts::json('on-this-day'),
    ]);
});
// Syrians abroad: a directory of sources and resources per host country.
Route::get('/abroad', [\App\Http\Controllers\AbroadController::class, 'index']);
Route::get('/abroad/{slug}', [\App\Http\Controllers\AbroadController::class, 'show'])
    ->where('slug', '[a-z0-9-]+');
// Open jobs from the official pages of Syrian institutions, read daily by jobs:sync.
Route::get('/jobs', [\App\Http\Controllers\JobsController::class, 'index']);
// What official channels announced that changes a place, on the map.
Route::get('/news-map', [\App\Http\Controllers\NewsMapController::class, 'index']);
// Syria's national early warning and emergency alerts center (ClimWeb / CAP 1.2).
Route::get('/alerts', [\App\Http\Controllers\EmergencyAlertController::class, 'index'])
    ->middleware('cache.headers:no_store')
    ->name('alerts.index');
Route::get('/alerts/{slug}', [\App\Http\Controllers\EmergencyAlertController::class, 'show'])
    ->middleware('cache.headers:no_store')
    ->where('slug', '[a-z0-9-]+')
    ->name('alerts.show');
// Temporarily disabled while the memorial is under review (data & code preserved):
// Route::get('/martyrs', [\App\Http\Controllers\MartyrsController::class, 'index']);
Route::redirect('/martyrs', '/', 302);
// The story of the liberation battle and the country's reunification, on a relief of Syria.
Route::get('/liberation', [\App\Http\Controllers\LiberationController::class, 'index']);
Route::get('/crossings', function () {
    $data = \App\Models\Crossing::publicDataset();

    return Inertia::render('Crossings/Index', [
        'initialCrossings' => $data['crossings'],
        'crossingsMeta' => $data['meta'],
    ]);
});
Route::get('/crossings/{slug}', function (string $slug) {
    $data = \App\Models\Crossing::publicDataset();
    $found = collect($data['crossings'] ?? [])->firstWhere('slug', $slug);
    abort_if($found === null, 404);

    $governorate = null;
    if (isset($found['lat'], $found['lon'])) {
        $govId = app(\App\Services\Governorates\GovernorateGeometry::class)
            ->governorateIdForPoint((float) $found['lat'], (float) $found['lon']);
        $gov = $govId !== null ? \App\Support\Facts::governorate($govId) : null;
        if ($gov !== null) {
            $governorate = [
                'id' => (string) $gov['id'],
                'nameAr' => (string) $gov['name_ar'],
            ];
        }
    }

    // The other crossings on the same border, filled up from the rest when they are few.
    [$sameBorder, $others] = collect($data['crossings'])
        ->where('slug', '!=', $slug)
        ->partition(fn (array $c): bool => $c['direction'] === $found['direction']);
    $related = $sameBorder->count() >= 4 ? $sameBorder : $sameBorder->concat($others);

    return Inertia::render('Crossings/Show', [
        'slug' => $slug,
        'crossing' => $found,
        'crossingsMeta' => $data['meta'],
        'related' => $related->take(6)->values(),
        'governorate' => $governorate,
    ]);
})->where('slug', '[a-z0-9-]+');
Route::get('/wild', [\App\Http\Controllers\WildlifeController::class, 'index']);
Route::get('/wild/{slug}', [\App\Http\Controllers\WildlifeController::class, 'show'])->where('slug', '[a-z0-9-]+');
Route::get('/ghars', [\App\Http\Controllers\GharsController::class, 'index']);
Route::get('/ghars/advisor', [\App\Http\Controllers\GharsController::class, 'advisor']);
Route::get('/ghars/campaigns', [\App\Http\Controllers\GharsController::class, 'campaigns']);
Route::redirect('/ghars/vegetation', '/atlas/vegetation', 301);
Route::get('/ghars/{slug}', [\App\Http\Controllers\GharsController::class, 'show'])->where('slug', '[a-z0-9-]+');
Route::get('/universities', [\App\Http\Controllers\UniversityController::class, 'index']);
Route::get('/universities/{slug}', [\App\Http\Controllers\UniversityController::class, 'show'])->where('slug', '[a-z0-9-]+');
Route::get('/codex', [\App\Http\Controllers\CodexController::class, 'index']);
Route::get('/codex/projects', [\App\Http\Controllers\CodexController::class, 'projects']);
Route::get('/codex/projects/{slug}', [\App\Http\Controllers\CodexController::class, 'show'])->where('slug', '[a-z0-9-]+');
Route::get('/codex/explore', [\App\Http\Controllers\CodexController::class, 'explore']);
Route::get('/governorates', [\App\Http\Controllers\GovernorateController::class, 'index']);
Route::get('/governorates/{id}', [\App\Http\Controllers\GovernorateController::class, 'show'])->where('id', '[a-z0-9-]+');
Route::get('/governorates/{id}/emergency.vcf', [\App\Http\Controllers\GovernorateController::class, 'emergencyContacts'])->where('id', '[a-z0-9-]+');
Route::get('/about', [AboutController::class, 'index']);
Route::get('/changelog', function () {
    return Inertia::render('Changelog');
});
Route::get('/notifications', [\App\Http\Controllers\NotificationsController::class, 'index']);
Route::get('/stats', [\App\Http\Controllers\StatsController::class, 'index']);
Route::get('/privacy', function () {
    return Inertia::render('Privacy');
});
Route::get('/terms', function () {
    return Inertia::render('Terms');
});
Route::get('/currency', function () {
    return Inertia::render('Currency/Index', [
        'currency' => \App\Support\Facts::currency(),
    ]);
});

// كنوز سوريا: the pieces of Syria's history, wherever they are kept today.
Route::get('/museum', [\App\Http\Controllers\MuseumController::class, 'index']);

Route::get('/syid', [ExternalDataController::class, 'syid']);
Route::redirect('/syid/materials', '/syid', 301);
Route::get('/syid/materials/{file}', [LegacyRedirectController::class, 'syidMaterial'])
    ->where('file', '.*');
Route::get('/syofficial/images/governorates/{file}.webp', [LegacyRedirectController::class, 'syofficialGovernorate'])
    ->where('file', '[^/]+');
Route::get('/syofficial/images/{path}', [LegacyRedirectController::class, 'syofficialImage'])
    ->where('path', '.*');
Route::redirect('/leaderboard', '/tierlist/leaderboard', 301);
Route::redirect('/bingo', '/games', 301);
Route::get('/syid/logo', [ExternalDataController::class, 'syidLogo']);
Route::get('/syid/flag', [ExternalDataController::class, 'syidFlag']);
Route::redirect('/syrian-contributors', '/codex/explore', 301);
Route::get('/sites', [ExternalDataController::class, 'sites']);
Route::redirect('/party', '/', 301);
Route::get('/house', [ExternalDataController::class, 'house']);
Route::get('/house/members/{member_number}', [ExternalDataController::class, 'houseMember'])->where('member_number', '[0-9]+');
Route::get('/alignment', [ExternalDataController::class, 'alignment']);
Route::get('/govapps', [GovAppController::class, 'index']);
Route::get('/govapps/{id}', [GovAppController::class, 'show'])->where('id', '[a-z0-9-]+');
Route::get('/atlas', [AtlasController::class, 'index']);
Route::get('/atlas/nights', [AtlasController::class, 'nights']);
Route::redirect('/population', '/atlas', 301);
Route::get('/atlas/telecom', [AtlasController::class, 'telecom']);
Route::get('/atlas/my-town', [AtlasController::class, 'myTown']);
Route::get('/atlas/vegetation', [AtlasController::class, 'vegetation']);
Route::get('/telecom-map', [AtlasController::class, 'legacyTelecomMap']);

// The music section (/syriafy, legacy /spotify) was removed. Soft-land any
// externally shared links on the homepage instead of returning a hard 404.
Route::redirect('/syriafy', '/', 301);
Route::redirect('/spotify', '/', 301);
Route::get('/syriafy/{any}', fn () => redirect('/', 301))->where('any', '.*');
Route::get('/spotify/{any}', fn () => redirect('/', 301))->where('any', '.*');

Route::redirect('/games/fakenews', '/aman/fakenews', 301);

Route::get('/aman', [AmanController::class, 'index']);
Route::get('/aman/reels', [AmanController::class, 'reels']);
Route::get('/aman/simulator', [AmanController::class, 'simulator']);
Route::get('/aman/fakenews', [FakeNewsTestController::class, 'index']);
// Temporarily disabled: Route::get('/aman/first-aid', [AmanController::class, 'firstAid']);
Route::get('/aman/checklist', [AmanController::class, 'checklist']);

Route::get('/guesswho', [GuessWhoController::class, 'index']);
Route::get('/guesswho/room/{roomCode}', [GuessWhoController::class, 'showRoom']);

Route::get('/transit', function () {
    return Inertia::render('Transit/Index', [
        'cities' => app(\App\Services\Transit\TransitCities::class)->forPage(),
    ]);
});

Route::get('/transit/city/{id}', function ($id) {
    $city = City::find($id);
    abort_unless($city !== null, 404);
    \App\Support\Seo\SeoMeta::remember(request(), 'city', $city);

    // The city list, the city's own payload and its route list travel with the
    // page, so the first HTML names the city and its lines instead of an empty
    // state that fills in after a fetch. All three come from the cached list the
    // API serves, not from a checked-in copy of the cities table.
    $cities = app(\App\Services\Transit\TransitCities::class)->forPage();
    $latestRouteUpdate = \App\Models\Route::whereIn('city_id', City::mapGroup($id))
        ->where('status', 'published')
        ->max('updated_at');
    $parsedDates = array_map(
        fn ($ts) => \Illuminate\Support\Carbon::parse($ts),
        array_filter([$city->updated_at, $latestRouteUpdate]),
    );
    $lastUpdated = $parsedDates !== []
        ? max($parsedDates)->timezone(\App\Support\Facts::syria()['timezone'])->format('Y-m-d')
        : null;

    return Inertia::render('Transit/city/[id]/Index', [
        'id' => $id,
        'cities' => $cities,
        'city' => collect($cities)->firstWhere('id', $id),
        'routes' => app(\App\Services\Transit\PublishedRoutes::class)->forCity($id),
        'lastUpdated' => $lastUpdated,
    ]);
})->where('id', '[a-z0-9\-]+');

Route::get('/transit/city/{id}/map', function ($id) {
    return redirect("/transit/city/{$id}".(request()->getQueryString() ? '?'.request()->getQueryString() : ''), 301);
})->where('id', '[a-z0-9\-]+');

Route::get('/transit/city/{id}/route/{routeId}', function ($id, $routeId) {
    return redirect("/transit/city/{$id}?route={$routeId}", 301);
})->where(['id' => '[a-z0-9\-]+', 'routeId' => '[a-z0-9\-]+']);

Route::get('/transit/studio', function () {
    return Inertia::render('Transit/studio/Index', [
        'cities' => app(\App\Services\Transit\TransitCities::class)->forPage(),
    ]);
});

Route::get('/mishwar', [PlaceController::class, 'renderIndex']);
Route::get('/mishwar/{place}', [PlaceController::class, 'renderShow'])->where('place', '[0-9]+(?:-[^/]*)?');
Route::get('/mishwar/{governorate}', [PlaceHubController::class, 'governorate'])
    ->where('governorate', '[a-z-]+');
Route::get('/mishwar/{governorate}/{category}', [PlaceHubController::class, 'category'])
    ->where(['governorate' => '[a-z-]+', 'category' => '[a-z]+']);
// legacy slug: share links from the first release said /places
Route::get('/places', fn () => redirect('/mishwar'.(request()->getQueryString() ? '?'.request()->getQueryString() : ''), 301));

// The board page is public: guests get a fully customizable board backed by
// localStorage, and only the sync endpoints below require auth.
Route::get('/board', [BoardController::class, 'renderIndex']);

// Wasfatna (وصفاتنا): Syrian recipes hub, cities, randomizer, lists, and meal plans.
// Static prefixes and sub-paths must register before /recipes/{slug}.
Route::get('/recipes', [RecipePageController::class, 'index'])->name('recipes.index');
Route::get('/recipes/cities', [RecipePageController::class, 'cities'])->name('recipes.cities.index');
Route::get('/recipes/cities/{slug}', [RecipePageController::class, 'cityShow'])->name('recipes.cities.show');
Route::get('/recipes/randomizer', [RecipePageController::class, 'randomizer'])->name('recipes.randomizer');
Route::get('/recipes/about', [RecipePageController::class, 'about'])->name('recipes.about');
Route::get('/recipes/lists', [RecipePageController::class, 'listsIndex'])->name('recipes.lists.index');
Route::get('/recipes/lists/{id}', [RecipePageController::class, 'listShow'])
    ->whereNumber('id')
    ->name('recipes.lists.show');
Route::get('/recipes/meal-plans', [RecipePageController::class, 'mealPlansBrowse'])->name('recipes.meal-plans.index');
Route::get('/recipes/meal-plans/shared/{token}', [RecipePageController::class, 'mealPlanShared'])->name('recipes.meal-plans.shared');
Route::get('/recipes/meal-plans/create', [RecipePageController::class, 'mealPlanCreate'])
    ->middleware('auth')
    ->name('recipes.meal-plans.create');
Route::get('/recipes/meal-plans/{mealPlan}', [RecipePageController::class, 'mealPlanShow'])
    ->middleware('auth')
    ->whereNumber('mealPlan')
    ->name('recipes.meal-plans.show');
Route::get('/recipes/authors/{userId}', [RecipePageController::class, 'author'])
    ->whereNumber('userId')
    ->name('recipes.authors.show');
Route::get('/recipes/create', [RecipePageController::class, 'create'])
    ->middleware('auth')
    ->name('recipes.create');
Route::get('/recipes/{slug}/edit', [RecipePageController::class, 'edit'])
    ->middleware('auth')
    ->name('recipes.edit');
Route::get('/recipes/{slug}/variations', [RecipePageController::class, 'variations'])->name('recipes.variations');
Route::get('/recipes/{slug}', [RecipePageController::class, 'show'])->name('recipes.show');

Route::get('/auth/google', [AuthController::class, 'redirectToProvider'])->name('login');
Route::get('/auth/google/callback', [AuthController::class, 'handleProviderCallback']);
Route::post('/logout', [AuthController::class, 'logout']);
Route::get('/dev/impersonate/{role}', [DevController::class, 'impersonate'])->name('dev.impersonate');

Route::middleware('auth:web,sanctum')->group(function () {
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');
});

Route::middleware(['auth:web,sanctum', FirstPartyAdminTransport::class])->group(function () {
    // Cross-section incoming suggestions overview (superadmins + capability-scoped moderators).
    Route::get('/admin/suggestions', [IncomingSuggestionsAdminController::class, 'renderIndex'])
        ->name('admin.suggestions.index');

    // Hosted-file manager. `assets.manage` is granted to the superadmin role
    // through User::effectivePermissions(), so the audience is superadmins.
    Route::middleware('assets_admin')->group(function () {
        Route::get('/admin/assets', [AssetUploadController::class, 'index'])
            ->middleware('assets_admin:assets.manage');
    });

    // Site-wide settings: the homepage popup and the navigation/icon catalogue.
    Route::middleware('site_admin')->group(function () {
        Route::get('/admin/site-popup', [SitePopupAdminController::class, 'renderIndex'])
            ->middleware('site_admin:site.popup');

        Route::get('/admin/navigation', [SiteNavigationAdminController::class, 'renderIndex'])
            ->middleware('site_admin:site.navigation');
    });

    // Agent API tokens (see docs/modules/agent-mcp.md). Open to any account
    // holding a capability, for its own tokens only: a token is clamped to its
    // owner's live permissions, so it can never exceed them. Superadmins manage
    // everyone's. `agent_tokens` also refuses bearer-token callers, so an agent
    // cannot mint itself a wider token.
    Route::middleware(['auth:web,sanctum', 'agent_tokens'])->group(function () {
        Route::get('/admin/api-tokens', [ApiTokenAdminController::class, 'renderIndex']);
    });

    // Polls admin panel lives at /admin/polls (in routes/admin-console.php).
    // Keep legacy create/edit bookmarks redirecting to query params on /admin/polls.
    Route::redirect('/admin/polls/create', '/admin/polls?create-poll=1', 301);
    Route::redirect('/admin/polls/{id}/edit', '/admin/polls?edit-poll={id}', 301);

    // Guess Who content management, gated on `guesswho.manage`, which only the
    // superadmin role holds by default (User::effectivePermissions() resolves
    // the whole catalogue).
    Route::middleware('guesswho_admin')->group(function () {
        Route::get('/admin/guesswho', [GuessWhoAdminController::class, 'renderIndex'])
            ->middleware('guesswho_admin:guesswho.manage');
    });

    Route::middleware('places_admin')->group(function () {
        Route::get('/admin/places', [PlaceAdminController::class, 'renderIndex'])
            ->middleware('places_admin:any');

        // The JSON API lives in routes/admin.php.
    });

    // 3. Transit Admin Panel. The page shell needs any review capability;
    // mutating endpoints require the matching granular transit.* permission.
    // The shell is tagged `any` explicitly because the guard denies an untagged
    // route rather than granting the whole module.
    Route::middleware('transit_admin')->group(function () {
        Route::get('/admin/transit', function () {
            return Inertia::render('Transit/admin/Index');
        })->middleware('transit_admin:any')->name('admin.transit.index');

        Route::get('/transit/admin', function () {
            return Inertia::render('Transit/admin/Index');
        })->middleware('transit_admin:any');

        // The JSON API lives in routes/admin.php.
    });

    // Banning a user is a dashboard action, not a transit one: it is called from
    // resources/js/Pages/Dashboard/Index.tsx. It is authorised by the `users.ban`
    // capability rather than a role list, so it can be granted to one person
    // without granting it to everyone who shares a role.
    //
    // No throttle: picking a limit is an operator decision.

    Route::middleware('syofficial_admin')->group(function () {
        Route::get('/admin/syofficial', [SyOfficialAdminController::class, 'renderIndex'])
            ->middleware('syofficial_admin:any');
    });

    Route::middleware('govapps_admin')->group(function () {
        Route::get('/admin/govapps', [GovAppsAdminController::class, 'renderIndex'])
            ->middleware('govapps_admin:any');
    });

    Route::middleware('phonebook_admin')->group(function () {
        Route::get('/admin/phonebook', [PhonebookAdminController::class, 'renderIndex'])
            ->middleware('phonebook_admin:any');
    });

    Route::middleware('abroad_admin')->group(function () {
        Route::get('/admin/abroad', [\App\Http\Controllers\AbroadAdminController::class, 'renderIndex'])
            ->middleware('abroad_admin:any');
    });

    Route::middleware('jobs_admin')->group(function () {
        Route::get('/admin/jobs', [\App\Http\Controllers\JobsAdminController::class, 'renderIndex'])
            ->middleware('jobs_admin:any');
    });

    Route::middleware('codex_admin')->group(function () {
        Route::get('/admin/codex', [\App\Http\Controllers\Admin\CodexAdminController::class, 'renderIndex'])
            ->middleware('codex_admin:any');
    });

    Route::middleware('martyrs_admin')->group(function () {
        Route::get('/admin/martyrs', [\App\Http\Controllers\MartyrsAdminController::class, 'renderIndex'])
            ->middleware('martyrs_admin:any');
    });

    Route::middleware('justice_admin')->group(function () {
        Route::get('/admin/justice', [\App\Http\Controllers\JusticeAdminController::class, 'renderIndex'])
            ->middleware('justice_admin:any');
    });

    // 7. Compass Admin Panel: anonymised statistics + character roster.
    // The index entry accepts any compass capability so figures/personas-only
    // moderators clicking the sidebar link are redirected to their section
    // instead of hitting a 403.
    Route::middleware('compass_admin')->group(function () {
        Route::get('/admin/compass', [CompassAdminController::class, 'renderIndex'])
            ->middleware('compass_admin:any');
        Route::get('/admin/compass/figures', [CompassAdminController::class, 'renderFigures'])
            ->middleware('compass_admin:compass.figures');
        Route::get('/admin/compass/personas', [CompassAdminController::class, 'renderPersonas'])
            ->middleware('compass_admin:compass.personas');
    });

    // 8. Promises Admin Panel (عداد الوعود): promises, review queue, speakers
    // and sectors. Every route names its capability; `any` is used only on
    // read-only page shells and the speaker search their pickers call.
    Route::middleware('promises_admin')->group(function () {
        Route::get('/admin/promises', [PromisesAdminController::class, 'renderIndex'])
            ->middleware('promises_admin:any');
        Route::get('/admin/promises/new', [PromisesAdminController::class, 'renderEditor'])
            ->middleware('promises_admin:promises.create');
        Route::get('/admin/promises/review', [PromisesAdminController::class, 'renderReview'])
            ->middleware('promises_admin:promises.review');
        Route::get('/admin/promises/speakers', [PromisesAdminController::class, 'renderSpeakers'])
            ->middleware('promises_admin:promises.speakers');
        Route::get('/admin/promises/sectors', [PromisesAdminController::class, 'renderSectors'])
            ->middleware('promises_admin:promises.speakers');
        // A read-only page shell: editors, rulers and reviewers all work from
        // it, and every control on it is gated by its own capability.
        Route::get('/admin/promises/{id}/edit', [PromisesAdminController::class, 'renderEditor'])
            ->whereUuid('id')
            ->middleware('promises_admin:any');
    });

    // 9. GovtCvs Admin Panel (السير الذاتية للمسؤولين): officials, tenures,
    // CVs, official sources, and government office slots.
    Route::middleware('govtcvs_admin')->group(function () {
        Route::get('/admin/govtcvs', [GovtCvAdminController::class, 'renderIndex'])
            ->middleware('govtcvs_admin:any');
        Route::get('/admin/govtcvs/new', [GovtCvAdminController::class, 'renderEditor'])
            ->middleware('govtcvs_admin:govtcvs.create');
        Route::get('/admin/govtcvs/slots', [GovtCvAdminController::class, 'renderSlots'])
            ->middleware('govtcvs_admin:any');
        Route::get('/admin/govtcvs/officials/{id}', [GovtCvAdminController::class, 'renderEditor'])
            ->whereUuid('id')
            ->middleware('govtcvs_admin:any');
    });

    // 10. Recipes Admin Panel (وصفاتنا): moderation, reports, lists, taxonomy,
    // presets, AI assistant, and bulk JSON import.
    Route::middleware('recipes_admin')->group(function () {
        Route::get('/admin/recipes', [RecipeAdminPageController::class, 'index'])
            ->middleware('recipes_admin:any')
            ->name('admin.recipes.index');
    });
});

// The Filament superadmin panel was replaced by the Inertia users console.
Route::redirect('/superadmin', '/admin/users', 301);
Route::redirect('/superadmin/{any}', '/admin/users', 301)->where('any', '.*');

require __DIR__.'/admin-console.php';
require __DIR__.'/admin-users.php';
require __DIR__.'/admin-civic-pages.php';
require __DIR__.'/admin-parity-pages.php';
