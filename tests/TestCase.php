<?php

namespace Tests;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /**
     * Sign in as a browser session does: on the `web` guard, with no guard
     * state left over from an earlier request in the same test.
     *
     * The app instance outlives each request in a test. A request through
     * `auth:sanctum` switches the default guard to `sanctum` and leaves the
     * Sanctum guard holding the user it resolved, so a later actingAs() for a
     * different user either landed on the wrong guard or was shadowed by that
     * cached user. Production builds this state fresh per request. Routes
     * under `auth:sanctum` still see this user: Sanctum checks `web` first.
     */
    public function actingAs(Authenticatable $user, $guard = null)
    {
        if ($guard === null) {
            $this->app['auth']->forgetGuards();
            $guard = 'web';
        }

        return parent::actingAs($user, $guard);
    }
}
