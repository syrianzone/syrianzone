<?php

use App\Http\Middleware\AutoLoginDevUser;

/*
|--------------------------------------------------------------------------
| Dev auto-login only in local and staging
|--------------------------------------------------------------------------
|
| AUTO_LOGIN_DEV logs every visitor in as a superadmin. It used to be honoured
| in any environment except `production`, so a misnamed or new environment
| (`prod`, `preview`, `demo`) with the flag left on was wide open. It is now an
| allow-list.
|
*/

/** Turn the flag on for one test, the way a real .env or container env would. */
function withAutoLoginFlag(?string $value): void
{
    foreach ([&$_ENV, &$_SERVER] as &$bag) {
        if ($value === null) {
            unset($bag['AUTO_LOGIN_DEV']);
        } else {
            $bag['AUTO_LOGIN_DEV'] = $value;
        }
    }
}

afterEach(function () {
    withAutoLoginFlag('false');
});

it('is on with the flag in local and staging', function (string $env) {
    config(['app.env' => $env]);
    withAutoLoginFlag('true');

    expect(AutoLoginDevUser::isDevMode())->toBeTrue();
})->with(['local', 'staging']);

it('stays off with the flag in any other environment', function (string $env) {
    config(['app.env' => $env]);
    withAutoLoginFlag('true');

    expect(AutoLoginDevUser::isDevMode())->toBeFalse();
})->with(['production', 'prod', 'preview', 'demo', 'testing', '']);

it('stays off in local without the flag', function (?string $flag) {
    config(['app.env' => 'local']);
    withAutoLoginFlag($flag);

    expect(AutoLoginDevUser::isDevMode())->toBeFalse();
})->with(['false', null]);

it('logs a visitor in as the dev superadmin in local', function () {
    config(['app.env' => 'local']);
    withAutoLoginFlag('true');

    expect($this->getJson('/api/v1/auth/user')->assertOk()->json('role'))->toBe('superadmin');
});

it('does not log a visitor in outside the allowed environments', function () {
    config(['app.env' => 'preview']);
    withAutoLoginFlag('true');

    expect($this->getJson('/api/v1/auth/user')->assertOk()->json('id'))->toBeNull();
    $this->get('/dev/impersonate/superadmin')->assertNotFound();
});
