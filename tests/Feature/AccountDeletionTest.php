<?php

use App\Models\ArbaaPlayer;
use App\Models\Board;
use App\Models\CardPlayer;
use App\Models\ChessPlayer;
use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\PlaceReport;
use App\Models\PlaceSave;
use App\Models\QuranBookmark;
use App\Models\User;
use App\Models\WasfatnaUserMap;
use App\Services\Account\AccountDeletion;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\User as SocialiteUser;

/*
|--------------------------------------------------------------------------
| Deleting an account
|--------------------------------------------------------------------------
|
| Who deleted it decides what happens next. An administrator's deletion is
| off-boarding: credentials and capabilities end, and Google sign-in is refused
| until a superadmin restores the account. The owner's own deletion closes the
| account at once, is undone by signing in within 30 days, and erases the
| personal data after that. An account deleted before the `deleted_by` marker
| existed keeps its old behaviour and is never erased.
|
*/

const DELETION_CLIENT = 'our-client.apps.googleusercontent.com';

test('a purged account retries incomplete erasure from the retained public disk', function () {
    config(['filesystems.media_disk' => 'r2', 'filesystems.legacy_media_disk' => 'r2-legacy']);
    $current = Storage::fake('r2');
    $legacy = Storage::fake('r2-legacy');
    $user = User::factory()->create();
    $user->forceFill(['deleted_by' => AccountDeletion::BY_SELF, 'deleted_at' => now()->subDays(31)])->save();
    $path = "avatars/{$user->id}/old.webp";
    $unrelated = 'avatars/99999/keep.webp';
    $current->put($path, 'avatar');
    $legacy->put($path, 'avatar');
    $legacy->put($unrelated, 'keep');
    $unavailable = Mockery::mock(Filesystem::class);
    $unavailable->shouldReceive('files')->once()->with("avatars/{$user->id}/")
        ->andThrow(new RuntimeException('fixture outage'));
    Storage::set('r2-legacy', $unavailable);

    expect(app(AccountDeletion::class)->purge($user))->toBeTrue();
    expect($user->fresh()->purged_at)->not->toBeNull()
        ->and($user->fresh()->avatar_erasure_pending)->toBeTrue();
    $current->assertMissing($path);
    $legacy->assertExists($path);

    Storage::set('r2-legacy', $legacy);
    $this->artisan('accounts:purge-deleted --dry-run')->assertSuccessful();
    $legacy->assertExists($path);
    $this->artisan('accounts:purge-deleted')->assertSuccessful();
    $legacy->assertMissing($path);
    $legacy->assertExists($unrelated);
    expect($user->fresh()->avatar_erasure_pending)->toBeFalse();
});

/** The web callback's Google answer for this account. */
function googleCallbackAs(User|string $user, string $googleId = 'google-sub-1'): void
{
    $provider = Mockery::mock(GoogleProvider::class);
    $provider->shouldReceive('stateless')->andReturnSelf();
    $provider->shouldReceive('user')->andReturn((new SocialiteUser)->setRaw([])->map([
        'id' => $googleId,
        'name' => 'Google Name',
        'email' => $user instanceof User ? $user->email : $user,
        'avatar' => 'https://lh3.googleusercontent.com/fresh-avatar',
    ]));
    Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
}

/** The mobile token exchange's Google answer for this account. */
function googleTokenAs(string $email, string $googleId = 'google-sub-1'): void
{
    Config::set('services.google.allowed_client_ids', [DELETION_CLIENT]);
    Http::fake([
        'https://oauth2.googleapis.com/tokeninfo*' => Http::response(['aud' => DELETION_CLIENT, 'sub' => $googleId]),
        'https://www.googleapis.com/oauth2/v3/userinfo' => Http::response([
            'sub' => $googleId,
            'email' => $email,
            'email_verified' => true,
            'name' => 'Google Name',
        ]),
    ]);
}

function googleUser(array $attributes = []): User
{
    return User::factory()->create(['google_id' => 'google-sub-1', ...$attributes]);
}

function sessionRowFor(User $user): void
{
    config(['session.driver' => 'database']);
    DB::table('sessions')->insert([
        'id' => 'session-of-'.$user->id,
        'user_id' => $user->id,
        'payload' => '',
        'last_activity' => now()->timestamp,
    ]);
}

describe('deleted by an administrator', function () {
    beforeEach(function () {
        $this->superadmin = User::factory()->superadmin()->create();
    });

    it('ends every credential and clears every capability', function () {
        $moderator = googleUser([
            'permissions' => ['places.approve'],
            'permission_scopes' => ['transit' => ['homs']],
            'remember_token' => 'old-remember-token',
        ]);
        $moderator->createToken('phone', ['mobile']);
        $moderator->createToken('agent', ['places.approve']);
        sessionRowFor($moderator);

        $this->actingAs($this->superadmin)
            ->deleteJson("/api/v1/admin/users/{$moderator->id}")
            ->assertOk()
            ->assertExactJson([
                'data' => null,
                'meta' => ['message' => 'تم حذف المستخدم بنجاح'],
            ]);

        $deleted = User::withTrashed()->find($moderator->id);

        expect($deleted->trashed())->toBeTrue()
            ->and($deleted->deleted_by)->toBe(AccountDeletion::BY_ADMIN)
            ->and($deleted->permissions)->toBeNull()
            ->and($deleted->permission_scopes)->toBeNull()
            ->and($deleted->remember_token)->not->toBe('old-remember-token')
            ->and($deleted->tokens()->count())->toBe(0)
            ->and(DB::table('sessions')->where('user_id', $moderator->id)->exists())->toBeFalse();
    });

    it('demotes a deleted superadmin', function () {
        $other = User::factory()->superadmin()->create();

        $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$other->id}")->assertOk();

        expect(User::withTrashed()->find($other->id)->role)->toBe('user');
    });

    it('refuses the web Google sign-in', function () {
        $moderator = googleUser(['permissions' => ['places.approve']]);
        $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$moderator->id}")->assertOk();
        app('auth')->forgetGuards();

        googleCallbackAs($moderator);
        $this->get('/auth/google/callback')->assertRedirect('/?error=account_deleted');

        $this->assertGuest('web');
        expect(User::withTrashed()->find($moderator->id)->trashed())->toBeTrue();
    });

    it('refuses the mobile token exchange', function () {
        $moderator = googleUser(['permissions' => ['places.approve']]);
        $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$moderator->id}")->assertOk();
        app('auth')->forgetGuards();

        googleTokenAs($moderator->email);
        $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
            ->assertForbidden()
            ->assertExactJson(['message' => 'تم حذف حسابك من قبل الإدارة.', 'code' => 'forbidden']);

        expect(User::withTrashed()->find($moderator->id)->trashed())->toBeTrue()
            ->and($moderator->tokens()->count())->toBe(0);
    });

    it('comes back from a superadmin restore with no capabilities and no live token', function () {
        $moderator = googleUser(['permissions' => ['places.approve']]);
        $oldToken = $moderator->createToken('phone', ['mobile'])->plainTextToken;

        $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$moderator->id}")->assertOk();
        $this->actingAs($this->superadmin)
            ->postJson("/api/v1/admin/users/{$moderator->id}/restore")
            ->assertOk()
            ->assertJsonPath('data.permissions', [])
            ->assertJsonPath('data.effective_permissions', [])
            ->assertJsonPath('data.deleted_at', null)
            ->assertJsonMissingPath('user');
        app('auth')->forgetGuards();

        $this->withToken($oldToken)->getJson('/api/v1/user')->assertUnauthorized();

        // Restored, the person can sign in again, as an ordinary user.
        googleTokenAs($moderator->email);
        $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
            ->assertOk()
            ->assertJsonPath('data.user.id', $moderator->id)
            ->assertJsonPath('data.user.effective_permissions', []);

        expect($moderator->fresh()->deleted_by)->toBeNull();
    });

    it('is never erased by the purge', function () {
        $moderator = googleUser(['name' => 'Kept Name']);
        $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$moderator->id}")->assertOk();

        $this->travel(AccountDeletion::GRACE_DAYS + 5)->days();
        $this->artisan('accounts:purge-deleted')->assertSuccessful();

        expect(User::withTrashed()->find($moderator->id))
            ->name->toBe('Kept Name')
            ->purged_at->toBeNull();
    });
});

describe('deleted by its owner', function () {
    it('revokes tokens and sessions at once and marks the account', function () {
        $user = googleUser();
        $token = $user->createToken('phone', ['mobile'])->plainTextToken;
        $user->createToken('second phone', ['mobile']);
        sessionRowFor($user);

        $this->withToken($token)->deleteJson('/api/v1/account')->assertNoContent();
        app('auth')->forgetGuards();

        $deleted = User::withTrashed()->find($user->id);

        expect($deleted->trashed())->toBeTrue()
            ->and($deleted->deleted_by)->toBe(AccountDeletion::BY_SELF)
            ->and($deleted->tokens()->count())->toBe(0)
            ->and(DB::table('sessions')->where('user_id', $user->id)->exists())->toBeFalse();

        $this->withToken($token)->getJson('/api/v1/user')->assertUnauthorized();
    });

    it('drops the url of a hosted avatar with its file', function () {
        Storage::fake('public');
        $user = googleUser();
        $user->update(['avatar_url' => "/storage/avatars/{$user->id}/a.webp"]);
        Storage::disk(config('filesystems.media_disk'))->put("avatars/{$user->id}/a.webp", 'x');

        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();

        expect(User::withTrashed()->find($user->id)->avatar_url)->toBeNull()
            ->and(Storage::disk(config('filesystems.media_disk'))->exists("avatars/{$user->id}/a.webp"))->toBeFalse();
    });

    it('is reopened, with its data, by signing in within the grace period', function () {
        $user = googleUser(['settings' => ['theme' => 'dark']]);
        $place = Place::factory()->create(['status' => 'approved']);
        PlaceSave::create(['user_id' => $user->id, 'place_id' => $place->id]);
        QuranBookmark::create(['user_id' => $user->id, 'surah' => 2, 'ayah' => 255, 'page' => 42, 'juz' => 3]);
        Board::factory()->create(['user_id' => $user->id]);

        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        app('auth')->forgetGuards();

        $this->travel(AccountDeletion::GRACE_DAYS - 1)->days();
        $this->artisan('accounts:purge-deleted')->assertSuccessful();

        googleTokenAs($user->email);
        $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
            ->assertOk()
            ->assertJsonPath('data.user.id', $user->id)
            ->assertJsonPath('data.user.name', $user->name)
            ->assertJsonPath('data.user.settings.theme', 'dark');

        $restored = $user->fresh();

        expect($restored->trashed())->toBeFalse()
            ->and($restored->deleted_by)->toBeNull()
            ->and(PlaceSave::where('user_id', $user->id)->count())->toBe(1)
            ->and(QuranBookmark::where('user_id', $user->id)->count())->toBe(1)
            ->and(Board::where('user_id', $user->id)->count())->toBe(1);
    });

    it('is reopened by the web sign-in too', function () {
        $user = googleUser();
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        app('auth')->forgetGuards();

        // The delete request above left `sanctum` as the default guard.
        auth()->shouldUse('web');

        googleCallbackAs($user);
        $this->get('/auth/google/callback')->assertRedirect('/dashboard');

        $this->assertAuthenticatedAs($user->fresh(), 'web');
    });

    it('stays closed when the account is banned', function () {
        $user = googleUser();
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        app('auth')->forgetGuards();
        DB::table('users')->where('id', $user->id)->update(['is_banned' => true]);

        googleTokenAs($user->email);
        $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
            ->assertForbidden()
            ->assertExactJson(['message' => 'تم حظر حسابك.', 'code' => 'forbidden']);

        expect(User::withTrashed()->find($user->id)->trashed())->toBeTrue();
    });

    it('is not erased when it was restored after the purge loaded it', function () {
        $user = googleUser(['name' => 'Real Name']);
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();

        $deletion = app(AccountDeletion::class);
        $stale = $deletion->duePurge()->first();
        expect($stale?->id)->toBe($user->id);

        // A superadmin restores it between the purge's listing and its write.
        User::withTrashed()->whereKey($user->id)->update(['deleted_at' => null, 'deleted_by' => null]);

        expect($deletion->purge($stale))->toBeFalse();
        $kept = User::find($user->id);
        expect($kept->name)->toBe('Real Name')->and($kept->purged_at)->toBeNull();
    });

    it('is erased after the grace period, keeping its approved places without the name', function () {
        Storage::fake('public');
        $user = googleUser(['name' => 'Real Name', 'settings' => ['quranRadioSeconds' => 90], 'permissions' => ['places.review']]);
        $email = $user->email;
        $mine = Place::factory()->create(['user_id' => $user->id, 'status' => 'approved']);
        $other = Place::factory()->create(['status' => 'approved']);
        PlaceSave::create(['user_id' => $user->id, 'place_id' => $other->id]);
        QuranBookmark::create(['user_id' => $user->id, 'surah' => 2, 'ayah' => 255, 'page' => 42, 'juz' => 3]);
        Board::factory()->create(['user_id' => $user->id]);
        DB::table('compass_results')->insert([
            'user_id' => $user->id, 'version' => 'short', 'answers' => '{}', 'scores' => '{}', 'align' => '{}',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        ArbaaPlayer::create(['user_id' => $user->id, 'handle' => 'PlayerOne', 'handle_key' => 'playerone']);
        ChessPlayer::create(['user_id' => $user->id]);
        CardPlayer::create(['user_id' => $user->id, 'game' => 'tarneeb']);
        PlaceReport::create(['user_id' => $user->id, 'place_id' => $other->id, 'reason' => 'closed']);
        PlaceEditSuggestion::create(['user_id' => $user->id, 'place_id' => $other->id, 'note' => 'Updated hours']);
        WasfatnaUserMap::create(['legacy_user_id' => 777001, 'user_id' => $user->id, 'matched_by' => 'email']);

        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        Storage::disk(config('filesystems.media_disk'))->put("avatars/{$user->id}/late.webp", 'x');

        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();
        $this->artisan('accounts:purge-deleted')->expectsOutputToContain('1 account(s) erased')->assertSuccessful();

        $erased = User::withTrashed()->find($user->id);

        expect($erased->trashed())->toBeTrue()
            ->and($erased->purged_at)->not->toBeNull()
            ->and($erased->name)->toBe(AccountDeletion::ERASED_NAME)
            ->and($erased->email)->toBe("deleted-{$user->id}@deleted.invalid")
            ->and($erased->google_id)->toBeNull()
            ->and($erased->avatar_url)->toBeNull()
            ->and($erased->settings)->toBeNull()
            ->and($erased->permissions)->toBeNull()
            ->and(User::withTrashed()->where('email', $email)->exists())->toBeFalse()
            ->and(PlaceSave::where('user_id', $user->id)->count())->toBe(0)
            ->and(QuranBookmark::where('user_id', $user->id)->count())->toBe(0)
            ->and(Board::where('user_id', $user->id)->count())->toBe(0)
            ->and(DB::table('compass_results')->where('user_id', $user->id)->count())->toBe(0)
            ->and(ArbaaPlayer::where('user_id', $user->id)->count())->toBe(0)
            ->and(ChessPlayer::where('user_id', $user->id)->count())->toBe(0)
            ->and(CardPlayer::where('user_id', $user->id)->count())->toBe(0)
            ->and(PlaceReport::where('user_id', $user->id)->count())->toBe(0)
            ->and(PlaceEditSuggestion::where('user_id', $user->id)->count())->toBe(0)
            ->and(WasfatnaUserMap::where('user_id', $user->id)->count())->toBe(0)
            ->and(Storage::disk(config('filesystems.media_disk'))->exists("avatars/{$user->id}/late.webp"))->toBeFalse();

        // The public contribution stays, under no one's name.
        expect($mine->fresh()->status)->toBe('approved')
            ->and($mine->fresh()->user->name)->toBe(AccountDeletion::ERASED_NAME);
    });

    it('lists what a dry run would erase and changes nothing', function () {
        $user = googleUser(['name' => 'Real Name']);
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();

        $this->artisan('accounts:purge-deleted --dry-run')
            ->expectsOutputToContain("Would erase user #{$user->id}")
            ->assertSuccessful();

        expect(User::withTrashed()->find($user->id))
            ->name->toBe('Real Name')
            ->purged_at->toBeNull();
    });

    it('erases once: a second run finds nothing', function () {
        $user = googleUser();
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();

        $this->artisan('accounts:purge-deleted')->assertSuccessful();
        $purgedAt = User::withTrashed()->find($user->id)->purged_at;

        $this->travel(1)->days();
        $this->artisan('accounts:purge-deleted')->expectsOutputToContain('0 account(s) erased')->assertSuccessful();

        expect(User::withTrashed()->find($user->id)->purged_at->eq($purgedAt))->toBeTrue();
    });

    it('starts a new account when the owner signs in after the grace period', function () {
        $user = googleUser(['name' => 'Real Name']);
        $email = $user->email;
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        app('auth')->forgetGuards();

        // Before the scheduled purge has run: the sign-in erases it itself.
        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();

        googleTokenAs($email);
        $newId = $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
            ->assertOk()
            ->assertJsonPath('data.user.email', $email)
            ->json('data.user.id');

        expect($newId)->not->toBe($user->id)
            ->and(User::withTrashed()->find($user->id)->purged_at)->not->toBeNull()
            ->and(User::withTrashed()->find($user->id)->name)->toBe(AccountDeletion::ERASED_NAME);
    });

    it('cannot be restored once erased', function () {
        $user = googleUser();
        $this->actingAs($user)->deleteJson('/api/v1/account')->assertNoContent();
        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();
        $this->artisan('accounts:purge-deleted')->assertSuccessful();

        $this->actingAs(User::factory()->superadmin()->create())
            ->postJson("/api/v1/admin/users/{$user->id}/restore")
            ->assertUnprocessable();

        expect(User::withTrashed()->find($user->id)->trashed())->toBeTrue();
    });
});

describe('deleted before the marker existed', function () {
    beforeEach(function () {
        $this->legacy = googleUser(['name' => 'Legacy Name', 'permissions' => ['places.review']]);
        $this->legacy->delete();
        // As every row trashed before this release is: no marker.
        expect($this->legacy->fresh()?->deleted_by)->toBeNull();
    });

    it('is never erased, however old', function () {
        $this->travel(400)->days();
        $this->artisan('accounts:purge-deleted')->expectsOutputToContain('0 account(s) erased')->assertSuccessful();

        expect(User::withTrashed()->find($this->legacy->id))
            ->name->toBe('Legacy Name')
            ->purged_at->toBeNull();
    });

    it('is still reopened by signing in, as before', function () {
        googleTokenAs($this->legacy->email);
        $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
            ->assertOk()
            ->assertJsonPath('data.user.id', $this->legacy->id);

        expect($this->legacy->fresh()->trashed())->toBeFalse();
    });
});

it('still refuses a banned account at both Google sign-ins', function () {
    $banned = googleUser(['is_banned' => true]);

    googleCallbackAs($banned);
    $this->get('/auth/google/callback')->assertRedirect('/?error=banned');
    $this->assertGuest('web');

    googleTokenAs($banned->email);
    $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok'])
        ->assertForbidden()
        ->assertExactJson(['message' => 'تم حظر حسابك.', 'code' => 'forbidden']);

    expect($banned->tokens()->count())->toBe(0);
});

it('runs the purge from the scheduler', function () {
    $events = collect(app(Schedule::class)->events())
        ->filter(fn ($event) => str_contains((string) $event->command, 'accounts:purge-deleted'));

    expect($events)->toHaveCount(1);
});
