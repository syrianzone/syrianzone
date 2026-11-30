<?php

use App\Models\Contributor;
use App\Models\User;
use App\Services\Auth\MobileTokenIssuer;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Sign-in, the account and the signed-in user's own data
|--------------------------------------------------------------------------
|
| Each endpoint is called with data that fills every part of its shape, and
| its real body is validated against the schema docs/reference/openapi.json
| documents for it (tests/Support/Contract.php). The user object is the first
| thing a client reads, so it is checked with every optional part present:
| settings of each type, a prayer log, home links and a governorate scope.
|
*/

/** A user whose auth payload has something in every field. */
function contractAccountUser(): User
{
    return User::factory()->create([
        'avatar_url' => 'https://cdn.syrian.zone/avatars/1/custom.webp',
        'permissions' => ['transit.view', 'transit.edit'],
        'permission_scopes' => ['transit' => ['damascus', 'homs']],
        'settings' => [
            'theme' => 'dark',
            'fontFamily' => 'system',
            'governorate' => 'damascus',
            'eventsGovernorate' => 'homs',
            'showWeather' => true,
            'showPrayerTimes' => false,
            'showEvents' => true,
            'useCustomCoords' => true,
            'customLat' => 33.5,
            'customLon' => 36.3,
            'customLinks' => [['id' => 'link-1', 'url' => 'https://example.com', 'name' => 'Example']],
            'muslimCity' => 'homs',
            'muslimMethod' => 3,
            'muslimUseCustomCoords' => true,
            'muslimLat' => 34.7,
            'muslimLon' => 36.7,
            'prayerLog' => ['2026-09-10' => ['Fajr' => true, 'Isha' => false]],
            'quranLastPage' => 42,
            'quranLastJuz' => 3,
            'quranPageAt' => 1789000000,
            'quranReciterId' => 'husary',
            'quranRadioBytes' => 1024,
            'quranRadioSeconds' => 60,
        ],
    ]);
}

describe('the signed-in user', function () {
    it('answers the user object, with every part of it filled', function () {
        $user = contractAccountUser();

        $response = $this->actingAs($user)->getJson('/api/v1/user')->assertOk()
            ->assertJsonPath('data.id', $user->id)
            ->assertJsonPath('data.role', 'user')
            ->assertJsonPath('data.transit_scope', ['damascus', 'homs'])
            ->assertJsonPath('data.settings.prayerLog.2026-09-10.Fajr', true);

        assertMatchesContract($response, 'GET', '/v1/user');
    });

    it('answers a user with no settings, permissions or scope', function () {
        $response = $this->actingAs(User::factory()->create())->getJson('/api/v1/user')->assertOk()
            ->assertJsonPath('data.settings', null)
            ->assertJsonPath('data.transit_scope', null);

        expect($response->getContent())->toContain('"permission_scopes":{}');
        assertMatchesContract($response, 'GET', '/v1/user');
    });

    it('answers a superadmin', function () {
        $response = $this->actingAs(User::factory()->superadmin()->create())->getJson('/api/v1/user')->assertOk()
            ->assertJsonPath('data.role', 'superadmin');

        assertMatchesContract($response, 'GET', '/v1/user');
    });
});

describe('mobile sign-in', function () {
    it('exchanges a Google token for a mobile token and the user', function () {
        Config::set('services.google.allowed_client_ids', ['ios-client-id.apps.googleusercontent.com']);
        Http::fake([
            'https://oauth2.googleapis.com/tokeninfo?id_token=valid-id-token' => Http::response([
                'aud' => 'ios-client-id.apps.googleusercontent.com',
                'sub' => 'google-sub-123',
                'email' => 'contract@syrian.zone',
                'email_verified' => 'true',
                'name' => 'Contract User',
                'picture' => 'https://lh3.googleusercontent.com/a/google-pic',
            ], 200),
        ]);

        $response = $this->postJson('/api/v1/auth/google/token', ['id_token' => 'valid-id-token', 'device_name' => 'Pixel'])
            ->assertOk()
            ->assertJsonPath('data.token_type', 'Bearer')
            ->assertJsonPath('data.user.email', 'contract@syrian.zone');

        expect($response->json('data.token'))->toBeString()->not->toBeEmpty()
            ->and($response->json('data.expires_at'))->toBeString();
        assertMatchesContract($response, 'POST', '/v1/auth/google/token');
    });

    it('refreshes a mobile token', function () {
        $user = contractAccountUser();
        $token = app(MobileTokenIssuer::class)->issue($user, 'Pixel')->plainTextToken;

        $response = $this->withToken($token)->postJson('/api/v1/auth/token/refresh')->assertOk()
            ->assertJsonPath('data.user.id', $user->id);

        expect($response->json('data.token'))->toBeString()->not->toBe($token);
        assertMatchesContract($response, 'POST', '/v1/auth/token/refresh');
    });

    it('signs out one device, then all of them', function () {
        $user = User::factory()->create();
        $issuer = app(MobileTokenIssuer::class);
        $first = $issuer->issue($user, 'Pixel')->plainTextToken;
        $second = $issuer->issue($user, 'iPad')->plainTextToken;
        $issuer->issue($user, 'iPhone');

        $response = $this->withToken($first)->postJson('/api/v1/auth/logout')->assertOk()->assertJsonPath('data', null);
        assertMatchesContract($response, 'POST', '/v1/auth/logout');

        // A new request: the guard would otherwise keep the first token's user.
        $this->app['auth']->forgetGuards();

        $response = $this->withToken($second)->postJson('/api/v1/auth/logout-devices')->assertOk()
            ->assertJsonPath('data', null)
            ->assertJsonPath('meta.revoked_count', 2);
        assertMatchesContract($response, 'POST', '/v1/auth/logout-devices');

        expect($user->tokens()->count())->toBe(0);
    });
});

describe('the account', function () {
    it('renames the account and answers the user', function () {
        $user = contractAccountUser();

        $response = $this->actingAs($user)
            ->patchJson('/api/v1/account', ['name' => 'اسم جديد', 'email' => $user->email])
            ->assertOk()
            ->assertJsonPath('data.name', 'اسم جديد')
            ->assertJsonPath('meta.message', 'تم تحديث الحساب بنجاح');

        assertMatchesContract($response, 'PATCH', '/v1/account');
    });

    it('stores an avatar and answers its url', function () {
        Storage::fake('public');

        $response = $this->actingAs(User::factory()->create())
            ->postJson('/api/v1/account/avatar', ['avatar' => UploadedFile::fake()->image('a.jpg', 640, 480)])
            ->assertOk();

        expect($response->json('data.avatar_url'))->toBeString()->not->toBeEmpty()
            // removed with the previous-release keys (ADR-0003)
            ->and($response->json('avatar_url'))->toBe($response->json('data.avatar_url'));
        assertMatchesContract($response, 'POST', '/v1/account/avatar');
    });

    it('deletes the account with no body', function () {
        $this->actingAs(User::factory()->create())->deleteJson('/api/v1/account')->assertNoContent();
    });

    it('saves settings and answers the stored settings', function () {
        $response = $this->actingAs(contractAccountUser())
            ->patchJson('/api/v1/user/settings', ['settings' => ['theme' => 'light', 'prayerLog' => ['2026-09-11' => ['Dhuhr' => true]]]])
            ->assertOk()
            ->assertJsonPath('data.theme', 'light')
            ->assertJsonPath('data.governorate', 'damascus');

        assertMatchesContract($response, 'PATCH', '/v1/user/settings');
    });

    it('counts listening time and answers the totals', function () {
        $user = User::factory()->create();

        $response = $this->actingAs($user)
            ->postJson('/api/v1/user/radio-usage', ['seconds' => 30, 'bytes' => 480000])
            ->assertOk()
            ->assertJsonPath('data', ['bytes' => 480000, 'seconds' => 30]);
        assertMatchesContract($response, 'POST', '/v1/user/radio-usage');

        $this->actingAs($user)->deleteJson('/api/v1/user/radio-usage')->assertNoContent();
    });
});

describe('the board', function () {
    it('answers an empty board, then the saved one', function () {
        $user = User::factory()->create();

        $empty = $this->actingAs($user)->getJson('/api/v1/board')->assertOk()
            ->assertJsonPath('data', ['document' => null, 'updated_at' => null]);
        assertMatchesContract($empty, 'GET', '/v1/board');

        $saved = $this->actingAs($user)->putJson('/api/v1/board', ['document' => [
            'v' => 1,
            'activeId' => 'd_main',
            'updatedAt' => '2026-07-18T09:12:44.120Z',
            'dashboards' => [['id' => 'd_main', 'name' => 'الرئيسية', 'widgets' => [
                ['i' => 'w_a', 'd' => 'clock', 'w' => 4, 'h' => 1, 'c' => []],
                ['i' => 'w_b', 'd' => 'notes', 'w' => 12, 'h' => 2, 'c' => ['text' => 'مرحبا']],
            ]]],
        ]])->assertOk();
        expect($saved->json('data.updated_at'))->toBeString();
        assertMatchesContract($saved, 'PUT', '/v1/board');

        $stored = $this->actingAs($user)->getJson('/api/v1/board')->assertOk()
            ->assertJsonPath('data.document.dashboards.0.widgets.1.c.text', 'مرحبا')
            ->assertJsonPath('data.updated_at', $saved->json('data.updated_at'));
        assertMatchesContract($stored, 'GET', '/v1/board');
    });
});

describe('Quran bookmarks', function () {
    it('saves a bookmark, lists it and removes it', function () {
        $user = User::factory()->create();

        $saved = $this->actingAs($user)
            ->postJson('/api/v1/quran-bookmarks', ['surah' => 2, 'ayah' => 255, 'page' => 42, 'juz' => 3])
            ->assertCreated()
            ->assertJsonPath('data.surah', 2)
            ->assertJsonPath('data.ayah', 255);
        expect($saved->json('data.created_at'))->toBeString();
        assertMatchesContract($saved, 'POST', '/v1/quran-bookmarks');

        $list = $this->actingAs($user)->getJson('/api/v1/quran-bookmarks')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0', $saved->json('data'));
        assertMatchesContract($list, 'GET', '/v1/quran-bookmarks');

        $this->actingAs($user)->deleteJson('/api/v1/quran-bookmarks/2/255')->assertNoContent();

        $empty = $this->actingAs($user)->getJson('/api/v1/quran-bookmarks')->assertOk()->assertJsonPath('data', []);
        assertMatchesContract($empty, 'GET', '/v1/quran-bookmarks');
    });
});

describe('contributors', function () {
    it('lists contributors a page at a time', function () {
        Contributor::factory()->count(3)->create();
        Contributor::factory()->create(['avatar_url' => null, 'profile_url' => null, 'total_contributions' => 500]);

        $response = $this->getJson('/api/v1/contributors')->assertOk()
            ->assertJsonCount(4, 'data')
            ->assertJsonPath('data.0.total_contributions', 500)
            ->assertJsonPath('data.0.avatar_url', null)
            ->assertJsonPath('meta.pagination', ['current_page' => 1, 'last_page' => 1, 'per_page' => 20, 'total' => 4]);

        assertMatchesContract($response, 'GET', '/v1/contributors');
    });

    it('shows one contributor with their contributions', function () {
        $contributor = Contributor::factory()->create();
        $contributor->contributions()->create([
            'type' => 'PR', 'description' => 'Fix the prayer times cache', 'repository' => 'syrianzone/syrianzone',
            'url' => 'https://github.com/syrianzone/syrianzone/pull/1', 'date' => '2026-01-15',
        ]);
        $contributor->contributions()->create([
            'type' => 'Issue', 'description' => null, 'repository' => 'syrianzone/syrianzone', 'url' => null, 'date' => '2026-02-01',
        ]);

        $response = $this->getJson("/api/v1/contributors/{$contributor->id}")->assertOk()
            ->assertJsonPath('data.id', $contributor->id)
            ->assertJsonCount(2, 'data.contributions')
            ->assertJsonPath('data.contributions.0.type', 'PR')
            ->assertJsonPath('data.contributions.1.description', null);

        assertMatchesContract($response, 'GET', '/v1/contributors/{contributor}');
    });
});

describe('directory suggestions', function () {
    it('takes a suggestion and answers its id', function () {
        $response = $this->actingAs(User::factory()->create())
            ->postJson('/api/v1/suggestions/syofficial', [
                'kind' => 'add',
                'title' => 'هيئة الاستثمار السورية',
                'details' => 'يرجى إضافة الحساب الرسمي الموثق لهيئة الاستثمار السورية على منصة إكس.',
                'payload' => ['category_id' => 'ministries', 'account_url' => 'https://x.com/syriainvest'],
            ])
            ->assertCreated();

        expect($response->json('data.id'))->toBeInt()
            ->and($response->json('meta.message'))->toBeString()->not->toBeEmpty();
        assertMatchesContract($response, 'POST', '/v1/suggestions/{module}');
    });
});

describe('the previous release\'s account paths', function () {
    // Removed with routes/api-previous-client.php and the previous_client
    // block in routes/web.php.
    it('still answers the bare user, and null for a guest', function (string $path) {
        expect($this->getJson($path)->assertOk()->getContent())->toBe('{}');

        $user = User::factory()->create();
        $this->actingAs($user)->getJson($path)->assertOk()
            ->assertJsonPath('id', $user->id)
            ->assertJsonMissingPath('data');
    })->with(['/api/v1/auth/user', '/user']);
});
