<?php

use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Laravel\Sanctum\Http\Middleware\AuthenticateSession;
use Laravel\Sanctum\Sanctum;

return [

    'stateful' => explode(',', env('SANCTUM_STATEFUL_DOMAINS', sprintf(
        '%s%s%s',
        'localhost,localhost:3000,127.0.0.1,127.0.0.1:8000,::1',
        Sanctum::currentApplicationUrlWithPort(),
        Sanctum::currentRequestHost(),
    ))),

    'guard' => ['web'],

    // Deliberately null: agent API tokens carry a per-token "expires_at" that
    // the minting superadmin chooses (see App\Http\Controllers\ApiTokenAdminController),
    // so a blanket global would silently override that choice. Leave it null
    // unless you want a hard ceiling.

    'expiration' => env('SANCTUM_EXPIRATION'),

    // Days a mobile session token (ability `mobile`, minted by the Google
    // token exchange) stays valid. The app extends it before then with
    // POST /api/v1/auth/token/refresh. Applied per token as "expires_at", so
    // agent tokens keep the lifetime their minting admin chose.

    'mobile_token_ttl_days' => (int) env('SANCTUM_MOBILE_TOKEN_TTL_DAYS', 90),

    'token_prefix' => env('SANCTUM_TOKEN_PREFIX', 'sz_'),

    'middleware' => [
        'authenticate_session' => AuthenticateSession::class,
        'encrypt_cookies' => EncryptCookies::class,
        'validate_csrf_token' => ValidateCsrfToken::class,
    ],

];
