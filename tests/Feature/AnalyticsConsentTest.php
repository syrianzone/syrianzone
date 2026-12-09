<?php

use App\Models\User;
use App\Support\Security\InlineScripts;

/*
|--------------------------------------------------------------------------
| Analytics consent
|--------------------------------------------------------------------------
|
| The measurement id is runtime config exposed via `#sz-boot` (hydrated onto
| `window.GA_ID` by `InlineScripts::BOOT`). The gtag.js <script> tag was
| removed from the document on purpose: `resources/js/Lib/analyticsConsent.ts`
| is the only thing allowed to fetch it, and only after the visitor agrees.
|
*/

test('a configured measurement id is exposed without loading google analytics', function () {
    config(['services.google_analytics.id' => 'G-TEST123']);

    $response = $this->get('/games')->assertOk();

    expect($response->getContent())
        ->toContain('"gaId":"G-TEST123"')
        // Nothing Google-hosted may be requested before consent is recorded.
        ->not->toContain('googletagmanager.com')
        ->not->toContain('google-analytics.com');
});

test('the boot script is covered by csp hashes on public html and nonce on authenticated html', function () {
    config(['services.google_analytics.id' => 'G-TEST123']);

    $public = $this->get('/games')->assertOk();
    $bootHash = InlineScripts::cspHashes()[0];
    expect($public->headers->get('Content-Security-Policy-Report-Only'))
        ->toContain($bootHash);

    $user = User::factory()->create();
    $authed = $this->actingAs($user)->get('/games')->assertOk();
    preg_match("/'nonce-([^']+)'/", (string) $authed->headers->get('Content-Security-Policy-Report-Only'), $matches);

    expect($matches[1] ?? '')->not->toBeEmpty()
        ->and($authed->getContent())->toContain('nonce="'.$matches[1].'"');
});

test('no measurement id means no analytics id or scripts in the document', function () {
    config(['services.google_analytics.id' => null]);

    $response = $this->get('/games')->assertOk();

    expect($response->getContent())
        ->not->toContain('"gaId"')
        ->not->toContain('googletagmanager.com')
        ->not->toContain('google-analytics.com');
});
