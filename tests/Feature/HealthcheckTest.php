<?php

use App\Models\SiteSetting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;

afterEach(fn () => File::delete(storage_path('framework/draining')));

test('the healthcheck answers 200 while the container serves', function () {
    $this->get('/healthcheck')->assertOk()->assertSeeText('OK');
});

test('a draining container fails its healthcheck so the proxy moves traffic away', function () {
    File::put(storage_path('framework/draining'), '');

    $this->get('/healthcheck')->assertStatus(503)->assertSeeText('draining');
});

test('the healthcheck bypasses web middleware and does not warm or poison navigation caches', function () {
    Cache::flush();

    $this->withServerVariables(['HTTP_HOST' => 'syrianzone-app-blue:8080'])
        ->get('http://syrianzone-app-blue:8080/healthcheck')
        ->assertOk()
        ->assertSeeText('OK');

    expect(Cache::has('site_navigation'))->toBeFalse()
        ->and(Cache::has('site_shared_v2'))->toBeFalse();
});

test('cached navigation icon URLs use APP_URL even when warmed under an internal container host', function () {
    Cache::flush();
    config()->set('app.url', 'https://syrian.zone');

    $this->withServerVariables(['HTTP_HOST' => 'syrianzone-app-blue:8080'])
        ->get('http://syrianzone-app-blue:8080/')
        ->assertOk();

    $shared = SiteSetting::shared()['navigation']['items'];
    $byId = collect($shared)->keyBy('id');

    expect($byId['president']['iconUrl'])->toBe('https://syrian.zone/assets/games/president.svg')
        ->and($byId['flag_replacer']['iconUrl'])->toBe('https://syrian.zone/flag-replacer/1f1f8-1f1fe.svg');

    $mobile = collect(SiteSetting::getNavigation()['items'])->keyBy('id');
    expect($mobile['roznama']['iconUrl'])->toStartWith('https://syrian.zone/assets/icons/modules/roznama.svg');
});
