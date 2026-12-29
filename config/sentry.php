<?php

use App\Support\Security\SentryScrubber;

/**
 * Sentry Laravel SDK overrides.
 *
 * Uses only env keys documented in `.env.example` and static callable arrays
 * (not closures) so `php artisan config:cache` can serialize the file cleanly.
 */
return [
    'dsn' => env('SENTRY_LARAVEL_DSN'),

    'traces_sample_rate' => env('SENTRY_TRACES_SAMPLE_RATE') === null ? null : (float) env('SENTRY_TRACES_SAMPLE_RATE'),

    'enable_logs' => env('SENTRY_ENABLE_LOGS', false),

    'logs_channel_level' => env('SENTRY_LOGS_LEVEL', env('LOG_LEVEL', 'debug')),

    // Disable default PII collection, including cookies and user IP addresses.
    'send_default_pii' => false,

    // Exclude sensitive Aman requests from errors, traces and breadcrumbs.
    'before_send' => [SentryScrubber::class, 'scrub'],
    'before_send_transaction' => [SentryScrubber::class, 'scrub'],

    'before_breadcrumb' => [SentryScrubber::class, 'scrubBreadcrumb'],

    'ignore_transactions' => [
        '/up',
    ],

    'breadcrumbs' => [
        'sql_bindings' => false,
    ],

    'tracing' => [
        'sql_bindings' => false,
    ],
];
