<?php

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;

function fakeGoogleLogin(string $email): void {
  $provider = Mockery::mock(\Laravel\Socialite\Two\GoogleProvider::class);
  $provider->shouldReceive('stateless')->andReturnSelf();
  $provider->shouldReceive('user')->andReturn((new SocialiteUser)->setRaw([])->map([
    'id' => 'google-id-1',
    'name' => 'Google Name',
    'email' => $email,
    'avatar' => 'https://lh3.googleusercontent.com/fresh-avatar',
  ]));
  Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
}

test('guest cannot upload an avatar', function () {
  Storage::fake('public');

  $this->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('a.jpg', 300, 300),
  ])->assertUnauthorized();
});

test('user can upload an avatar', function () {
  Storage::fake('public');
  $user = User::factory()->create();

  $response = $this->actingAs($user)
    ->postJson('/api/v1/account/avatar', [
      'avatar' => UploadedFile::fake()->image('a.jpg', 640, 480),
    ])
    ->assertOk();

  $files = Storage::disk('public')->files("avatars/{$user->id}");
  expect($files)->toHaveCount(1);
  $path = $files[0];
  expect($path)->toEndWith('.webp');

  $url = $response->json('data.avatar_url');
  // Local disks resolve to a root-relative path (immune to APP_URL config)
  expect($url)->toBe('/storage/' . $path);
  expect($user->fresh()->avatar_url)->toBe($url);

  // server-side square crop to 256
  [$width, $height] = getimagesizefromstring(Storage::disk('public')->get($path));
  expect($width)->toBe(256);
  expect($height)->toBe(256);
});

test('a second upload deletes the previous hosted avatar file', function () {
  Storage::fake('public');
  $user = User::factory()->create();

  $this->actingAs($user)->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('a.jpg', 300, 300),
  ])->assertOk();
  $firstPath = Storage::disk('public')->files("avatars/{$user->id}")[0];

  $this->actingAs($user)->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('b.png', 300, 300),
  ])->assertOk();

  Storage::disk('public')->assertMissing($firstPath);
  expect(Storage::disk('public')->files("avatars/{$user->id}"))->toHaveCount(1);
});

test('a google-hosted old avatar url is left alone, only the row is updated', function () {
  Storage::fake('public');
  $user = User::factory()->create(['avatar_url' => 'https://lh3.googleusercontent.com/a/old-avatar=s96-c']);

  $response = $this->actingAs($user)->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('a.jpg', 300, 300),
  ])->assertOk();

  expect($user->fresh()->avatar_url)->toBe($response->json('data.avatar_url'));
  expect(Storage::disk('public')->files("avatars/{$user->id}"))->toHaveCount(1);
});

test('avatar replacement recognises the configured S3 host and leaves unrelated hosts alone', function () {
  config(['filesystems.media_disk' => 's3']);
  $disk = Storage::fake('s3', ['url' => 'https://avatar-cdn.example.test']);
  $user = User::factory()->create();
  $upload = fn () => $this->actingAs($user)->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('avatar.png', 300, 300),
  ])->assertOk();

  $firstUrl = $upload()->json('data.avatar_url');
  expect($firstUrl)->toStartWith('https://avatar-cdn.example.test/');
  $firstPath = ltrim(parse_url($firstUrl, PHP_URL_PATH), '/');
  $upload();
  $disk->assertMissing($firstPath);

  $foreignPath = "avatars/{$user->id}/foreign.webp";
  $disk->put($foreignPath, 'separate file');
  $user->update(['avatar_url' => 'https://unrelated.example.test/'.$foreignPath]);
  $upload();
  $disk->assertExists($foreignPath);
});

test('rejects a non-image upload', function () {
  Storage::fake('public');

  $this->actingAs(User::factory()->create())->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf'),
  ])->assertStatus(422)
    ->assertJsonValidationErrors('avatar')
    ->assertJsonPath('errors.avatar.0', 'الملف يجب أن يكون صورة');
});

test('rejects an unsupported image format with the arabic mimes message', function () {
  Storage::fake('public');

  $this->actingAs(User::factory()->create())->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('a.gif', 300, 300),
  ])->assertStatus(422)
    ->assertJsonPath('errors.avatar.0', 'الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP');
});

test('rejects a missing avatar with the arabic required message', function () {
  Storage::fake('public');

  $this->actingAs(User::factory()->create())->postJson('/api/v1/account/avatar', [])
    ->assertStatus(422)
    ->assertJsonPath('errors.avatar.0', 'اختر صورة');
});

test('rejects an upload above 4MB', function () {
  Storage::fake('public');

  $this->actingAs(User::factory()->create())->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('big.jpg')->size(5000),
  ])->assertStatus(422)
    ->assertJsonValidationErrors('avatar')
    ->assertJsonPath('errors.avatar.0', 'حجم الصورة يجب ألا يتجاوز 4 ميغابايت');
});

test('rejects a too-small avatar with the arabic dimensions message', function () {
  Storage::fake('public');

  $this->actingAs(User::factory()->create())->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('small.png', 32, 32),
  ])->assertStatus(422)
    ->assertJsonPath('errors.avatar.0', 'أبعاد الصورة يجب أن تكون بين 64x64 و 6000x6000 بكسل');
});

test('google login does not clobber a custom avatar', function () {
  Storage::fake('public');
  $user = User::factory()->create();

  $this->actingAs($user)->postJson('/api/v1/account/avatar', [
    'avatar' => UploadedFile::fake()->image('a.jpg', 300, 300),
  ])->assertOk();
  $custom = $user->fresh()->avatar_url;

  // The upload ran under the api (Sanctum) guard; a real callback is a fresh
  // request on the web guard, so reset the guards as a new request would.
  $this->app['auth']->shouldUse('web');
  $this->app['auth']->forgetGuards();
  fakeGoogleLogin($user->email);
  $this->get('/auth/google/callback')->assertRedirect();

  expect($user->fresh()->avatar_url)->toBe($custom);
});

test('google login still refreshes a google-hosted avatar', function () {
  Storage::fake('public');
  $user = User::factory()->create(['avatar_url' => 'https://lh3.googleusercontent.com/a/stale']);

  fakeGoogleLogin($user->email);
  $this->get('/auth/google/callback')->assertRedirect();

  expect($user->fresh()->avatar_url)->toBe('https://lh3.googleusercontent.com/fresh-avatar');
});

test('google login keeps a display name the user chose', function () {
  $user = User::factory()->create(['email' => 'macdoos@example.com', 'name' => 'macdoos', 'role' => 'user']);

  $google = Mockery::mock();
  $google->shouldReceive('getEmail')->andReturn('macdoos@example.com');
  $google->shouldReceive('getName')->andReturn('Real Name');
  $google->shouldReceive('getId')->andReturn('google-123');
  $google->shouldReceive('getAvatar')->andReturn('https://lh3.googleusercontent.com/a/x');

  $provider = Mockery::mock(\Laravel\Socialite\Two\GoogleProvider::class);
  $provider->shouldReceive('stateless')->andReturnSelf();
  $provider->shouldReceive('user')->andReturn($google);
  \Laravel\Socialite\Facades\Socialite::shouldReceive('driver')->with('google')->andReturn($provider);

  $this->get('/auth/google/callback');

  expect($user->fresh()->name)->toBe('macdoos');
});
