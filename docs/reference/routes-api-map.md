# Routes & API Map

Generated from the registered routes by `tests/Feature/Tooling/RouteMapTest.php`; do not edit by hand.
Regenerate with `UPDATE_ROUTE_MAP=1 vendor/bin/pest tests/Feature/Tooling/RouteMapTest.php`.

Request and response shapes live in [api.md](api.md) and the generated [openapi.json](openapi.json).

## API: /api/v1/abroad

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/abroad/countries/{slug}` | `api.v1.abroad.countries.show` | AbroadApiController@country | `throttle:public-api` |
| GET | `/api/v1/abroad/countries` | `api.v1.abroad.countries.index` | AbroadApiController@countries | `throttle:public-api` |
| GET | `/api/v1/abroad/resources` | `api.v1.abroad.resources.index` | AbroadApiController@resources | `throttle:public-api` |

## API: /api/v1/account

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/account` | `api.v1.account.destroy` | DashboardController@deleteAccount | `auth:sanctum`, `throttle:5,1,account-delete` |
| PATCH | `/api/v1/account` | `api.v1.account.update` | DashboardController@updateAccount | `auth:sanctum`, `throttle:20,1,account-update` |
| POST | `/api/v1/account/avatar` | `api.v1.account.avatar.store` | DashboardController@updateAvatar | `auth:sanctum`, `throttle:10,1` |

## API: /api/v1/alerts

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/alerts/active` | `api.v1.alerts.active` | EmergencyAlertsApiController@active | `throttle:public-api` |
| GET | `/api/v1/alerts/{slug}` | `api.v1.alerts.show` | EmergencyAlertsApiController@show | `throttle:public-api` |
| GET | `/api/v1/alerts` | `api.v1.alerts.index` | EmergencyAlertsApiController@index | `throttle:public-api` |

## API: /api/v1/aman

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/aman/stats` | `api.v1.aman.stats` | AmanController@stats | `throttle:60,1,aman-stats` |
| POST | `/api/v1/aman/answer` | `api.v1.aman.answer` | AmanController@recordAnswer | `throttle:120,1` |
| POST | `/api/v1/aman/result` | `api.v1.aman.result` | AmanController@recordResult | `throttle:30,1` |

## API: /api/v1/answers

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/answers` | `api.v1.answers.index` | AnswersController@index | `throttle:60,1` |

## API: /api/v1/app-icon

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/app-icon` | `api.v1.app-icon.show` | AppIconController@show | `throttle:60,1` |

## API: /api/v1/arbaa

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/arbaa/games/{code}` | `api.v1.arbaa.games.show` | ArbaaController@show | `throttle:120,1,arbaa-show` |
| GET | `/api/v1/arbaa/games` | `api.v1.arbaa.games.index` | ArbaaController@lobby | `throttle:60,1,arbaa-lobby` |
| GET | `/api/v1/arbaa/leaderboard` | `api.v1.arbaa.leaderboard` | ArbaaController@leaderboard | `throttle:60,1,arbaa-leaderboard` |
| GET | `/api/v1/arbaa/me` | `api.v1.arbaa.me.show` | ArbaaController@me | `auth:sanctum`, `throttle:60,1,arbaa-me` |
| GET | `/api/v1/arbaa/players/{handle}` | `api.v1.arbaa.players.show` | ArbaaController@player | `throttle:60,1,arbaa-player` |
| POST | `/api/v1/arbaa/games/{code}/cancel` | `api.v1.arbaa.games.cancel` | ArbaaController@cancel | `auth:sanctum`, `throttle:30,1,arbaa-cancel` |
| POST | `/api/v1/arbaa/games/{code}/join` | `api.v1.arbaa.games.join` | ArbaaController@join | `auth:sanctum`, `throttle:30,1,arbaa-join` |
| POST | `/api/v1/arbaa/games/{code}/moves` | `api.v1.arbaa.games.moves.store` | ArbaaController@move | `auth:sanctum`, `throttle:120,1,arbaa-move` |
| POST | `/api/v1/arbaa/games/{code}/resign` | `api.v1.arbaa.games.resign` | ArbaaController@resign | `auth:sanctum`, `throttle:30,1,arbaa-resign` |
| POST | `/api/v1/arbaa/games` | `api.v1.arbaa.games.store` | ArbaaController@store | `auth:sanctum`, `throttle:10,1,arbaa-create` |
| PUT | `/api/v1/arbaa/me` | `api.v1.arbaa.me.update` | ArbaaController@updateMe | `auth:sanctum`, `throttle:10,1,arbaa-handle` |

## API: /api/v1/atlas

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/atlas/environment` | `api.v1.atlas.environment` | AtlasController@environment | `throttle:public-api` |
| GET | `/api/v1/atlas/units/{unit}/history` | `api.v1.atlas.units.history` | AtlasController@history | `throttle:public-api` |
| GET | `/api/v1/atlas/units/{unit}` | `api.v1.atlas.units.show` | AtlasController@unit | `throttle:public-api` |
| GET | `/api/v1/atlas` | `api.v1.atlas.index` | AtlasController@index | `throttle:public-api` |

## API: /api/v1/auth

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| POST | `/api/v1/auth/google/token` | `api.v1.auth.google.token` | AuthController@googleToken | `throttle:20,1` |
| POST | `/api/v1/auth/logout-devices` | `api.v1.auth.logout-devices` | AuthController@apiLogoutAllDevices | `auth:sanctum`, `throttle:10,1` |
| POST | `/api/v1/auth/logout` | `api.v1.auth.logout` | AuthController@apiLogout | `auth:sanctum`, `throttle:30,1` |
| POST | `/api/v1/auth/token/refresh` | `api.v1.auth.token.refresh` | AuthController@refreshToken | `auth:sanctum`, `throttle:10,1` |

## API: /api/v1/board

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/board` | `api.v1.board.show` | BoardController@show | `auth:sanctum`, `throttle:60,1` |
| PUT | `/api/v1/board` | `api.v1.board.update` | BoardController@update | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/bootstrap

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/bootstrap` | `api.v1.bootstrap.show` | BootstrapController@show | `throttle:60,1` |

## API: /api/v1/cards

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/cards/{game}/leaderboard` | `api.v1.cards.leaderboard` | CardController@leaderboard | `throttle:60,1,cards-leaderboard` |
| GET | `/api/v1/cards/{game}/me` | `api.v1.cards.me.show` | CardController@me | `auth:sanctum`, `throttle:60,1,cards-me` |
| GET | `/api/v1/cards/{game}/players/{handle}` | `api.v1.cards.players.show` | CardController@player | `throttle:60,1,cards-player` |
| GET | `/api/v1/cards/{game}/tables/{code}` | `api.v1.cards.tables.show` | CardController@show | `api_user`, `throttle:240,1,cards-show` |
| GET | `/api/v1/cards/{game}/tables` | `api.v1.cards.tables.index` | CardController@lobby | `throttle:60,1,cards-lobby` |
| POST | `/api/v1/cards/{game}/tables/{code}/actions` | `api.v1.cards.tables.actions.store` | CardController@act | `auth:sanctum`, `throttle:120,1,cards-act` |
| POST | `/api/v1/cards/{game}/tables/{code}/cancel` | `api.v1.cards.tables.cancel` | CardController@cancel | `auth:sanctum`, `throttle:30,1,cards-cancel` |
| POST | `/api/v1/cards/{game}/tables/{code}/join` | `api.v1.cards.tables.join` | CardController@join | `auth:sanctum`, `throttle:30,1,cards-join` |
| POST | `/api/v1/cards/{game}/tables/{code}/leave` | `api.v1.cards.tables.leave` | CardController@leave | `auth:sanctum`, `throttle:30,1,cards-leave` |
| POST | `/api/v1/cards/{game}/tables/{code}/reclaim` | `api.v1.cards.tables.reclaim` | CardController@reclaim | `auth:sanctum`, `throttle:30,1,cards-reclaim` |
| POST | `/api/v1/cards/{game}/tables/{code}/start` | `api.v1.cards.tables.start` | CardController@start | `auth:sanctum`, `throttle:30,1,cards-start` |
| POST | `/api/v1/cards/{game}/tables` | `api.v1.cards.tables.store` | CardController@store | `auth:sanctum`, `throttle:10,1,cards-create` |
| PUT | `/api/v1/cards/{game}/me` | `api.v1.cards.me.update` | CardController@updateMe | `auth:sanctum`, `throttle:10,1,cards-handle` |

## API: /api/v1/chess

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/chess/games/{code}/reactions` | `api.v1.chess.games.reactions.index` | ChessReactionController@index | `auth:sanctum`, `throttle:120,1,chess-reactions-read` |
| GET | `/api/v1/chess/games/{code}` | `api.v1.chess.games.show` | ChessController@show | `throttle:120,1,chess-show` |
| GET | `/api/v1/chess/games` | `api.v1.chess.games.index` | ChessController@lobby | `throttle:60,1,chess-lobby` |
| GET | `/api/v1/chess/leaderboard` | `api.v1.chess.leaderboard` | ChessController@leaderboard | `throttle:60,1,chess-leaderboard` |
| GET | `/api/v1/chess/me` | `api.v1.chess.me.show` | ChessController@me | `auth:sanctum`, `throttle:60,1,chess-me` |
| GET | `/api/v1/chess/players/{handle}` | `api.v1.chess.players.show` | ChessController@player | `throttle:60,1,chess-player` |
| POST | `/api/v1/chess/games/{code}/cancel` | `api.v1.chess.games.cancel` | ChessController@cancel | `auth:sanctum`, `throttle:30,1,chess-cancel` |
| POST | `/api/v1/chess/games/{code}/draw` | `api.v1.chess.games.draw` | ChessController@draw | `auth:sanctum`, `throttle:30,1,chess-draw` |
| POST | `/api/v1/chess/games/{code}/join` | `api.v1.chess.games.join` | ChessController@join | `auth:sanctum`, `throttle:30,1,chess-join` |
| POST | `/api/v1/chess/games/{code}/moves` | `api.v1.chess.games.moves.store` | ChessController@move | `auth:sanctum`, `throttle:180,1,chess-move` |
| POST | `/api/v1/chess/games/{code}/reactions` | `api.v1.chess.games.reactions.store` | ChessReactionController@store | `auth:sanctum`, `throttle:12,1,chess-reactions-write` |
| POST | `/api/v1/chess/games/{code}/resign` | `api.v1.chess.games.resign` | ChessController@resign | `auth:sanctum`, `throttle:30,1,chess-resign` |
| POST | `/api/v1/chess/games` | `api.v1.chess.games.store` | ChessController@store | `auth:sanctum`, `throttle:10,1,chess-create` |
| PUT | `/api/v1/chess/me` | `api.v1.chess.me.update` | ChessController@updateMe | `auth:sanctum`, `throttle:10,1,chess-handle` |

## API: /api/v1/codex

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/codex/developers` | `api.v1.codex.developers.index` | CodexApiController@developers | `throttle:public-api` |
| GET | `/api/v1/codex/projects/{slug}` | `api.v1.codex.projects.show` | CodexApiController@showProject | `throttle:public-api` |
| GET | `/api/v1/codex/projects` | `api.v1.codex.projects.index` | CodexApiController@projects | `throttle:public-api` |

## API: /api/v1/compass

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/compass/results/{id}` | `api.v1.compass.results.destroy` | CompassResultController@destroy | `auth:sanctum`, `throttle:60,1` |
| DELETE | `/api/v1/compass/results` | `api.v1.compass.results.destroy-all` | CompassResultController@destroyAll | `auth:sanctum`, `throttle:60,1` |
| DELETE | `/api/v1/compass/stats` | `api.v1.compass.stats.destroy` | CompassStatsController@destroy | `throttle:30,1` |
| GET | `/api/v1/compass/config` | `api.v1.compass.config` | CompassPublicApiController@config | `throttle:public-api` |
| GET | `/api/v1/compass/results` | `api.v1.compass.results.index` | CompassResultController@index | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/compass/shares/{shareId}` | `api.v1.compass.shares.show` | CompassShareController@show | `throttle:30,1` |
| GET | `/api/v1/compass/stats` | `api.v1.compass.stats.index` | CompassPublicApiController@stats | `throttle:public-api` |
| POST | `/api/v1/compass/results` | `api.v1.compass.results.store` | CompassResultController@store | `auth:sanctum`, `throttle:60,1`, `throttle:20,1,compass-results` |
| POST | `/api/v1/compass/shares` | `api.v1.compass.shares.store` | CompassShareController@store | `throttle:30,1` |
| POST | `/api/v1/compass/stats` | `api.v1.compass.stats.store` | CompassStatsController@store | `throttle:30,1`, `api_user`, `throttle:compass-stats` |

## API: /api/v1/contributors

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/contributors/{contributor}` | `api.v1.contributors.show` | ContributorController@show | `throttle:60,1` |
| GET | `/api/v1/contributors` | `api.v1.contributors.index` | ContributorController@index | `throttle:60,1` |

## API: /api/v1/crossings

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/crossings/{slug}` | `api.v1.crossings.show` | CrossingApiController@show | `throttle:public-api` |
| GET | `/api/v1/crossings` | `api.v1.crossings.index` | CrossingApiController@index | `throttle:public-api` |

## API: /api/v1/events

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/events/today` | `api.v1.events.today` | EventsController@today | `throttle:60,1` |

## API: /api/v1/fakenews

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/fakenews/stats` | `api.v1.fakenews.stats` | FakeNewsTestController@stats | `throttle:60,1,fakenews-stats` |
| POST | `/api/v1/fakenews/answer` | `api.v1.fakenews.answer` | FakeNewsTestController@recordAnswer | `throttle:120,1` |
| POST | `/api/v1/fakenews/result` | `api.v1.fakenews.result` | FakeNewsTestController@recordResult | `throttle:30,1` |

## API: /api/v1/feed

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/feed` | `api.v1.feed.show` | FeedController@show | `throttle:60,1` |

## API: /api/v1/games

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/games/officials/stats` | `api.v1.games.officials.stats` | OfficialsGameController@stats | `throttle:60,1,officials-quiz-stats` |
| POST | `/api/v1/games/officials/answer` | `api.v1.games.officials.answer` | OfficialsGameController@recordAnswer | `throttle:180,1` |
| POST | `/api/v1/games/officials/result` | `api.v1.games.officials.result` | OfficialsGameController@recordResult | `throttle:30,1` |

## API: /api/v1/gov-web

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/gov-web/rules` | `api.v1.gov-web.rules` | GovWebApiController@rules | `throttle:public-api` |
| GET | `/api/v1/gov-web/{slug}` | `api.v1.gov-web.show` | GovWebApiController@show | `throttle:public-api` |
| GET | `/api/v1/gov-web` | `api.v1.gov-web.index` | GovWebApiController@index | `throttle:public-api` |

## API: /api/v1/govapps

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/govapps/{id}` | `api.v1.govapps.show` | GovAppsApiController@show | `throttle:public-api` |
| GET | `/api/v1/govapps` | `api.v1.govapps.index` | GovAppsApiController@index | `throttle:public-api` |

## API: /api/v1/governorates

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/governorates/{id}` | `api.v1.governorates.show` | GovernoratesApiController@show | `throttle:public-api` |
| GET | `/api/v1/governorates` | `api.v1.governorates.index` | GovernoratesApiController@index | `throttle:public-api` |

## API: /api/v1/govtcvs

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/govtcvs/movements` | `api.v1.govtcvs.movements` | GovtCvController@apiMovements | `throttle:public-api` |
| GET | `/api/v1/govtcvs/options` | `api.v1.govtcvs.options` | GovtCvController@apiOptions | `throttle:public-api` |
| GET | `/api/v1/govtcvs/{slug}` | `api.v1.govtcvs.show` | GovtCvController@apiShow | `throttle:public-api` |
| GET | `/api/v1/govtcvs` | `api.v1.govtcvs.index` | GovtCvController@apiIndex | `throttle:public-api` |

## API: /api/v1/guesswho

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/guesswho/rooms/{roomCode}/state` | `api.v1.guesswho.rooms.state` | GuessWhoController@state | `throttle:60,1` |
| POST | `/api/v1/guesswho/broadcasting/auth` | `api.v1.guesswho.broadcasting.auth` | GuessWhoController@authenticateBroadcasting | `throttle:30,1` |
| POST | `/api/v1/guesswho/rooms/{roomCode}/actions` | `api.v1.guesswho.rooms.actions.store` | GuessWhoController@action | `throttle:120,1` |
| POST | `/api/v1/guesswho/rooms/{roomCode}/join` | `api.v1.guesswho.rooms.join` | GuessWhoController@joinRoom | `throttle:30,1` |
| POST | `/api/v1/guesswho/rooms` | `api.v1.guesswho.rooms.store` | GuessWhoController@createRoom | `throttle:10,1` |

## API: /api/v1/guides

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/guides` | `api.v1.guides.index` | PlaceDiscoveryController@guides | `api_user`, `throttle:60,1` |

## API: /api/v1/hotels

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/hotels/map` | `api.v1.hotels.map` | HotelController@mapData | `api_user`, `throttle:60,1` |
| GET | `/api/v1/hotels/{id}` | `api.v1.hotels.show` | HotelController@show | `api_user`, `throttle:60,1` |
| GET | `/api/v1/hotels` | `api.v1.hotels.index` | HotelController@index | `api_user`, `throttle:60,1` |

## API: /api/v1/house

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/house/members/{member_number}` | `api.v1.house.members.show` | HouseApiController@show | `throttle:public-api` |
| GET | `/api/v1/house/members` | `api.v1.house.members.index` | HouseApiController@index | `throttle:public-api` |

## API: /api/v1/jobs

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/jobs` | `api.v1.jobs.index` | JobsApiController@index | `throttle:public-api` |

## API: /api/v1/justice

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/justice` | `api.v1.justice.index` | CivicContentApiController@justice | `throttle:public-api` |

## API: /api/v1/me

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/me/meal-plans` | `api.v1.me.meal-plans.index` | MealPlanApiController@mine | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/me/recipe-lists` | `api.v1.me.recipe-lists.index` | RecipeListApiController@mine | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/me/recipe-reports` | `api.v1.me.recipe-reports.index` | RecipeReportApiController@mine | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/me/recipes` | `api.v1.me.recipes.index` | RecipeApiController@mine | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/meal-plans

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/meal-plans/{mealPlan}/entries/{entry}` | `api.v1.meal-plans.entries.destroy` | MealPlanApiController@destroyEntry | `auth:sanctum`, `throttle:60,1` |
| DELETE | `/api/v1/meal-plans/{mealPlan}` | `api.v1.meal-plans.destroy` | MealPlanApiController@destroy | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/meal-plans/presets` | `api.v1.meal-plans.presets` | MealPlanApiController@presets | `throttle:60,1` |
| GET | `/api/v1/meal-plans/public` | `api.v1.meal-plans.public` | MealPlanApiController@publicIndex | `throttle:60,1` |
| GET | `/api/v1/meal-plans/shared/{token}` | `api.v1.meal-plans.shared` | MealPlanApiController@shared | `throttle:60,1` |
| GET | `/api/v1/meal-plans/{mealPlan}` | `api.v1.meal-plans.show` | MealPlanApiController@show | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/meal-plans/{mealPlan}/entries/{entry}/toggle` | `api.v1.meal-plans.entries.toggle` | MealPlanApiController@toggleEntry | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/meal-plans/{mealPlan}/entries` | `api.v1.meal-plans.entries.store` | MealPlanApiController@storeEntry | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/meal-plans/{mealPlan}/random-fill` | `api.v1.meal-plans.random-fill` | MealPlanApiController@randomFill | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/meal-plans/{mealPlan}/toggle-public` | `api.v1.meal-plans.toggle-public` | MealPlanApiController@togglePublic | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/meal-plans` | `api.v1.meal-plans.store` | MealPlanApiController@store | `auth:sanctum`, `throttle:60,1` |
| PUT | `/api/v1/meal-plans/{mealPlan}/entries/{entry}` | `api.v1.meal-plans.entries.update` | MealPlanApiController@updateEntry | `auth:sanctum`, `throttle:60,1` |
| PUT | `/api/v1/meal-plans/{mealPlan}` | `api.v1.meal-plans.update` | MealPlanApiController@update | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/metrics

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/metrics` | `api.v1.metrics.index` | MetricsController@index | `throttle:10,1` |

## API: /api/v1/ministries

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/ministries/{slug}` | `api.v1.ministries.show` | MinistriesApiController@show | `throttle:public-api` |
| GET | `/api/v1/ministries` | `api.v1.ministries.index` | MinistriesApiController@index | `throttle:public-api` |

## API: /api/v1/my

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/my/place-photos/{id}` | `api.v1.my.place-photos.destroy` | PlaceController@deletePhoto | `auth:sanctum`, `throttle:20,60` |
| DELETE | `/api/v1/my/places/{id}` | `api.v1.my.places.destroy` | PlaceController@destroy | `auth:sanctum`, `throttle:20,60` |
| GET | `/api/v1/my/places` | `api.v1.my.places.index` | PlaceController@mine | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/my/saves` | `api.v1.my.saves.index` | PlaceEngagementController@mySaves | `auth:sanctum`, `throttle:60,1` |
| PATCH | `/api/v1/my/places/{id}/location` | `api.v1.my.places.location.update` | PlaceController@updateLocation | `auth:sanctum`, `throttle:20,60` |
| PATCH | `/api/v1/my/places/{id}` | `api.v1.my.places.update` | PlaceController@updateDetails | `auth:sanctum`, `throttle:20,60` |
| POST | `/api/v1/my/place-photos/{id}/rotate` | `api.v1.my.place-photos.rotate` | PlaceController@rotatePhoto | `auth:sanctum`, `throttle:20,60` |
| POST | `/api/v1/my/places/{id}/photos` | `api.v1.my.places.photos.store` | PlaceController@addPhoto | `auth:sanctum`, `throttle:20,60` |
| POST | `/api/v1/my/places/{id}/resubmit` | `api.v1.my.places.resubmit` | PlaceController@resubmit | `auth:sanctum`, `throttle:20,60` |

## API: /api/v1/navigation

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/navigation` | `api.v1.navigation.show` | SiteNavigationAdminController@show | `api_user`, `throttle:60,1` |

## API: /api/v1/news-stories

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/news-stories` | `api.v1.news-stories.index` | NewsStoriesApiController@index | `throttle:public-api` |

## API: /api/v1/phonebook

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/phonebook` | `api.v1.phonebook.index` | PhonebookApiController@index | `throttle:public-api` |

## API: /api/v1/places

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/places/{id}/save` | `api.v1.places.save.destroy` | PlaceEngagementController@unsave | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/places/geocode` | `api.v1.places.geocode` | PlaceController@geocode | `api_user`, `throttle:60,1`, `throttle:places-geocode` |
| GET | `/api/v1/places/map` | `api.v1.places.map` | PlaceController@mapData | `api_user`, `throttle:60,1` |
| GET | `/api/v1/places/nearby` | `api.v1.places.nearby` | PlaceController@nearby | `api_user`, `throttle:60,1` |
| GET | `/api/v1/places/photos` | `api.v1.places.photos` | PlaceDiscoveryController@photos | `api_user`, `throttle:60,1` |
| GET | `/api/v1/places/{id}` | `api.v1.places.show` | PlaceController@show | `api_user`, `throttle:60,1` |
| GET | `/api/v1/places` | `api.v1.places.index` | PlaceController@index | `api_user`, `throttle:60,1` |
| POST | `/api/v1/places/{id}/edit-suggestions` | `api.v1.places.edit-suggestions.store` | PlaceEditSuggestionController@store | `auth:sanctum`, `throttle:15,60` |
| POST | `/api/v1/places/{id}/report` | `api.v1.places.report.store` | PlaceReportController@store | `auth:sanctum`, `throttle:10,60` |
| POST | `/api/v1/places/{id}/save` | `api.v1.places.save.store` | PlaceEngagementController@save | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/places` | `api.v1.places.store` | PlaceController@store | `auth:sanctum`, `throttle:places-submit` |

## API: /api/v1/polls

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/polls/{idOrSlug}/ballots` | `api.v1.polls.ballots.index` | VotingDataController@ballots | `api_user`, `throttle:public-api` |
| GET | `/api/v1/polls/{idOrSlug}/candidates` | `api.v1.polls.candidates.index` | VotingDataController@candidates | `api_user`, `throttle:public-api` |
| GET | `/api/v1/polls/{idOrSlug}/leaderboard` | `api.v1.polls.leaderboard` | PollController@leaderboard | `api_user`, `throttle:public-api` |
| GET | `/api/v1/polls/{idOrSlug}/scores` | `api.v1.polls.scores.index` | VotingDataController@scores | `api_user`, `throttle:public-api` |
| GET | `/api/v1/polls/{idOrSlug}` | `api.v1.polls.show` | PollController@show | `api_user`, `throttle:public-api` |
| GET | `/api/v1/polls` | `api.v1.polls.index` | VotingDataController@index | `api_user`, `throttle:public-api` |
| POST | `/api/v1/polls/{idOrSlug}/ballots` | `api.v1.polls.ballots.store` | PollController@submit | `api_user`, `throttle:voting` |

## API: /api/v1/prayer-times

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/prayer-times` | `api.v1.prayer-times.show` | PrayerController@show | `throttle:60,1` |

## API: /api/v1/priorities

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/priorities` | `api.v1.priorities.index` | CivicContentApiController@priorities | `throttle:public-api` |

## API: /api/v1/promises

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/promises/options` | `api.v1.promises.options` | PromisesPublicApiController@options | `throttle:public-api` |
| GET | `/api/v1/promises/speakers` | `api.v1.promises.speakers` | PromiseController@speakers | `throttle:public-api` |
| GET | `/api/v1/promises/{number}` | `api.v1.promises.show` | PromisesPublicApiController@show | `throttle:public-api` |
| GET | `/api/v1/promises` | `api.v1.promises.index` | PromisesPublicApiController@index | `throttle:public-api` |
| POST | `/api/v1/promises/{number}/reports` | `api.v1.promises.reports.store` | PromiseController@storeReport | `auth:sanctum`, `throttle:20,60` |
| POST | `/api/v1/promises/{number}/vote` | `api.v1.promises.vote` | PromiseController@vote | `api_user`, `throttle:promise-voting` |
| POST | `/api/v1/promises` | `api.v1.promises.store` | PromiseController@storeSuggestion | `auth:sanctum`, `throttle:10,60` |

## API: /api/v1/push-subscription

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| PUT | `/api/v1/push-subscription` | `api.v1.push-subscription.update` | NotificationsController@update | `throttle:60,1,push-subscription` |

## API: /api/v1/quran-bookmarks

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/quran-bookmarks/{surah}/{ayah}` | `api.v1.quran-bookmarks.destroy` | QuranBookmarkController@destroy | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/quran-bookmarks` | `api.v1.quran-bookmarks.index` | QuranBookmarkController@index | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/quran-bookmarks` | `api.v1.quran-bookmarks.store` | QuranBookmarkController@store | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/recipe-lists

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/recipe-lists/{recipeList}` | `api.v1.recipe-lists.destroy` | RecipeListApiController@destroy | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/recipe-lists/{id}` | `api.v1.recipe-lists.show` | RecipeListApiController@show | `throttle:60,1`, `api_user` |
| GET | `/api/v1/recipe-lists` | `api.v1.recipe-lists.index` | RecipeListApiController@publicIndex | `throttle:60,1` |
| POST | `/api/v1/recipe-lists/{recipeList}/publish` | `api.v1.recipe-lists.publish` | RecipeListApiController@requestPublish | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/recipe-lists/{recipeList}/toggle-recipe` | `api.v1.recipe-lists.toggle-recipe` | RecipeListApiController@toggleRecipe | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/recipe-lists/{recipeList}/unpublish` | `api.v1.recipe-lists.unpublish` | RecipeListApiController@unpublish | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/recipe-lists` | `api.v1.recipe-lists.store` | RecipeListApiController@store | `auth:sanctum`, `throttle:60,1` |
| PUT | `/api/v1/recipe-lists/{recipeList}` | `api.v1.recipe-lists.update` | RecipeListApiController@update | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/recipe-reports

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| POST | `/api/v1/recipe-reports` | `api.v1.recipe-reports.store` | RecipeReportApiController@store | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/recipes

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/recipes/{recipe}/revisions` | `api.v1.recipes.revisions.clear` | RecipeApiController@clearRevisions | `auth:sanctum`, `throttle:60,1` |
| DELETE | `/api/v1/recipes/{recipe}` | `api.v1.recipes.destroy` | RecipeApiController@destroy | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/recipes/authors/{userId}` | `api.v1.recipes.author` | RecipeApiController@author | `throttle:60,1` |
| GET | `/api/v1/recipes/cities` | `api.v1.recipes.cities` | RecipeApiController@cities | `throttle:60,1` |
| GET | `/api/v1/recipes/ingredients` | `api.v1.recipes.ingredients` | RecipeApiController@ingredients | `throttle:60,1` |
| GET | `/api/v1/recipes/tags` | `api.v1.recipes.tags` | RecipeApiController@tags | `throttle:60,1` |
| GET | `/api/v1/recipes/today` | `api.v1.recipes.today` | RecipeApiController@ofTheDay | `throttle:60,1` |
| GET | `/api/v1/recipes/{recipe}/revisions` | `api.v1.recipes.revisions.index` | RecipeApiController@revisions | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/recipes/{slug}/variations` | `api.v1.recipes.variations` | RecipeApiController@variations | `throttle:60,1` |
| GET | `/api/v1/recipes/{slug}` | `api.v1.recipes.show` | RecipeApiController@show | `throttle:60,1`, `api_user` |
| GET | `/api/v1/recipes` | `api.v1.recipes.index` | RecipeApiController@index | `throttle:60,1` |
| POST | `/api/v1/recipes/random` | `api.v1.recipes.random` | RecipeApiController@random | `throttle:60,1` |
| POST | `/api/v1/recipes/{recipe}/unpublish` | `api.v1.recipes.unpublish` | RecipeApiController@unpublish | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/recipes` | `api.v1.recipes.store` | RecipeApiController@store | `auth:sanctum`, `throttle:60,1` |
| PUT | `/api/v1/recipes/{recipe}` | `api.v1.recipes.update` | RecipeApiController@update | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/search

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/search/global` | `api.v1.search.global` | GlobalSearchController@search | `throttle:60,1` |

## API: /api/v1/sites

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/sites/{slug}` | `api.v1.sites.show` | SyrianSiteApiController@show | `throttle:public-api` |
| GET | `/api/v1/sites` | `api.v1.sites.index` | SyrianSiteApiController@index | `throttle:public-api` |

## API: /api/v1/suggestions

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| POST | `/api/v1/suggestions/{module}` | `api.v1.suggestions.store` | DirectorySuggestionController@store | `auth:sanctum`, `throttle:15,60` |

## API: /api/v1/syofficial

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/syofficial` | `api.v1.syofficial.index` | SyOfficialApiController@index | `throttle:public-api` |

## API: /api/v1/transit

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/transit/studio/routes/{id}` | `api.v1.transit.studio.routes.destroy` | TransitStudioController@destroy | `auth:sanctum`, `throttle:10,1` |
| GET | `/api/v1/transit/cities/{id}/map-data` | `api.v1.transit.cities.map-data` | TransitController@getMapData | `throttle:60,1` |
| GET | `/api/v1/transit/cities/{id}/routes` | `api.v1.transit.cities.routes.index` | TransitController@getRoutes | `throttle:60,1` |
| GET | `/api/v1/transit/cities` | `api.v1.transit.cities.index` | TransitController@getCities | `throttle:60,1` |
| GET | `/api/v1/transit/pois` | `api.v1.transit.pois.index` | PoiSearchController@search | `throttle:60,1` |
| GET | `/api/v1/transit/search` | `api.v1.transit.search` | TransitController@search | `throttle:60,1` |
| GET | `/api/v1/transit/stops/nearby` | `api.v1.transit.stops.nearby` | TransitController@getNearbyStops | `throttle:60,1` |
| GET | `/api/v1/transit/studio/routes/{id}/from-route` | `api.v1.transit.studio.routes.from-route` | TransitStudioController@showForEdit | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/transit/studio/routes/{id}` | `api.v1.transit.studio.routes.show` | TransitStudioController@show | `auth:sanctum`, `throttle:60,1` |
| GET | `/api/v1/transit/studio/routes` | `api.v1.transit.studio.routes.index` | TransitStudioController@index | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/transit/studio/routes` | `api.v1.transit.studio.routes.store` | TransitStudioController@store | `auth:sanctum`, `throttle:studio-submit` |
| PUT | `/api/v1/transit/studio/routes/{id}` | `api.v1.transit.studio.routes.update` | TransitStudioController@update | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/universities

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/universities/{slug}` | `api.v1.universities.show` | UniversitiesApiController@show | `throttle:public-api` |
| GET | `/api/v1/universities` | `api.v1.universities.index` | UniversitiesApiController@index | `throttle:public-api` |

## API: /api/v1/user

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/user/radio-usage` | `api.v1.user.radio-usage.destroy` | RadioUsageController@clear | `auth:sanctum`, `throttle:10,1` |
| GET | `/api/v1/user` | `api.v1.user.show` | AuthController@currentUser | `auth:sanctum`, `throttle:60,1` |
| PATCH | `/api/v1/user/settings` | `api.v1.user.settings.update` | UserSettingsController@update | `auth:sanctum`, `throttle:60,1` |
| POST | `/api/v1/user/radio-usage` | `api.v1.user.radio-usage.store` | RadioUsageController@add | `auth:sanctum`, `throttle:60,1` |

## API: /api/v1/weather

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/weather` | `api.v1.weather.show` | WeatherController@show | `throttle:60,1` |

## API: /api/v1/wildlife

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/wildlife/{slug}` | `api.v1.wildlife.show` | WildlifeApiController@show | `throttle:public-api` |
| GET | `/api/v1/wildlife` | `api.v1.wildlife.index` | WildlifeApiController@index | `throttle:public-api` |

## Admin API: /api/v1/admin/abroad

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/abroad/suggestions` | `api.v1.admin.abroad.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:any` |
| PATCH | `/api/v1/admin/abroad/resources/{slug}/toggle` | `api.v1.admin.abroad.resources.toggle` | AbroadAdminController@toggleResource | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:abroad.toggle` |
| POST | `/api/v1/admin/abroad/countries` | `api.v1.admin.abroad.countries.store` | AbroadAdminController@storeCountry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:abroad.create` |
| POST | `/api/v1/admin/abroad/resources` | `api.v1.admin.abroad.resources.store` | AbroadAdminController@storeResource | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:abroad.create` |
| POST | `/api/v1/admin/abroad/suggestions/{id}/accept` | `api.v1.admin.abroad.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:abroad.edit` |
| POST | `/api/v1/admin/abroad/suggestions/{id}/dismiss` | `api.v1.admin.abroad.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:abroad.edit` |
| PUT | `/api/v1/admin/abroad/resources/{slug}` | `api.v1.admin.abroad.resources.update` | AbroadAdminController@updateResource | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `abroad_admin`, `abroad_admin:abroad.edit` |

## Admin API: /api/v1/admin/api-tokens

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/api-tokens/{id}` | `api.v1.admin.api-tokens.destroy` | ApiTokenAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `agent_tokens` |
| POST | `/api/v1/admin/api-tokens` | `api.v1.admin.api-tokens.store` | ApiTokenAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `agent_tokens` |

## Admin API: /api/v1/admin/assets

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/assets/delete` | `api.v1.admin.assets.destroy` | AssetUploadController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `assets_admin`, `assets_admin:assets.manage` |
| GET | `/api/v1/admin/assets/list` | `api.v1.admin.assets.index` | AssetUploadController@list | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `assets_admin`, `assets_admin:assets.manage` |
| POST | `/api/v1/admin/assets/upload` | `api.v1.admin.assets.store` | AssetUploadController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `assets_admin`, `assets_admin:assets.manage` |

## Admin API: /api/v1/admin/codex

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/codex/projects/{id}` | `api.v1.admin.codex.projects.destroy` | CodexAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:codex.delete` |
| GET | `/api/v1/admin/codex/projects` | `api.v1.admin.codex.projects.index` | CodexAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:any` |
| GET | `/api/v1/admin/codex/suggestions` | `api.v1.admin.codex.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:any` |
| PATCH | `/api/v1/admin/codex/projects/{id}/toggle` | `api.v1.admin.codex.projects.toggle` | CodexAdminController@toggle | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:codex.toggle` |
| POST | `/api/v1/admin/codex/projects` | `api.v1.admin.codex.projects.store` | CodexAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:codex.create` |
| POST | `/api/v1/admin/codex/suggestions/{id}/accept` | `api.v1.admin.codex.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:codex.edit` |
| POST | `/api/v1/admin/codex/suggestions/{id}/dismiss` | `api.v1.admin.codex.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:codex.edit` |
| PUT | `/api/v1/admin/codex/projects/{id}` | `api.v1.admin.codex.projects.update` | CodexAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `codex_admin`, `codex_admin:codex.edit` |

## Admin API: /api/v1/admin/compass

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/compass/figures/{id}` | `api.v1.admin.compass.figures.destroy` | CompassAdminController@destroyFigure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.figures` |
| DELETE | `/api/v1/admin/compass/personas/{id}` | `api.v1.admin.compass.personas.destroy` | CompassAdminController@destroyPersona | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.personas` |
| GET | `/api/v1/admin/compass/figures` | `api.v1.admin.compass.figures.index` | CompassAdminController@figuresList | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.figures` |
| GET | `/api/v1/admin/compass/personas` | `api.v1.admin.compass.personas.index` | CompassAdminController@personasList | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.personas` |
| PATCH | `/api/v1/admin/compass/figures/{id}/toggle` | `api.v1.admin.compass.figures.toggle` | CompassAdminController@toggleFigure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.figures` |
| PATCH | `/api/v1/admin/compass/personas/{id}/toggle` | `api.v1.admin.compass.personas.toggle` | CompassAdminController@togglePersona | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.personas` |
| POST | `/api/v1/admin/compass/figures/upload-image` | `api.v1.admin.compass.figures.upload-image` | CompassAdminController@uploadFigureImage | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.figures` |
| POST | `/api/v1/admin/compass/figures` | `api.v1.admin.compass.figures.store` | CompassAdminController@storeFigure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.figures` |
| POST | `/api/v1/admin/compass/personas` | `api.v1.admin.compass.personas.store` | CompassAdminController@storePersona | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.personas` |
| PUT | `/api/v1/admin/compass/figures/{id}` | `api.v1.admin.compass.figures.update` | CompassAdminController@updateFigure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.figures` |
| PUT | `/api/v1/admin/compass/personas/{id}` | `api.v1.admin.compass.personas.update` | CompassAdminController@updatePersona | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `compass_admin`, `compass_admin:compass.personas` |

## Admin API: /api/v1/admin/crossings

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/crossings/{id}` | `api.v1.admin.crossings.destroy` | CrossingAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| GET | `/api/v1/admin/crossings` | `api.v1.admin.crossings.index` | CrossingAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| POST | `/api/v1/admin/crossings` | `api.v1.admin.crossings.store` | CrossingAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| PUT | `/api/v1/admin/crossings/{id}` | `api.v1.admin.crossings.update` | CrossingAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |

## Admin API: /api/v1/admin/directories

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/directories/host-lookup` | `api.v1.admin.directories.host-lookup` | DirectoryParityAdminController@hostLookup | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| GET | `/api/v1/admin/directories/parity-audit` | `api.v1.admin.directories.parity-audit` | DirectoryParityAdminController@parityAudit | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |

## Admin API: /api/v1/admin/gov-web

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/gov-web/sites/{slug}` | `api.v1.admin.gov-web.sites.show` | GovWebAdminController@show | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govweb_admin`, `govweb_admin:any` |
| GET | `/api/v1/admin/gov-web/sites` | `api.v1.admin.gov-web.sites.index` | GovWebAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govweb_admin`, `govweb_admin:any` |
| POST | `/api/v1/admin/gov-web/sites/{slug}/audits` | `api.v1.admin.gov-web.sites.audits.store` | GovWebAdminController@recordAudit | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govweb_admin`, `govweb_admin:govweb.scan` |
| POST | `/api/v1/admin/gov-web/sites` | `api.v1.admin.gov-web.sites.upsert` | GovWebAdminController@upsert | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govweb_admin`, `govweb_admin:govweb.edit` |
| POST | `/api/v1/admin/gov-web/sync` | `api.v1.admin.gov-web.sync` | GovWebAdminController@sync | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govweb_admin`, `govweb_admin:govweb.scan` |
| PUT | `/api/v1/admin/gov-web/sites/{slug}/manual-checks` | `api.v1.admin.gov-web.sites.manual-checks.update` | GovWebAdminController@updateManualChecks | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govweb_admin`, `govweb_admin:govweb.edit` |

## Admin API: /api/v1/admin/govapps

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/govapps/{id}` | `api.v1.admin.govapps.destroy` | GovAppsAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.delete` |
| GET | `/api/v1/admin/govapps/suggestions` | `api.v1.admin.govapps.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:any` |
| PATCH | `/api/v1/admin/govapps/{id}/toggle` | `api.v1.admin.govapps.toggle` | GovAppsAdminController@toggle | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.toggle` |
| POST | `/api/v1/admin/govapps/reorder` | `api.v1.admin.govapps.reorder` | GovAppsAdminController@reorder | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.reorder` |
| POST | `/api/v1/admin/govapps/suggestions/{id}/accept` | `api.v1.admin.govapps.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.edit` |
| POST | `/api/v1/admin/govapps/suggestions/{id}/dismiss` | `api.v1.admin.govapps.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.edit` |
| POST | `/api/v1/admin/govapps/{id}/restore` | `api.v1.admin.govapps.restore` | GovAppsAdminController@restore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.delete` |
| POST | `/api/v1/admin/govapps` | `api.v1.admin.govapps.store` | GovAppsAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.create` |
| PUT | `/api/v1/admin/govapps/{id}` | `api.v1.admin.govapps.update` | GovAppsAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govapps_admin`, `govapps_admin:govapps.edit` |

## Admin API: /api/v1/admin/govtcvs

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/govtcvs/cv-entries/{entryId}` | `api.v1.admin.govtcvs.cv-entries.destroy` | GovtCvAdminController@destroyCvEntry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| DELETE | `/api/v1/admin/govtcvs/evidence/{evidenceId}` | `api.v1.admin.govtcvs.evidence.destroy` | GovtCvAdminController@destroyEvidence | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| DELETE | `/api/v1/admin/govtcvs/officials/{id}` | `api.v1.admin.govtcvs.officials.destroy` | GovtCvAdminController@destroyOfficial | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.delete` |
| DELETE | `/api/v1/admin/govtcvs/slots/{id}` | `api.v1.admin.govtcvs.slots.destroy` | GovtCvAdminController@destroySlot | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |
| DELETE | `/api/v1/admin/govtcvs/tenures/{tenureId}` | `api.v1.admin.govtcvs.tenures.destroy` | GovtCvAdminController@destroyTenure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| GET | `/api/v1/admin/govtcvs/officials/{id}` | `api.v1.admin.govtcvs.officials.show` | GovtCvAdminController@getOfficial | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/api/v1/admin/govtcvs/officials` | `api.v1.admin.govtcvs.officials.index` | GovtCvAdminController@listOfficials | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/api/v1/admin/govtcvs/options` | `api.v1.admin.govtcvs.options` | GovtCvAdminController@options | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/api/v1/admin/govtcvs/slots` | `api.v1.admin.govtcvs.slots.index` | GovtCvAdminController@listSlots | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/api/v1/admin/govtcvs/suggestions` | `api.v1.admin.govtcvs.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:any` |
| PATCH | `/api/v1/admin/govtcvs/officials/{id}/archive` | `api.v1.admin.govtcvs.officials.archive` | GovtCvAdminController@archiveOfficial | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.publish` |
| PATCH | `/api/v1/admin/govtcvs/officials/{id}/publish` | `api.v1.admin.govtcvs.officials.publish` | GovtCvAdminController@publishOfficial | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.publish` |
| POST | `/api/v1/admin/govtcvs/officials/{id}/cv-entries/reorder` | `api.v1.admin.govtcvs.cv-entries.reorder` | GovtCvAdminController@reorderCvEntries | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| POST | `/api/v1/admin/govtcvs/officials/{id}/cv-entries` | `api.v1.admin.govtcvs.cv-entries.store` | GovtCvAdminController@storeCvEntry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| POST | `/api/v1/admin/govtcvs/officials/{id}/evidence` | `api.v1.admin.govtcvs.evidence.store` | GovtCvAdminController@storeEvidence | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| POST | `/api/v1/admin/govtcvs/officials/{id}/portrait` | `api.v1.admin.govtcvs.officials.portrait` | GovtCvAdminController@uploadPortrait | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| POST | `/api/v1/admin/govtcvs/officials/{id}/tenures` | `api.v1.admin.govtcvs.tenures.store` | GovtCvAdminController@storeTenure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| POST | `/api/v1/admin/govtcvs/officials` | `api.v1.admin.govtcvs.officials.store` | GovtCvAdminController@storeOfficial | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.create` |
| POST | `/api/v1/admin/govtcvs/slots` | `api.v1.admin.govtcvs.slots.store` | GovtCvAdminController@storeSlot | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |
| POST | `/api/v1/admin/govtcvs/suggestions/{id}/accept` | `api.v1.admin.govtcvs.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| POST | `/api/v1/admin/govtcvs/suggestions/{id}/dismiss` | `api.v1.admin.govtcvs.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| PUT | `/api/v1/admin/govtcvs/cv-entries/{entryId}` | `api.v1.admin.govtcvs.cv-entries.update` | GovtCvAdminController@updateCvEntry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| PUT | `/api/v1/admin/govtcvs/evidence/{evidenceId}` | `api.v1.admin.govtcvs.evidence.update` | GovtCvAdminController@updateEvidence | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| PUT | `/api/v1/admin/govtcvs/officials/{id}` | `api.v1.admin.govtcvs.officials.update` | GovtCvAdminController@updateOfficial | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |
| PUT | `/api/v1/admin/govtcvs/slots/{id}` | `api.v1.admin.govtcvs.slots.update` | GovtCvAdminController@updateSlot | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |
| PUT | `/api/v1/admin/govtcvs/tenures/{tenureId}` | `api.v1.admin.govtcvs.tenures.update` | GovtCvAdminController@updateTenure | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.edit` |

## Admin API: /api/v1/admin/guesswho

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/guesswho/categories/{id}` | `api.v1.admin.guesswho.categories.destroy` | GuessWhoAdminController@destroyCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |
| DELETE | `/api/v1/admin/guesswho/characters/{id}` | `api.v1.admin.guesswho.characters.destroy` | GuessWhoAdminController@destroyCharacter | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |
| POST | `/api/v1/admin/guesswho/categories` | `api.v1.admin.guesswho.categories.store` | GuessWhoAdminController@storeCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |
| POST | `/api/v1/admin/guesswho/characters` | `api.v1.admin.guesswho.characters.store` | GuessWhoAdminController@storeCharacter | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |
| PUT | `/api/v1/admin/guesswho/categories/{id}` | `api.v1.admin.guesswho.categories.update` | GuessWhoAdminController@updateCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |
| PUT | `/api/v1/admin/guesswho/characters/{id}` | `api.v1.admin.guesswho.characters.update` | GuessWhoAdminController@updateCharacter | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |

## Admin API: /api/v1/admin/house

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/house/members/{id}` | `api.v1.admin.house.members.destroy` | HouseAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| GET | `/api/v1/admin/house/members` | `api.v1.admin.house.members.index` | HouseAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| POST | `/api/v1/admin/house/members` | `api.v1.admin.house.members.store` | HouseAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| PUT | `/api/v1/admin/house/members/{id}` | `api.v1.admin.house.members.update` | HouseAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |

## Admin API: /api/v1/admin/jobs

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/jobs/suggestions` | `api.v1.admin.jobs.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `jobs_admin`, `jobs_admin:any` |
| PATCH | `/api/v1/admin/jobs/{slug}/toggle` | `api.v1.admin.jobs.toggle` | JobsAdminController@toggle | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `jobs_admin`, `jobs_admin:jobs.toggle` |
| POST | `/api/v1/admin/jobs/suggestions/{id}/accept` | `api.v1.admin.jobs.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `jobs_admin`, `jobs_admin:jobs.edit` |
| POST | `/api/v1/admin/jobs/suggestions/{id}/dismiss` | `api.v1.admin.jobs.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `jobs_admin`, `jobs_admin:jobs.edit` |
| POST | `/api/v1/admin/jobs` | `api.v1.admin.jobs.store` | JobsAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `jobs_admin`, `jobs_admin:jobs.create` |
| PUT | `/api/v1/admin/jobs/{slug}` | `api.v1.admin.jobs.update` | JobsAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `jobs_admin`, `jobs_admin:jobs.edit` |

## Admin API: /api/v1/admin/justice

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/justice/suggestions` | `api.v1.admin.justice.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `justice_admin`, `justice_admin:any` |
| POST | `/api/v1/admin/justice/suggestions/{id}/accept` | `api.v1.admin.justice.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `justice_admin`, `justice_admin:justice.edit` |
| POST | `/api/v1/admin/justice/suggestions/{id}/dismiss` | `api.v1.admin.justice.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `justice_admin`, `justice_admin:justice.edit` |

## Admin API: /api/v1/admin/martyrs

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/martyrs/suggestions` | `api.v1.admin.martyrs.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `martyrs_admin`, `martyrs_admin:any` |
| POST | `/api/v1/admin/martyrs/suggestions/{id}/accept` | `api.v1.admin.martyrs.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `martyrs_admin`, `martyrs_admin:martyrs.edit` |
| POST | `/api/v1/admin/martyrs/suggestions/{id}/dismiss` | `api.v1.admin.martyrs.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `martyrs_admin`, `martyrs_admin:martyrs.edit` |
| PUT | `/api/v1/admin/martyrs/{slug}` | `api.v1.admin.martyrs.update` | MartyrsAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `martyrs_admin`, `martyrs_admin:martyrs.edit` |

## Admin API: /api/v1/admin/ministries

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/ministries/bodies/{bodyId}` | `api.v1.admin.ministries.bodies.destroy` | MinistryAdminController@destroyBody | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |
| GET | `/api/v1/admin/ministries/hierarchy` | `api.v1.admin.ministries.hierarchy.index` | MinistryAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |
| POST | `/api/v1/admin/ministries/bodies` | `api.v1.admin.ministries.bodies.save` | MinistryAdminController@saveBody | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |

## Admin API: /api/v1/admin/navigation

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| PUT | `/api/v1/admin/navigation` | `api.v1.admin.navigation.update` | SiteNavigationAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `site_admin`, `site_admin:site.navigation` |

## Admin API: /api/v1/admin/news-stories

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| PUT | `/api/v1/admin/news-stories/{story}` | `api.v1.admin.news-stories.update` | NewsMapAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |

## Admin API: /api/v1/admin/phonebook

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/phonebook/categories/{id}` | `api.v1.admin.phonebook.categories.destroy` | PhonebookAdminController@destroyCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.delete` |
| DELETE | `/api/v1/admin/phonebook/entries/{id}` | `api.v1.admin.phonebook.entries.destroy` | PhonebookAdminController@destroyEntry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.delete` |
| GET | `/api/v1/admin/phonebook/suggestions` | `api.v1.admin.phonebook.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:any` |
| PATCH | `/api/v1/admin/phonebook/categories/{id}/toggle` | `api.v1.admin.phonebook.categories.toggle` | PhonebookAdminController@toggleCategoryActive | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.toggle` |
| PATCH | `/api/v1/admin/phonebook/entries/{id}/toggle` | `api.v1.admin.phonebook.entries.toggle` | PhonebookAdminController@toggleEntryActive | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.toggle` |
| POST | `/api/v1/admin/phonebook/categories/reorder` | `api.v1.admin.phonebook.categories.reorder` | PhonebookAdminController@reorderCategories | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.reorder` |
| POST | `/api/v1/admin/phonebook/categories` | `api.v1.admin.phonebook.categories.store` | PhonebookAdminController@storeCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.create` |
| POST | `/api/v1/admin/phonebook/entries/reorder` | `api.v1.admin.phonebook.entries.reorder` | PhonebookAdminController@reorderEntries | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.reorder` |
| POST | `/api/v1/admin/phonebook/entries` | `api.v1.admin.phonebook.entries.store` | PhonebookAdminController@storeEntry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.create` |
| POST | `/api/v1/admin/phonebook/suggestions/{id}/accept` | `api.v1.admin.phonebook.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.edit` |
| POST | `/api/v1/admin/phonebook/suggestions/{id}/dismiss` | `api.v1.admin.phonebook.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.edit` |
| PUT | `/api/v1/admin/phonebook/categories/{id}` | `api.v1.admin.phonebook.categories.update` | PhonebookAdminController@updateCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.edit` |
| PUT | `/api/v1/admin/phonebook/entries/{id}` | `api.v1.admin.phonebook.entries.update` | PhonebookAdminController@updateEntry | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `phonebook_admin`, `phonebook_admin:phonebook.edit` |

## Admin API: /api/v1/admin/place-edit-suggestions

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/place-edit-suggestions` | `api.v1.admin.place-edit-suggestions.index` | PlaceEditSuggestionController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.review` |
| POST | `/api/v1/admin/place-edit-suggestions/{id}/approve` | `api.v1.admin.place-edit-suggestions.approve` | PlaceEditSuggestionController@approve | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.edit` |
| POST | `/api/v1/admin/place-edit-suggestions/{id}/reject` | `api.v1.admin.place-edit-suggestions.reject` | PlaceEditSuggestionController@reject | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.review` |

## Admin API: /api/v1/admin/place-photos

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/place-photos/{id}` | `api.v1.admin.place-photos.destroy` | PlaceAdminController@deletePhoto | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.moderate_photos` |
| POST | `/api/v1/admin/place-photos/{id}/replace` | `api.v1.admin.place-photos.replace` | PlaceAdminController@replacePhoto | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.moderate_photos` |
| POST | `/api/v1/admin/place-photos/{id}/rotate` | `api.v1.admin.place-photos.rotate` | PlaceAdminController@rotatePhoto | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.moderate_photos` |

## Admin API: /api/v1/admin/place-reports

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/place-reports` | `api.v1.admin.place-reports.index` | PlaceReportController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.review` |
| POST | `/api/v1/admin/place-reports/{id}/resolve` | `api.v1.admin.place-reports.resolve` | PlaceReportController@resolve | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.approve` |

## Admin API: /api/v1/admin/places

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/places/{id}` | `api.v1.admin.places.destroy` | PlaceAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.delete` |
| GET | `/api/v1/admin/places/audit` | `api.v1.admin.places.audit` | PlaceAdminController@audit | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.review` |
| GET | `/api/v1/admin/places` | `api.v1.admin.places.index` | PlaceAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:any` |
| PATCH | `/api/v1/admin/places/{id}` | `api.v1.admin.places.update` | PlaceAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.edit` |
| POST | `/api/v1/admin/places/merge` | `api.v1.admin.places.merge` | PlaceAdminController@merge | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.delete` |
| POST | `/api/v1/admin/places/{id}/approve` | `api.v1.admin.places.approve` | PlaceAdminController@approve | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.approve` |
| POST | `/api/v1/admin/places/{id}/photos` | `api.v1.admin.places.photos.store` | PlaceAdminController@addPhoto | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.edit` |
| POST | `/api/v1/admin/places/{id}/reject` | `api.v1.admin.places.reject` | PlaceAdminController@reject | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `places_admin`, `throttle:60,1,places-admin`, `places_admin:places.approve` |

## Admin API: /api/v1/admin/polls

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/polls/candidate-groups/{id}` | `api.v1.admin.polls.candidate-groups.destroy` | CandidateGroupController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.delete` |
| DELETE | `/api/v1/admin/polls/candidates/{id}` | `api.v1.admin.polls.candidates.destroy` | CandidateController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.delete` |
| DELETE | `/api/v1/admin/polls/{id}` | `api.v1.admin.polls.destroy` | PollController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.delete` |
| GET | `/api/v1/admin/polls/candidate-groups/{id}` | `api.v1.admin.polls.candidate-groups.show` | CandidateGroupController@show | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:any` |
| GET | `/api/v1/admin/polls/candidate-groups` | `api.v1.admin.polls.candidate-groups.index` | CandidateGroupController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:any` |
| PATCH | `/api/v1/admin/polls/candidates/{id}/archive` | `api.v1.admin.polls.candidates.archive` | CandidateController@archive | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |
| PATCH | `/api/v1/admin/polls/candidates/{id}/restore` | `api.v1.admin.polls.candidates.restore` | CandidateController@restore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |
| POST | `/api/v1/admin/polls/candidate-groups/reorder` | `api.v1.admin.polls.candidate-groups.reorder` | CandidateGroupController@reorder | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |
| POST | `/api/v1/admin/polls/candidate-groups/{id}/default` | `api.v1.admin.polls.candidate-groups.default` | CandidateGroupController@setDefault | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |
| POST | `/api/v1/admin/polls/candidate-groups` | `api.v1.admin.polls.candidate-groups.store` | CandidateGroupController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.create` |
| POST | `/api/v1/admin/polls/candidates` | `api.v1.admin.polls.candidates.store` | CandidateController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.create` |
| POST | `/api/v1/admin/polls` | `api.v1.admin.polls.store` | PollController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.create` |
| PUT | `/api/v1/admin/polls/candidate-groups/{id}` | `api.v1.admin.polls.candidate-groups.update` | CandidateGroupController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |
| PUT | `/api/v1/admin/polls/candidates/{id}` | `api.v1.admin.polls.candidates.update` | CandidateController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |
| PUT | `/api/v1/admin/polls/{id}` | `api.v1.admin.polls.update` | PollController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `polls_admin`, `polls_admin:polls.edit` |

## Admin API: /api/v1/admin/promises

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/promises/sectors/{id}` | `api.v1.admin.promises.sectors.destroy` | PromisesAdminController@destroySector | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| DELETE | `/api/v1/admin/promises/speakers/{id}` | `api.v1.admin.promises.speakers.destroy` | PromisesAdminController@destroySpeaker | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| DELETE | `/api/v1/admin/promises/{id}/status/{updateId}` | `api.v1.admin.promises.status.undo` | PromisesAdminController@undoStatusChange | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.rule` |
| DELETE | `/api/v1/admin/promises/{id}/updates/{updateId}` | `api.v1.admin.promises.updates.destroy` | PromisesAdminController@removeUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.edit` |
| DELETE | `/api/v1/admin/promises/{id}` | `api.v1.admin.promises.destroy` | PromisesAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.delete` |
| GET | `/api/v1/admin/promises/speakers/search` | `api.v1.admin.promises.speakers.search` | PromisesAdminController@searchSpeakers | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:any` |
| PATCH | `/api/v1/admin/promises/sectors/{id}/toggle` | `api.v1.admin.promises.sectors.toggle` | PromisesAdminController@toggleSector | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| POST | `/api/v1/admin/promises/reports/{id}/accept` | `api.v1.admin.promises.reports.accept` | PromisesAdminController@acceptReport | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/reports/{id}/dismiss` | `api.v1.admin.promises.reports.dismiss` | PromisesAdminController@dismissReport | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/sectors/reorder` | `api.v1.admin.promises.sectors.reorder` | PromisesAdminController@reorderSectors | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| POST | `/api/v1/admin/promises/sectors` | `api.v1.admin.promises.sectors.store` | PromisesAdminController@storeSector | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| POST | `/api/v1/admin/promises/speakers/upload-image` | `api.v1.admin.promises.speakers.upload-image` | PromisesAdminController@uploadImage | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| POST | `/api/v1/admin/promises/speakers/{id}/approve` | `api.v1.admin.promises.speakers.approve` | PromisesAdminController@approveSpeaker | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/speakers/{id}/reject` | `api.v1.admin.promises.speakers.reject` | PromisesAdminController@rejectSpeaker | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/speakers` | `api.v1.admin.promises.speakers.store` | PromisesAdminController@storeSpeaker | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| POST | `/api/v1/admin/promises/upload-image` | `api.v1.admin.promises.upload-image` | PromisesAdminController@uploadImage | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.edit` |
| POST | `/api/v1/admin/promises/{id}/publish` | `api.v1.admin.promises.publish` | PromisesAdminController@publish | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/{id}/reject` | `api.v1.admin.promises.reject` | PromisesAdminController@reject | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/{id}/status` | `api.v1.admin.promises.status` | PromisesAdminController@changeStatus | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.rule` |
| POST | `/api/v1/admin/promises/{id}/unpublish` | `api.v1.admin.promises.unpublish` | PromisesAdminController@unpublish | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.review` |
| POST | `/api/v1/admin/promises/{id}/updates` | `api.v1.admin.promises.updates.store` | PromisesAdminController@addUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.edit` |
| POST | `/api/v1/admin/promises/{promise}/reschedule` | `api.v1.admin.promises.reschedule` | PromisesAdminController@reschedule | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.rule` |
| POST | `/api/v1/admin/promises` | `api.v1.admin.promises.store` | PromisesAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.create` |
| PUT | `/api/v1/admin/promises/sectors/{id}` | `api.v1.admin.promises.sectors.update` | PromisesAdminController@updateSector | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| PUT | `/api/v1/admin/promises/speakers/{id}` | `api.v1.admin.promises.speakers.update` | PromisesAdminController@updateSpeaker | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.speakers` |
| PUT | `/api/v1/admin/promises/{id}` | `api.v1.admin.promises.update` | PromisesAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `promises_admin`, `promises_admin:promises.edit` |

## Admin API: /api/v1/admin/recipes

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/recipes/cities/{city}` | `api.v1.admin.recipes.cities.destroy` | RecipeAdminApiController@citiesDestroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.delete` |
| DELETE | `/api/v1/admin/recipes/meal-plan-presets/{preset}` | `api.v1.admin.recipes.meal-plan-presets.destroy` | RecipeAdminApiController@presetsDestroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.delete` |
| DELETE | `/api/v1/admin/recipes/reports/{report}` | `api.v1.admin.recipes.reports.destroy` | RecipeAdminApiController@reportsDestroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.delete` |
| DELETE | `/api/v1/admin/recipes/tags/{tag}` | `api.v1.admin.recipes.tags.destroy` | RecipeAdminApiController@tagsDestroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.delete` |
| DELETE | `/api/v1/admin/recipes/{recipe}` | `api.v1.admin.recipes.destroy` | RecipeAdminApiController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.delete` |
| GET | `/api/v1/admin/recipes/ai/models` | `api.v1.admin.recipes.ai.models` | RecipeAiAdminController@models | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.ai` |
| GET | `/api/v1/admin/recipes/anonymous-authors` | `api.v1.admin.recipes.anonymous-authors.index` | RecipeAdminApiController@anonymousAuthorsIndex | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.edit` |
| GET | `/api/v1/admin/recipes/cities` | `api.v1.admin.recipes.cities.index` | RecipeAdminApiController@citiesIndex | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.edit` |
| GET | `/api/v1/admin/recipes/lists` | `api.v1.admin.recipes.lists.index` | RecipeAdminApiController@listsIndex | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.approve,recipes.delete` |
| GET | `/api/v1/admin/recipes/meal-plan-presets` | `api.v1.admin.recipes.meal-plan-presets.index` | RecipeAdminApiController@presetsIndex | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.edit` |
| GET | `/api/v1/admin/recipes/reports` | `api.v1.admin.recipes.reports.index` | RecipeAdminApiController@reportsIndex | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.approve,recipes.delete` |
| GET | `/api/v1/admin/recipes/settings` | `api.v1.admin.recipes.settings.show` | RecipeAdminApiController@settingsShow | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.edit` |
| GET | `/api/v1/admin/recipes/tags` | `api.v1.admin.recipes.tags.index` | RecipeAdminApiController@tagsIndex | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.edit` |
| GET | `/api/v1/admin/recipes/{recipe}` | `api.v1.admin.recipes.show` | RecipeAdminApiController@show | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.approve,recipes.delete` |
| GET | `/api/v1/admin/recipes` | `api.v1.admin.recipes.index` | RecipeAdminApiController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.review,recipes.approve,recipes.delete` |
| POST | `/api/v1/admin/recipes/ai/bulk-tag` | `api.v1.admin.recipes.ai.bulk-tag` | RecipeAiAdminController@bulkTag | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.ai` |
| POST | `/api/v1/admin/recipes/ai/process` | `api.v1.admin.recipes.ai.process` | RecipeAiAdminController@process | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.ai` |
| POST | `/api/v1/admin/recipes/anonymous-authors` | `api.v1.admin.recipes.anonymous-authors.store` | RecipeAdminApiController@anonymousAuthorsStore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| POST | `/api/v1/admin/recipes/bulk-import` | `api.v1.admin.recipes.bulk-import` | RecipeAiAdminController@bulkImport | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.import` |
| POST | `/api/v1/admin/recipes/bulk` | `api.v1.admin.recipes.bulk` | RecipeAdminApiController@bulk | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve,recipes.delete` |
| POST | `/api/v1/admin/recipes/cities` | `api.v1.admin.recipes.cities.store` | RecipeAdminApiController@citiesStore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| POST | `/api/v1/admin/recipes/lists/bulk` | `api.v1.admin.recipes.lists.bulk` | RecipeAdminApiController@listsBulk | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve,recipes.delete` |
| POST | `/api/v1/admin/recipes/lists/{recipeList}/approve` | `api.v1.admin.recipes.lists.approve` | RecipeAdminApiController@listsApprove | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve` |
| POST | `/api/v1/admin/recipes/lists/{recipeList}/reject` | `api.v1.admin.recipes.lists.reject` | RecipeAdminApiController@listsReject | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve` |
| POST | `/api/v1/admin/recipes/meal-plan-presets` | `api.v1.admin.recipes.meal-plan-presets.store` | RecipeAdminApiController@presetsStore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| POST | `/api/v1/admin/recipes/reports/bulk` | `api.v1.admin.recipes.reports.bulk` | RecipeAdminApiController@reportsBulk | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve,recipes.delete` |
| POST | `/api/v1/admin/recipes/tags` | `api.v1.admin.recipes.tags.store` | RecipeAdminApiController@tagsStore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| POST | `/api/v1/admin/recipes/{recipe}/approve` | `api.v1.admin.recipes.approve` | RecipeAdminApiController@approve | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve` |
| POST | `/api/v1/admin/recipes/{recipe}/reject` | `api.v1.admin.recipes.reject` | RecipeAdminApiController@reject | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve` |
| POST | `/api/v1/admin/recipes/{recipe}/unpublish` | `api.v1.admin.recipes.unpublish` | RecipeAdminApiController@unpublish | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve` |
| PUT | `/api/v1/admin/recipes/cities/{city}` | `api.v1.admin.recipes.cities.update` | RecipeAdminApiController@citiesUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| PUT | `/api/v1/admin/recipes/meal-plan-presets/{preset}` | `api.v1.admin.recipes.meal-plan-presets.update` | RecipeAdminApiController@presetsUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| PUT | `/api/v1/admin/recipes/reports/{report}` | `api.v1.admin.recipes.reports.update` | RecipeAdminApiController@reportsUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.approve` |
| PUT | `/api/v1/admin/recipes/settings` | `api.v1.admin.recipes.settings.update` | RecipeAdminApiController@settingsUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |
| PUT | `/api/v1/admin/recipes/tags/{tag}` | `api.v1.admin.recipes.tags.update` | RecipeAdminApiController@tagsUpdate | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `recipes_admin`, `recipes_admin:recipes.edit` |

## Admin API: /api/v1/admin/route-drafts

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/route-drafts` | `api.v1.admin.transit.drafts.index` | TransitAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.review_drafts` |
| POST | `/api/v1/admin/route-drafts/{id}/approve` | `api.v1.admin.transit.drafts.approve` | TransitAdminController@approve | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.approve` |
| POST | `/api/v1/admin/route-drafts/{id}/reject` | `api.v1.admin.transit.drafts.reject` | TransitAdminController@reject | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.reject` |

## Admin API: /api/v1/admin/routes

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/routes/{id}` | `api.v1.admin.transit.routes.destroy` | TransitAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.delete_routes` |
| GET | `/api/v1/admin/routes/logs` | `api.v1.admin.transit.routes.logs` | TransitAdminController@getLogs | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:any` |
| GET | `/api/v1/admin/routes/{id}/geojson` | `api.v1.admin.transit.routes.geojson` | TransitAdminController@getRouteGeoJson | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:any` |
| GET | `/api/v1/admin/routes/{id}/stops` | `api.v1.admin.transit.routes.stops` | TransitAdminController@getRouteStops | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:any` |
| GET | `/api/v1/admin/routes` | `api.v1.admin.transit.routes.index` | TransitAdminController@getPublishedRoutes | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:any` |
| PATCH | `/api/v1/admin/routes/{id}/status` | `api.v1.admin.transit.routes.status` | TransitAdminController@updateRouteStatus | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.edit_routes` |
| POST | `/api/v1/admin/routes/combine` | `api.v1.admin.transit.routes.combine` | TransitAdminController@combineRoutes | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.edit_routes` |
| POST | `/api/v1/admin/routes/import-preview` | `api.v1.admin.transit.import.preview` | TransitImportController@preview | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.review_drafts`, `throttle:30,1,transit-import` |
| POST | `/api/v1/admin/routes/import-publish` | `api.v1.admin.transit.import.publish` | TransitImportController@publish | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.edit_routes`, `throttle:30,1,transit-import` |
| POST | `/api/v1/admin/routes/split` | `api.v1.admin.transit.routes.split` | TransitAdminController@splitRoute | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.edit_routes` |
| POST | `/api/v1/admin/routes/{id}/move` | `api.v1.admin.transit.routes.move` | TransitAdminController@moveRoute | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.edit_routes` |
| PUT | `/api/v1/admin/routes/{id}` | `api.v1.admin.transit.routes.update` | TransitAdminController@updateRoute | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `transit_admin`, `transit_admin:transit.edit_routes` |

## Admin API: /api/v1/admin/site-popup

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/site-popup` | `api.v1.admin.site-popup.show` | SitePopupAdminController@show | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `site_admin`, `site_admin:site.popup` |
| PUT | `/api/v1/admin/site-popup` | `api.v1.admin.site-popup.update` | SitePopupAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `site_admin`, `site_admin:site.popup` |

## Admin API: /api/v1/admin/sites

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/sites/{id}` | `api.v1.admin.sites.destroy` | SyrianSiteAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| GET | `/api/v1/admin/sites/suggestions` | `api.v1.admin.sites.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| GET | `/api/v1/admin/sites` | `api.v1.admin.sites.index` | SyrianSiteAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| POST | `/api/v1/admin/sites/suggestions/{id}/accept` | `api.v1.admin.sites.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| POST | `/api/v1/admin/sites/suggestions/{id}/dismiss` | `api.v1.admin.sites.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| POST | `/api/v1/admin/sites` | `api.v1.admin.sites.store` | SyrianSiteAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| PUT | `/api/v1/admin/sites/{id}` | `api.v1.admin.sites.update` | SyrianSiteAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |

## Admin API: /api/v1/admin/suggestions

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/suggestions/overview` | `api.v1.admin.suggestions.overview` | IncomingSuggestionsAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites` |

## Admin API: /api/v1/admin/syofficial

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/syofficial/categories/{id}` | `api.v1.admin.syofficial.categories.destroy` | SyOfficialAdminController@destroyCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.delete` |
| DELETE | `/api/v1/admin/syofficial/entities/{id}` | `api.v1.admin.syofficial.entities.destroy` | SyOfficialAdminController@destroyEntity | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.delete` |
| GET | `/api/v1/admin/syofficial/suggestions` | `api.v1.admin.syofficial.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:any` |
| PATCH | `/api/v1/admin/syofficial/categories/{id}/toggle` | `api.v1.admin.syofficial.categories.toggle` | SyOfficialAdminController@toggleCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.toggle` |
| PATCH | `/api/v1/admin/syofficial/entities/{id}/toggle` | `api.v1.admin.syofficial.entities.toggle` | SyOfficialAdminController@toggleEntity | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.toggle` |
| POST | `/api/v1/admin/syofficial/categories/reorder` | `api.v1.admin.syofficial.categories.reorder` | SyOfficialAdminController@reorderCategories | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.reorder` |
| POST | `/api/v1/admin/syofficial/categories` | `api.v1.admin.syofficial.categories.store` | SyOfficialAdminController@storeCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.create` |
| POST | `/api/v1/admin/syofficial/entities/reorder` | `api.v1.admin.syofficial.entities.reorder` | SyOfficialAdminController@reorderEntities | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.reorder` |
| POST | `/api/v1/admin/syofficial/entities` | `api.v1.admin.syofficial.entities.store` | SyOfficialAdminController@storeEntity | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.create` |
| POST | `/api/v1/admin/syofficial/suggestions/{id}/accept` | `api.v1.admin.syofficial.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.edit` |
| POST | `/api/v1/admin/syofficial/suggestions/{id}/dismiss` | `api.v1.admin.syofficial.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.edit` |
| PUT | `/api/v1/admin/syofficial/categories/{id}` | `api.v1.admin.syofficial.categories.update` | SyOfficialAdminController@updateCategory | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.edit` |
| PUT | `/api/v1/admin/syofficial/entities/{id}` | `api.v1.admin.syofficial.entities.update` | SyOfficialAdminController@updateEntity | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `syofficial_admin`, `syofficial_admin:syofficial.edit` |

## Admin API: /api/v1/admin/universities

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/api/v1/admin/universities/suggestions` | `api.v1.admin.universities.suggestions.index` | DirectorySuggestionAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `universities_admin`, `universities_admin:any` |
| POST | `/api/v1/admin/universities/suggestions/{id}/accept` | `api.v1.admin.universities.suggestions.accept` | DirectorySuggestionAdminController@accept | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `universities_admin`, `universities_admin:universities.edit` |
| POST | `/api/v1/admin/universities/suggestions/{id}/dismiss` | `api.v1.admin.universities.suggestions.dismiss` | DirectorySuggestionAdminController@dismiss | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `universities_admin`, `universities_admin:universities.edit` |

## Admin API: /api/v1/admin/users

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/users/{id}` | `api.v1.admin.users.destroy` | UsersAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| DELETE | `/api/v1/admin/users/{userId}/api-tokens` | `api.v1.admin.users.api-tokens.destroy-all` | ApiTokenAdminController@revokeAllForUser | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin`, `agent_tokens` |
| PATCH | `/api/v1/admin/users/{id}/ban` | `api.v1.admin.users.ban` | DashboardController@setBan | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `users_admin`, `users_admin:users.ban` |
| POST | `/api/v1/admin/users/{id}/restore` | `api.v1.admin.users.restore` | UsersAdminController@restore | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| POST | `/api/v1/admin/users` | `api.v1.admin.users.store` | UsersAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |
| PUT | `/api/v1/admin/users/{id}` | `api.v1.admin.users.update` | UsersAdminController@update | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `superadmin` |

## Admin API: /api/v1/admin/wildlife

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/api/v1/admin/wildlife/species/{slug}/draft` | `api.v1.admin.wildlife.species.draft.discard` | WildlifeAdminController@discardDraft | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.edit` |
| DELETE | `/api/v1/admin/wildlife/species/{slug}` | `api.v1.admin.wildlife.species.destroy` | WildlifeAdminController@destroy | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.delete` |
| GET | `/api/v1/admin/wildlife/options` | `api.v1.admin.wildlife.options` | WildlifeAdminController@options | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:any` |
| GET | `/api/v1/admin/wildlife/species/{slug}` | `api.v1.admin.wildlife.species.show` | WildlifeAdminController@show | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:any` |
| GET | `/api/v1/admin/wildlife/species` | `api.v1.admin.wildlife.species.index` | WildlifeAdminController@index | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:any` |
| POST | `/api/v1/admin/wildlife/species/{slug}/move` | `api.v1.admin.wildlife.species.move` | WildlifeAdminController@move | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.edit` |
| POST | `/api/v1/admin/wildlife/species/{slug}/publish` | `api.v1.admin.wildlife.species.publish` | WildlifeAdminController@publish | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.publish` |
| POST | `/api/v1/admin/wildlife/species/{slug}/unpublish` | `api.v1.admin.wildlife.species.unpublish` | WildlifeAdminController@unpublish | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.publish` |
| POST | `/api/v1/admin/wildlife/species` | `api.v1.admin.wildlife.species.store` | WildlifeAdminController@store | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.edit` |
| PUT | `/api/v1/admin/wildlife/species/{slug}/draft` | `api.v1.admin.wildlife.species.draft.update` | WildlifeAdminController@updateDraft | `auth:sanctum`, `FirstPartyAdminTransport`, `throttle:120,1`, `AuditAdminWrites`, `wildlife_admin`, `wildlife_admin:wildlife.edit` |

## Admin pages: /admin

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/admin/abroad` |  | AbroadAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `abroad_admin`, `abroad_admin:any` |
| GET | `/admin/api-tokens` |  | ApiTokenAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `agent_tokens` |
| GET | `/admin/assets` |  | AssetUploadController@index | `auth:web,sanctum`, `FirstPartyAdminTransport`, `assets_admin`, `assets_admin:assets.manage` |
| GET | `/admin/codex` |  | CodexAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `codex_admin`, `codex_admin:any` |
| GET | `/admin/compass/figures` |  | CompassAdminController@renderFigures | `auth:web,sanctum`, `FirstPartyAdminTransport`, `compass_admin`, `compass_admin:compass.figures` |
| GET | `/admin/compass/personas` |  | CompassAdminController@renderPersonas | `auth:web,sanctum`, `FirstPartyAdminTransport`, `compass_admin`, `compass_admin:compass.personas` |
| GET | `/admin/compass` |  | CompassAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `compass_admin`, `compass_admin:any` |
| GET | `/admin/crossings` | `admin.crossings.index` | CivicAdminPagesController@crossings | `auth`, `superadmin` |
| GET | `/admin/directories` | `admin.directories.index` | DirectoryParityAdminController@renderIndex | `auth`, `superadmin` |
| GET | `/admin/gov-web` | `admin.gov-web.index` | GovWebAdminController@renderIndex | `auth`, `govweb_admin`, `govweb_admin:any` |
| GET | `/admin/govapps` |  | GovAppsAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `govapps_admin`, `govapps_admin:any` |
| GET | `/admin/govtcvs/new` |  | GovtCvAdminController@renderEditor | `auth:web,sanctum`, `FirstPartyAdminTransport`, `govtcvs_admin`, `govtcvs_admin:govtcvs.create` |
| GET | `/admin/govtcvs/officials/{id}` |  | GovtCvAdminController@renderEditor | `auth:web,sanctum`, `FirstPartyAdminTransport`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/admin/govtcvs/slots` |  | GovtCvAdminController@renderSlots | `auth:web,sanctum`, `FirstPartyAdminTransport`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/admin/govtcvs` |  | GovtCvAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `govtcvs_admin`, `govtcvs_admin:any` |
| GET | `/admin/guesswho` |  | GuessWhoAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `guesswho_admin`, `guesswho_admin:guesswho.manage` |
| GET | `/admin/house` | `admin.house.index` | CivicAdminPagesController@house | `auth`, `superadmin` |
| GET | `/admin/jobs` |  | JobsAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `jobs_admin`, `jobs_admin:any` |
| GET | `/admin/justice` |  | JusticeAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `justice_admin`, `justice_admin:any` |
| GET | `/admin/martyrs` |  | MartyrsAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `martyrs_admin`, `martyrs_admin:any` |
| GET | `/admin/ministries` | `admin.ministries.index` | MinistryAdminController@renderIndex | `auth`, `govtcvs_admin`, `govtcvs_admin:govtcvs.slots` |
| GET | `/admin/navigation` |  | SiteNavigationAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `site_admin`, `site_admin:site.navigation` |
| GET | `/admin/news-map` | `admin.news-map.index` | NewsMapAdminController@renderIndex | `auth`, `superadmin` |
| GET | `/admin/phonebook` |  | PhonebookAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `phonebook_admin`, `phonebook_admin:any` |
| GET | `/admin/places` |  | PlaceAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `places_admin`, `places_admin:any` |
| GET | `/admin/polls` | `admin.polls.index` | AdminOverviewController@polls | `auth`, `polls_admin:any` |
| GET | `/admin/promises/new` |  | PromisesAdminController@renderEditor | `auth:web,sanctum`, `FirstPartyAdminTransport`, `promises_admin`, `promises_admin:promises.create` |
| GET | `/admin/promises/review` |  | PromisesAdminController@renderReview | `auth:web,sanctum`, `FirstPartyAdminTransport`, `promises_admin`, `promises_admin:promises.review` |
| GET | `/admin/promises/sectors` |  | PromisesAdminController@renderSectors | `auth:web,sanctum`, `FirstPartyAdminTransport`, `promises_admin`, `promises_admin:promises.speakers` |
| GET | `/admin/promises/speakers` |  | PromisesAdminController@renderSpeakers | `auth:web,sanctum`, `FirstPartyAdminTransport`, `promises_admin`, `promises_admin:promises.speakers` |
| GET | `/admin/promises/{id}/edit` |  | PromisesAdminController@renderEditor | `auth:web,sanctum`, `FirstPartyAdminTransport`, `promises_admin`, `promises_admin:any` |
| GET | `/admin/promises` |  | PromisesAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `promises_admin`, `promises_admin:any` |
| GET | `/admin/recipes` | `admin.recipes.index` | RecipeAdminPageController@index | `auth:web,sanctum`, `FirstPartyAdminTransport`, `recipes_admin`, `recipes_admin:any` |
| GET | `/admin/site-popup` |  | SitePopupAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `site_admin`, `site_admin:site.popup` |
| GET | `/admin/sites` | `admin.sites.index` | CivicAdminPagesController@sites | `auth`, `superadmin` |
| GET | `/admin/suggestions` | `admin.suggestions.index` | IncomingSuggestionsAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport` |
| GET | `/admin/syofficial` |  | SyOfficialAdminController@renderIndex | `auth:web,sanctum`, `FirstPartyAdminTransport`, `syofficial_admin`, `syofficial_admin:any` |
| GET | `/admin/transit` | `admin.transit.index` | closure | `auth:web,sanctum`, `FirstPartyAdminTransport`, `transit_admin`, `transit_admin:any` |
| GET | `/admin/users` | `admin.users.index` | UsersAdminController@index | `auth`, `users_admin:users.ban` |
| GET | `/admin/wildlife` | `admin.wildlife.index` | WildlifeAdminController@renderIndex | `auth`, `wildlife_admin`, `wildlife_admin:any` |
| GET | `/admin` | `admin.index` | AdminOverviewController@index | `auth` |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/admin/polls/create` |  | RedirectController | `auth:web,sanctum`, `FirstPartyAdminTransport` |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/admin/polls/{id}/edit` |  | RedirectController | `auth:web,sanctum`, `FirstPartyAdminTransport` |

## MCP: /mcp

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| DELETE | `/mcp/admin` |  | closure |  |
| DELETE | `/mcp/public` |  | closure |  |
| GET | `/mcp/admin` |  | closure |  |
| GET | `/mcp/public` |  | closure |  |
| POST | `/mcp/admin` |  | closure | `auth:sanctum`, `RequireApiToken`, `throttle:mcp` |
| POST | `/mcp/public` |  | closure | `throttle:public-api` |

## Web pages

| Method | Path | Name | Handler | Guards |
|---|---|---|---|---|
| GET | `/_scramble/dev-tools/devtools.js` | `scramble.dev-tools.asset` | closure |  |
| GET | `/` |  | HomeController@index |  |
| GET | `/about` |  | AboutController@index |  |
| GET | `/abroad/{slug}` |  | AbroadController@show |  |
| GET | `/abroad` |  | AbroadController@index |  |
| GET | `/alerts/{slug}` | `alerts.show` | EmergencyAlertController@show |  |
| GET | `/alerts` | `alerts.index` | EmergencyAlertController@index |  |
| GET | `/alignment` |  | ExternalDataController@alignment |  |
| GET | `/aman/checklist` |  | AmanController@checklist |  |
| GET | `/aman/fakenews` |  | FakeNewsTestController@index |  |
| GET | `/aman/reels` |  | AmanController@reels |  |
| GET | `/aman/simulator` |  | AmanController@simulator |  |
| GET | `/aman` |  | AmanController@index |  |
| GET | `/atlas/my-town` |  | AtlasController@myTown |  |
| GET | `/atlas/nights` |  | AtlasController@nights |  |
| GET | `/atlas/telecom` |  | AtlasController@telecom |  |
| GET | `/atlas/vegetation` |  | AtlasController@vegetation |  |
| GET | `/atlas` |  | AtlasController@index |  |
| GET | `/auth/google/callback` |  | AuthController@handleProviderCallback |  |
| GET | `/auth/google` | `login` | AuthController@redirectToProvider |  |
| GET | `/board` |  | BoardController@renderIndex |  |
| GET | `/changelog` |  | closure |  |
| GET | `/codex/explore` |  | CodexController@explore |  |
| GET | `/codex/projects/{slug}` |  | CodexController@show |  |
| GET | `/codex/projects` |  | CodexController@projects |  |
| GET | `/codex` |  | CodexController@index |  |
| GET | `/compass/s/{shareId}` |  | CompassController@shared |  |
| GET | `/compass/stats` |  | CompassController@stats |  |
| GET | `/compass` |  | CompassController@index |  |
| GET | `/crossings/{slug}` |  | closure |  |
| GET | `/crossings` |  | closure |  |
| GET | `/currency` |  | closure |  |
| GET | `/dashboard` | `dashboard` | DashboardController@index | `auth:web,sanctum` |
| GET | `/dev/impersonate/{role}` | `dev.impersonate` | DevController@impersonate |  |
| GET | `/games/2048` |  | closure |  |
| GET | `/games/arbaa/leaderboard` |  | ArbaaPageController@leaderboard |  |
| GET | `/games/arbaa/play/{code}` |  | ArbaaPageController@play |  |
| GET | `/games/arbaa/players/{handle}` |  | ArbaaPageController@player |  |
| GET | `/games/arbaa` |  | closure |  |
| GET | `/games/barsis/leaderboard` |  | CardPageController@leaderboard |  |
| GET | `/games/barsis/play/{code}` |  | CardPageController@play |  |
| GET | `/games/barsis/players/{handle}` |  | CardPageController@player |  |
| GET | `/games/barsis` |  | closure |  |
| GET | `/games/chess/leaderboard` |  | ChessPageController@leaderboard |  |
| GET | `/games/chess/play/{code}` |  | ChessPageController@play |  |
| GET | `/games/chess/players/{handle}` |  | ChessPageController@player |  |
| GET | `/games/chess` |  | closure |  |
| GET | `/games/jisr` |  | closure |  |
| GET | `/games/kahraba` |  | closure |  |
| GET | `/games/ludo/leaderboard` |  | CardPageController@leaderboard |  |
| GET | `/games/ludo/play/{code}` |  | CardPageController@play |  |
| GET | `/games/ludo/players/{handle}` |  | CardPageController@player |  |
| GET | `/games/ludo` |  | closure |  |
| GET | `/games/microbus` |  | closure |  |
| GET | `/games/officials` |  | OfficialsGameController@show |  |
| GET | `/games/siniyeh` |  | closure |  |
| GET | `/games/solitaire` |  | closure |  |
| GET | `/games/tarneeb/leaderboard` |  | CardPageController@leaderboard |  |
| GET | `/games/tarneeb/play/{code}` |  | CardPageController@play |  |
| GET | `/games/tarneeb/players/{handle}` |  | CardPageController@player |  |
| GET | `/games/tarneeb` |  | closure |  |
| GET | `/games/tawla` |  | closure |  |
| GET | `/games/trix/leaderboard` |  | CardPageController@leaderboard |  |
| GET | `/games/trix/play/{code}` |  | CardPageController@play |  |
| GET | `/games/trix/players/{handle}` |  | CardPageController@player |  |
| GET | `/games/trix` |  | closure |  |
| GET | `/games/{game}/manifest.json` |  | GameAppController@manifest |  |
| GET | `/games` |  | closure |  |
| GET | `/ghars/advisor` |  | GharsController@advisor |  |
| GET | `/ghars/campaigns` |  | GharsController@campaigns |  |
| GET | `/ghars/{slug}` |  | GharsController@show |  |
| GET | `/ghars` |  | GharsController@index |  |
| GET | `/gov-web/{slug}` | `gov-web.show` | GovWebController@show |  |
| GET | `/gov-web` | `gov-web.index` | GovWebController@index |  |
| GET | `/govapps/{id}` |  | GovAppController@show |  |
| GET | `/govapps` |  | GovAppController@index |  |
| GET | `/governorates/{id}/emergency.vcf` |  | GovernorateController@emergencyContacts |  |
| GET | `/governorates/{id}` |  | GovernorateController@show |  |
| GET | `/governorates` |  | GovernorateController@index |  |
| GET | `/govtcvs/movements` |  | GovtCvController@movements |  |
| GET | `/govtcvs/{slug}` |  | GovtCvController@show |  |
| GET | `/govtcvs` |  | GovtCvController@index |  |
| GET | `/guesswho/room/{roomCode}` |  | GuessWhoController@showRoom |  |
| GET | `/guesswho` |  | GuessWhoController@index |  |
| GET | `/healthcheck` |  | closure |  |
| GET | `/house/members/{member_number}` |  | ExternalDataController@houseMember |  |
| GET | `/house` |  | ExternalDataController@house |  |
| GET | `/jobs` |  | JobsController@index |  |
| GET | `/justice` |  | closure |  |
| GET | `/liberation` |  | LiberationController@index |  |
| GET | `/llms-full.txt` |  | LlmsTxtController@showFull |  |
| GET | `/llms.txt` |  | LlmsTxtController@show |  |
| GET | `/ministries/{slug}` |  | MinistryController@show |  |
| GET | `/ministries` |  | MinistryController@index |  |
| GET | `/mishwar/{governorate}/{category}` |  | PlaceHubController@category |  |
| GET | `/mishwar/{governorate}` |  | PlaceHubController@governorate |  |
| GET | `/mishwar/{place}` |  | PlaceController@renderShow |  |
| GET | `/mishwar` |  | PlaceController@renderIndex |  |
| GET | `/museum` |  | MuseumController@index |  |
| GET | `/muslim/adhkar` | `muslim.adhkar` | closure |  |
| GET | `/muslim/prayer/{city}` |  | closure |  |
| GET | `/muslim/prayer` |  | closure |  |
| GET | `/muslim/qibla` | `muslim.qibla` | closure |  |
| GET | `/muslim/quran` |  | closure |  |
| GET | `/muslim/radio` |  | closure |  |
| GET | `/muslim/ramadan/{city}` |  | closure |  |
| GET | `/muslim/ramadan` |  | closure |  |
| GET | `/muslim/sham` | `muslim.sham` | closure |  |
| GET | `/muslim` |  | closure |  |
| GET | `/news-map` |  | NewsMapController@index |  |
| GET | `/notifications` |  | NotificationsController@index |  |
| GET | `/og/r/{type}/{key}.{format}` |  | OgCardController@show | `throttle:300,1` |
| GET | `/on-this-day` |  | closure |  |
| GET | `/phonebook` |  | PhonebookController@index |  |
| GET | `/places` |  | closure |  |
| GET | `/polls/{slug}/leaderboard` |  | PollController@renderLeaderboard |  |
| GET | `/polls/{slug}` |  | PollController@renderShow |  |
| GET | `/polls` |  | PollController@renderIndex |  |
| GET | `/priorities` |  | closure |  |
| GET | `/privacy` |  | closure |  |
| GET | `/promises/suggest` |  | PromiseController@suggest |  |
| GET | `/promises/{number}` |  | PromiseController@show |  |
| GET | `/promises` |  | PromiseController@index |  |
| GET | `/recipes/about` | `recipes.about` | RecipePageController@about |  |
| GET | `/recipes/authors/{userId}` | `recipes.authors.show` | RecipePageController@author |  |
| GET | `/recipes/cities/{slug}` | `recipes.cities.show` | RecipePageController@cityShow |  |
| GET | `/recipes/cities` | `recipes.cities.index` | RecipePageController@cities |  |
| GET | `/recipes/create` | `recipes.create` | RecipePageController@create | `auth` |
| GET | `/recipes/lists/{id}` | `recipes.lists.show` | RecipePageController@listShow |  |
| GET | `/recipes/lists` | `recipes.lists.index` | RecipePageController@listsIndex |  |
| GET | `/recipes/llms-full.txt` | `recipes.llms-full` | RecipePageController@llmsFull |  |
| GET | `/recipes/meal-plans/create` | `recipes.meal-plans.create` | RecipePageController@mealPlanCreate | `auth` |
| GET | `/recipes/meal-plans/shared/{token}` | `recipes.meal-plans.shared` | RecipePageController@mealPlanShared |  |
| GET | `/recipes/meal-plans/{mealPlan}` | `recipes.meal-plans.show` | RecipePageController@mealPlanShow | `auth` |
| GET | `/recipes/meal-plans` | `recipes.meal-plans.index` | RecipePageController@mealPlansBrowse |  |
| GET | `/recipes/randomizer` | `recipes.randomizer` | RecipePageController@randomizer |  |
| GET | `/recipes/{slug}.md` | `recipes.markdown` | RecipePageController@markdown |  |
| GET | `/recipes/{slug}/edit` | `recipes.edit` | RecipePageController@edit | `auth` |
| GET | `/recipes/{slug}/variations` | `recipes.variations` | RecipePageController@variations |  |
| GET | `/recipes/{slug}` | `recipes.show` | RecipePageController@show |  |
| GET | `/recipes` | `recipes.index` | RecipePageController@index |  |
| GET | `/roznama/year` |  | closure |  |
| GET | `/roznama` |  | closure |  |
| GET | `/shawarma` |  | closure |  |
| GET | `/sitemap-images.xml` |  | SitemapController@images |  |
| GET | `/sitemap.xml` |  | SitemapController@index |  |
| GET | `/sites` |  | ExternalDataController@sites |  |
| GET | `/spotify/{any}` |  | closure |  |
| GET | `/stats` |  | StatsController@index |  |
| GET | `/syid/flag` |  | ExternalDataController@syidFlag |  |
| GET | `/syid/logo` |  | ExternalDataController@syidLogo |  |
| GET | `/syid/materials/{file}` |  | LegacyRedirectController@syidMaterial |  |
| GET | `/syid` |  | ExternalDataController@syid |  |
| GET | `/syofficial/images/governorates/{file}.webp` |  | LegacyRedirectController@syofficialGovernorate |  |
| GET | `/syofficial/images/{path}` |  | LegacyRedirectController@syofficialImage |  |
| GET | `/syofficial` |  | SyOfficialController@index |  |
| GET | `/syriafy/{any}` |  | closure |  |
| GET | `/telecom-map` |  | AtlasController@legacyTelecomMap |  |
| GET | `/terms` |  | closure |  |
| GET | `/tierlist/leaderboard` |  | PollController@renderTierListLeaderboard |  |
| GET | `/tierlist` |  | PollController@renderTierList |  |
| GET | `/transit/admin` |  | closure | `auth:web,sanctum`, `FirstPartyAdminTransport`, `transit_admin`, `transit_admin:any` |
| GET | `/transit/city/{id}/map` |  | closure |  |
| GET | `/transit/city/{id}/route/{routeId}` |  | closure |  |
| GET | `/transit/city/{id}` |  | closure |  |
| GET | `/transit/studio` |  | closure |  |
| GET | `/transit` |  | closure |  |
| GET | `/universities/{slug}` |  | UniversityController@show |  |
| GET | `/universities` |  | UniversityController@index |  |
| GET | `/wild/{slug}` |  | WildlifeController@show |  |
| GET | `/wild` |  | WildlifeController@index |  |
| GET | `/{key}.txt` |  | IndexNowController@key |  |
| GET\|POST | `/broadcasting/auth` |  | BroadcastController@authenticate |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/bingo` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/games/fakenews` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/games/solitare` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/ghars/vegetation` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/leaderboard` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/martyrs` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/party` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/population` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/spotify` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/superadmin/{any}` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/superadmin` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/syid/materials` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/syriafy` |  | RedirectController |  |
| GET\|POST\|PUT\|PATCH\|DELETE\|OPTIONS\|QUERY | `/syrian-contributors` |  | RedirectController |  |
| POST | `/logout` |  | AuthController@logout |  |
