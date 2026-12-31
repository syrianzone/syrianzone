<?php

use Laravel\Socialite\Contracts\Provider;
use Laravel\Socialite\Facades\Socialite;

function fakeGoogleRedirect(): void
{
    $provider = Mockery::mock(Provider::class);
    $provider->shouldReceive('redirect')->andReturn(redirect('https://accounts.google.com/o/oauth2/auth'));
    Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
}

test('oauth redirect stores valid relative single-slash paths as intended url', function (string $path) {
    fakeGoogleRedirect();

    $response = $this->get('/auth/google?redirect='.rawurlencode($path));

    $response->assertRedirect('https://accounts.google.com/o/oauth2/auth')
        ->assertSessionHas('url.intended', $path);
})->with([
    'simple path' => '/dashboard',
    'path with query string' => '/mishwar?q=1',
    'path with fragment' => '/muslim#quran',
    'root path' => '/',
]);

test('oauth redirect rejects unsafe open-redirect payloads', function (string $payload) {
    fakeGoogleRedirect();

    $response = $this->get('/auth/google?redirect='.rawurlencode($payload));

    $response->assertRedirect('https://accounts.google.com/o/oauth2/auth')
        ->assertSessionMissing('url.intended');
})->with([
    'backslash host' => '/\\example.com',
    'scheme-relative double slash' => '//example.com',
    'crlf injection' => "/foo\r\nbar",
    'null byte' => "/foo\x00bar",
    'del control char' => "/foo\x7fbar",
    'absolute https url' => 'https://example.com/phish',
    'javascript scheme' => 'javascript:alert(1)',
    'relative without leading slash' => 'example.com/path',
    'embedded backslash' => '/path\\to\\evil',
]);
