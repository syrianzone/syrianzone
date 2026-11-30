<?php

use App\Models\User;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as Router;

/*
|--------------------------------------------------------------------------
| No route counts a request twice
|--------------------------------------------------------------------------
|
| ThrottleRequests keys an unprefixed numeric limit (`throttle:60,1`) by the
| caller alone, not by the route. Two of them on one route therefore share a
| counter, each request is counted twice, and the tighter limit is halved in
| practice. A second numeric limit on a route needs its own prefix
| (`throttle:20,1,name`), or a named limiter.
|
*/

it('gives every stacked numeric throttle its own counter', function () {
    $offenders = collect(Router::getRoutes()->getRoutes())
        ->filter(function (Route $route) {
            $unprefixed = collect($route->gatherMiddleware())
                ->filter(fn ($m) => is_string($m) && preg_match('/^throttle:\d+(,\d+)?$/', $m) === 1);

            return $unprefixed->count() > 1;
        })
        ->map(fn (Route $route) => implode('|', $route->methods()).' '.$route->uri())
        ->values()
        ->all();

    expect($offenders)->toBe([]);
});

it('refuses the 21st compass result in a minute, not the 11th', function () {
    $user = User::factory()->create();

    foreach (range(1, 20) as $_) {
        expect($this->actingAs($user)->postJson('/api/v1/compass/results', [])->status())->toBe(422);
    }

    $this->actingAs($user)->postJson('/api/v1/compass/results', [])->assertTooManyRequests();
});

it('limits account edits and deletion on counters of their own', function () {
    $throttles = fn (string $name) => collect(Router::getRoutes()->getByName($name)->gatherMiddleware())
        ->filter(fn ($m) => is_string($m) && str_starts_with($m, 'throttle:'))
        ->values()
        ->all();

    // Prefixed: an unprefixed limit would share the caller's counter with every
    // other route, and a busy session could then not delete its account.
    expect($throttles('api.v1.account.update'))->toBe(['throttle:20,1,account-update'])
        ->and($throttles('api.v1.account.destroy'))->toBe(['throttle:5,1,account-delete']);
});

it('refuses the 21st account edit in a minute', function () {
    $user = User::factory()->create();

    foreach (range(1, 20) as $_) {
        $this->actingAs($user)->patchJson('/api/v1/account', ['name' => 'اسم'])->assertOk();
    }

    $this->actingAs($user)->patchJson('/api/v1/account', ['name' => 'اسم'])->assertTooManyRequests();
});
