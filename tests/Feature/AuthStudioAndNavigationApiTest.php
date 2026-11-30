<?php

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;

test('POST /api/v1/auth/google/token exchanges a valid Google id_token or access_token into the shared user pool', function () {
    Config::set('services.google.client_id', 'web-client-id.apps.googleusercontent.com');
    Config::set('services.google.allowed_client_ids', [
        'web-client-id.apps.googleusercontent.com',
        'ios-client-id.apps.googleusercontent.com',
    ]);

    // Pre-existing web user with the same email: must reuse the exact same User row
    $existingWebUser = User::factory()->create([
        'email' => 'shared@syrian.zone',
        'name' => 'Old Name',
        'avatar_url' => 'https://cdn.syrian.zone/avatars/1/custom.webp',
    ]);

    Http::fake([
        'https://oauth2.googleapis.com/tokeninfo?id_token=valid-id-token' => Http::response([
            'aud' => 'ios-client-id.apps.googleusercontent.com',
            'sub' => 'google-sub-123',
            'email' => 'shared@syrian.zone',
            'email_verified' => 'true',
            'name' => 'Cross Platform User',
            'picture' => 'https://lh3.googleusercontent.com/a/google-pic',
        ], 200),
        'https://www.googleapis.com/oauth2/v3/userinfo' => Http::response([
            'sub' => 'google-sub-123',
            'email' => 'shared@syrian.zone',
            'email_verified' => true,
            'name' => 'Cross Platform User',
            'picture' => 'https://lh3.googleusercontent.com/a/google-pic',
        ], 200),
        'https://oauth2.googleapis.com/tokeninfo?access_token=valid-access-token' => Http::response([
            'aud' => 'web-client-id.apps.googleusercontent.com',
            'azp' => 'web-client-id.apps.googleusercontent.com',
        ], 200),
    ]);

    // 1. Exchange via id_token
    $idTokenResp = $this->postJson('/api/v1/auth/google/token', [
        'id_token' => 'valid-id-token',
        'device_name' => 'Flutter iOS',
    ])->assertOk();

    $token1 = $idTokenResp->json('data.token');
    expect($token1)->toBeString()->not->toBeEmpty()
        ->and($idTokenResp->json('data.token_type'))->toBe('Bearer')
        ->and($idTokenResp->json('data.user.id'))->toBe($existingWebUser->id)
        ->and($idTokenResp->json('data.user.email'))->toBe('shared@syrian.zone')
        // Custom R2 avatar is preserved rather than overwritten by Google picture
        ->and($idTokenResp->json('data.user.avatar_url'))->toBe('https://cdn.syrian.zone/avatars/1/custom.webp')
        // removed with the previous-release keys (ADR-0003)
        ->and($idTokenResp->json('token'))->toBe($token1)
        ->and($idTokenResp->json('token_type'))->toBe('Bearer')
        ->and($idTokenResp->json('user'))->toBe($idTokenResp->json('data.user'))
        ->and($idTokenResp->json('expires_at'))->toBe($idTokenResp->json('data.expires_at'))
        ->and(User::count())->toBe(1);

    // 2. Exchange via access_token on alias /api/v1/auth/google
    $accessTokenResp = $this->postJson('/api/v1/auth/google/token', [
        'access_token' => 'valid-access-token',
        'device_name' => 'Flutter Android',
    ])->assertOk();

    $token2 = $accessTokenResp->json('data.token');
    expect($token2)->toBeString()->not->toBeEmpty()
        ->and($accessTokenResp->json('data.user.id'))->toBe($existingWebUser->id)
        ->and(User::count())->toBe(1);

    // 3. Authenticate with Bearer token against /api/v1/user
    $this->withHeader('Authorization', 'Bearer '.$token1)
        ->getJson('/api/v1/user')
        ->assertOk()
        ->assertJsonPath('data.id', $existingWebUser->id)
        // removed with the previous-release keys (ADR-0003)
        ->assertJsonPath('id', $existingWebUser->id)
        ->assertJsonPath('email', 'shared@syrian.zone');

    // 4. Mobile token has ['mobile'] ability, so it cannot be used as an MCP agent token
    $this->withHeader('Authorization', 'Bearer '.$token1)
        ->postJson('/mcp/admin', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/list'])
        ->assertForbidden();

    // 5. Logout current device revokes only token1
    $this->withHeader('Authorization', 'Bearer '.$token1)
        ->postJson('/api/v1/auth/logout')
        ->assertOk()
        ->assertJsonPath('data', null)
        // removed with the previous-release keys (ADR-0003)
        ->assertJsonPath('ok', true)
        ->assertJsonPath('message', 'Logged out');

    expect($existingWebUser->tokens()->count())->toBe(1);

    // 6. Logout all devices revokes remaining mobile tokens
    $this->withHeader('Authorization', 'Bearer '.$token2)
        ->postJson('/api/v1/auth/logout-devices')
        ->assertOk()
        ->assertJsonPath('data', null)
        ->assertJsonPath('meta.revoked_count', 1)
        // removed with the previous-release keys (ADR-0003)
        ->assertJsonPath('ok', true)
        ->assertJsonPath('revoked_count', 1);

    expect($existingWebUser->tokens()->count())->toBe(0);
});

test('POST /api/v1/auth/google/token rejects banned users and mismatched client audiences', function () {
    Config::set('services.google.allowed_client_ids', ['web-client-id.apps.googleusercontent.com']);

    User::factory()->create([
        'email' => 'banned@syrian.zone',
        'is_banned' => true,
    ]);

    Http::fake([
        'https://oauth2.googleapis.com/tokeninfo?id_token=banned-token' => Http::response([
            'aud' => 'web-client-id.apps.googleusercontent.com',
            'sub' => 'google-banned',
            'email' => 'banned@syrian.zone',
            'email_verified' => 'true',
            'name' => 'Banned User',
        ], 200),
        'https://oauth2.googleapis.com/tokeninfo?id_token=wrong-aud-token' => Http::response([
            'aud' => 'other-app.apps.googleusercontent.com',
            'sub' => 'google-other',
            'email' => 'someone@syrian.zone',
            'email_verified' => 'true',
        ], 200),
    ]);

    $this->postJson('/api/v1/auth/google/token', ['id_token' => 'banned-token'])
        ->assertForbidden();

    $this->postJson('/api/v1/auth/google/token', ['id_token' => 'wrong-aud-token'])
        ->assertStatus(401);
});

test('GET /api/v1/transit/studio/routes lists authenticated user drafts and studio edit hides linked live route until approved', function () {
    seedCity('damascus', [
        'name_ar' => 'دمشق',
        'name_en' => 'Damascus',
        'center' => [36.29, 33.51],
        'bounds' => [[36.1, 33.4], [36.5, 33.6]],
    ]);

    $user = User::factory()->create();
    $otherUser = User::factory()->create();
    $mobileToken = $user->createToken('Flutter Test', ['mobile'])->plainTextToken;

    $liveRoute = transitRoute('route-mazzeh-1', 'damascus', [
        'user_id' => $user->id,
        'name_ar' => 'خط المزة - البرامكة',
        'name_en' => 'Mazzeh - Baramkeh',
    ]);

    transitDraft('damascus', [
        'user_id' => $otherUser->id,
        'name_ar' => 'مسودة مستخدم آخر',
        'geojson' => [
            'type' => 'FeatureCollection',
            'features' => [[
                'type' => 'Feature',
                'geometry' => ['type' => 'LineString', 'coordinates' => [[36.28, 33.50], [36.30, 33.52]]],
                'properties' => [],
            ]],
        ],
        'status' => 'pending_review',
    ]);

    // Submit an edit draft for $liveRoute using Bearer token via canonical /api/v1/transit/studio/routes
    $createResp = $this->withHeader('Authorization', 'Bearer '.$mobileToken)
        ->postJson('/api/v1/transit/studio/routes', [
            'city_id' => 'damascus',
            'route_id' => $liveRoute->id,
            'name_ar' => 'خط المزة - البرامكة (محدث)',
            'name_en' => 'Mazzeh - Baramkeh Updated',
            'mode' => 'bus',
            'color' => '#10B981',
            'geojson' => [
                'type' => 'FeatureCollection',
                'features' => [[
                    'type' => 'Feature',
                    'geometry' => ['type' => 'LineString', 'coordinates' => [[36.28, 33.50], [36.31, 33.53]]],
                    'properties' => [],
                ]],
            ],
            'stops' => [
                ['name_ar' => 'المزة', 'lat' => 33.50, 'lng' => 36.28],
                ['name_ar' => 'البرامكة', 'lat' => 33.53, 'lng' => 36.31],
            ],
        ])
        ->assertCreated();

    $draftId = $createResp->json('data.id');
    expect($draftId)->not->toBeEmpty();

    // An ordinary user's suggestion leaves the live route on the map until
    // it is reviewed; only a transit editor's edit withdraws it.
    expect($liveRoute->fresh()->status)->toBe('published');

    // GET /api/v1/transit/studio/routes returns only $user's drafts
    $listResp = $this->withHeader('Authorization', 'Bearer '.$mobileToken)
        ->getJson('/api/v1/transit/studio/routes')
        ->assertOk();

    expect($listResp->json('data'))->toHaveCount(1)
        ->and($listResp->json('data.0.id'))->toBe($draftId)
        ->and($listResp->json('data.0.route_id'))->toBe($liveRoute->id)
        ->and($listResp->json('data.0.city.id'))->toBe('damascus')
        ->and($listResp->json('data.0.linked_route.id'))->toBe($liveRoute->id);

    // Legacy alias /api/v1/studio/routes returns identical payload
    $legacyListResp = $this->withHeader('Authorization', 'Bearer '.$mobileToken)
        ->getJson('/api/v1/transit/studio/routes')
        ->assertOk();

    expect($legacyListResp->json('data'))->toHaveCount(1)
        ->and($legacyListResp->json('data.0.id'))->toBe($draftId);
});

test('GET /api/v1/navigation and superadmin PUT /api/v1/admin/navigation manage the single-source-of-truth navigation catalog', function () {
    // 1. Default public navigation catalog returns enabled items with cross-platform schema
    $publicResp = $this->getJson('/api/v1/navigation')
        ->assertOk();

    $items = $publicResp->json('data.items');
    $defaultTotalCount = count($items);
    expect($items)->toBeArray()->not->toBeEmpty();

    $transitItem = collect($items)->firstWhere('id', 'transit');
    expect($transitItem)->not->toBeNull()
        ->and($transitItem)->toHaveKeys([
            'id', 'title', 'subtitle', 'iconUrl', 'type', 'target', 'subCategories',
            'surfaces', 'enabled', 'text', 'href', 'iconKey', 'showOnHome', 'showInNavbar',
        ])
        ->and($transitItem['title'])->toBe('ترانزيت')
        ->and($transitItem['type'])->toBe('native')
        ->and($transitItem['target'])->toBe('transit_map');

    // 2. Non-superadmin cannot update navigation catalog
    $normalUser = User::factory()->create();
    $this->actingAs($normalUser)
        ->putJson('/api/v1/admin/navigation', ['items' => []])
        ->assertForbidden();

    // 3. Superadmin can update items, hide a built-in item, and add subCategories
    $superadmin = User::factory()->create(['role' => 'superadmin']);
    $this->actingAs($superadmin)
        ->get('/admin/navigation')
        ->assertOk();

    $customItems = [
        [
            'id' => 'transit',
            'title' => 'ترانزيت سوريا',
            'subtitle' => 'شبكة وخطوط النقل العام',
            'href' => '/transit',
            'iconKey' => 'transit',
            'iconUrl' => 'https://syrian.zone/assets/icons/transit.svg',
            'type' => 'native',
            'target' => 'transit_map',
            'enabled' => true,
            'surfaces' => ['home', 'navbar', 'mobile_menubar'],
            'subCategories' => [
                [
                    'id' => 'transit_studio',
                    'title' => 'استوديو المسارات',
                    'subtitle' => 'أضف أو عدل مساراً',
                    'href' => '/transit/studio',
                    'type' => 'native',
                    'target' => 'transit_studio',
                ],
            ],
        ],
        [
            'id' => 'compass',
            'title' => 'البوصلة السورية',
            'subtitle' => 'قيد التجربة',
            'href' => '/compass',
            'iconKey' => 'compass',
            'type' => 'native',
            'target' => 'compass',
            'enabled' => false,
            'surfaces' => ['home'],
            'subCategories' => [],
        ],
    ];

    $this->actingAs($superadmin)
        ->putJson('/api/v1/admin/navigation', ['items' => $customItems])
        ->assertOk();

    // 4. Public GET /api/v1/navigation excludes enabled=false by default (compass is hidden)
    $filteredPublic = $this->getJson('/api/v1/navigation')->assertOk()->json('data.items');
    expect($filteredPublic)->toHaveCount($defaultTotalCount - 1)
        ->and($filteredPublic[0]['id'])->toBe('transit')
        ->and($filteredPublic[0]['title'])->toBe('ترانزيت سوريا')
        ->and($filteredPublic[0]['subCategories'])->toHaveCount(1)
        ->and($filteredPublic[0]['subCategories'][0]['id'])->toBe('transit_studio')
        ->and(collect($filteredPublic)->firstWhere('id', 'compass'))->toBeNull();

    // 5. ?include_disabled=1 returns all items including hidden ones
    $allPublic = $this->getJson('/api/v1/navigation?include_disabled=1')->assertOk()->json('data.items');
    expect($allPublic)->toHaveCount($defaultTotalCount)
        ->and(collect($allPublic)->firstWhere('id', 'compass')['enabled'])->toBeFalse();

    // 6. Resetting with empty array restores default catalog (compass enabled again)
    $this->actingAs($superadmin)
        ->putJson('/api/v1/admin/navigation', ['items' => []])
        ->assertOk();

    expect($this->getJson('/api/v1/navigation')->json('data.items'))->toHaveCount($defaultTotalCount);
});

test('user-facing /api/v1/* write routes live in api group without unconditional web CSRF and accept Bearer tokens', function () {
    Storage::fake('public');

    $routeNames = [
        'api.v1.places.store',
        'api.v1.my.places.index',
        'api.v1.my.places.update',
        'api.v1.my.places.location.update',
        'api.v1.my.places.photos.store',
        'api.v1.my.places.resubmit',
        'api.v1.my.places.destroy',
        'api.v1.my.place-photos.destroy',
        'api.v1.my.place-photos.rotate',
        'api.v1.my.saves.index',
        'api.v1.places.save.store',
        'api.v1.places.save.destroy',
        'api.v1.board.show',
        'api.v1.board.update',
        'api.v1.quran-bookmarks.index',
        'api.v1.quran-bookmarks.store',
        'api.v1.quran-bookmarks.destroy',
        'api.v1.account.update',
        'api.v1.account.avatar.store',
        'api.v1.account.destroy',
        'api.v1.user.settings.update',
        'api.v1.user.radio-usage.store',
        'api.v1.user.radio-usage.destroy',
    ];

    foreach ($routeNames as $name) {
        $route = Route::getRoutes()->getByName($name);
        expect($route)->not->toBeNull("Missing named route {$name}");
        expect($route->middleware())->toContain('api')
            ->not->toContain('web');
    }

    $user = User::factory()->create();
    $token = $user->createToken('Flutter Client', ['mobile'])->plainTextToken;

    // POST /api/v1/places with Bearer token
    $this->withHeader('Authorization', 'Bearer '.$token)
        ->post('/api/v1/places', [
            'name' => 'مقهى النوفرة',
            'category' => 'cultural',
            'description' => 'مقهى تاريخي قديم في دمشق القديمة قرب الجامع الأموي',
            'lat' => 33.5104,
            'lng' => 36.2913,
            'photos' => [UploadedFile::fake()->image('photo.jpg', 640, 480)],
        ], ['Accept' => 'application/json'])
        ->assertCreated()
        ->assertJsonPath('data.status', 'pending');

    // PATCH /api/v1/user/settings with Bearer token
    $this->withHeader('Authorization', 'Bearer '.$token)
        ->patchJson('/api/v1/user/settings', ['settings' => ['theme' => 'dark']])
        ->assertOk()
        ->assertJsonPath('data.theme', 'dark');

    // POST /api/v1/quran-bookmarks with Bearer token
    $this->withHeader('Authorization', 'Bearer '.$token)
        ->postJson('/api/v1/quran-bookmarks', ['surah' => 1, 'ayah' => 1, 'page' => 1, 'juz' => 1])
        ->assertCreated()
        ->assertJsonPath('data.surah', 1);
});
