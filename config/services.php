<?php

use App\Support\Facts;

return [

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'github' => [
        'token' => env('GITHUB_TOKEN'),
    ],

    // Jard collects the posts of official channels; with a key the news map
    // reads its feed as a second opinion (app/Services/NewsMap/JardFeed.php).
    'jard' => [
        'key' => env('JARD_KEY'),
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URL'),
        // Optional comma-separated list of OAuth Client IDs (Web, Android, iOS)
        // accepted as audience (aud) when verifying native Google id_tokens.
        // Defaults to GOOGLE_CLIENT_ID when GOOGLE_ALLOWED_CLIENT_IDS is unset.
        'allowed_client_ids' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('GOOGLE_ALLOWED_CLIENT_IDS', (string) env('GOOGLE_CLIENT_ID', '')))
        ))),
    ],

    'google_places' => [
        'key' => env('GOOGLE_PLACES_API_KEY'),
        // Site-wide ceiling on paid calls, shared by every endpoint that
        // reaches Google (App\Support\Google\PlacesBudget).
        'budget_per_minute' => (int) env('GOOGLE_PLACES_BUDGET_PER_MINUTE', 20),
        'budget_per_day' => (int) env('GOOGLE_PLACES_BUDGET_PER_DAY', 1000),
    ],

    'gemini' => [
        'api_key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_DEFAULT_MODEL', 'gemini-2.5-flash'),
        'base_url' => rtrim((string) env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'), '/'),
        'budget_per_minute' => (int) env('GEMINI_BUDGET_PER_MINUTE', 15),
        'budget_per_day' => (int) env('GEMINI_BUDGET_PER_DAY', 300),
    ],

    'openweather' => [
        'key' => env('OPENWEATHER_API_KEY'),
        'url' => env('OPENWEATHER_API_URL', 'https://api.openweathermap.org/data/2.5/weather'),
    ],

    // all proxied server-side for the same reason as the weather worker above:
    // the browser never calls a third-party host directly, and going through
    // the app gets us caching plus a payload we control.
    'answers' => [
        'url' => env('ANSWERS_API_URL', 'https://answers.syrian.zone'),
    ],

    // graphql proxy also does the today-only filtering the upstream query cannot express
    'events' => [
        'url' => env('EVENTS_GRAPHQL_URL', 'https://event-backend-production-18c4.up.railway.app/graphql'),
    ],

    'prayer' => [
        'url' => env('PRAYER_API_URL', 'https://api.aladhan.com/v1/timings'),
    ],

    // the key pair that signs push notifications. no keys = no notifications.
    'web_push' => [
        'public_key' => env('WEB_PUSH_PUBLIC_KEY'),
        'private_key' => env('WEB_PUSH_PRIVATE_KEY'),
    ],

    // read at runtime, not baked into the bundle, so staging turns analytics off
    // by leaving GA_MEASUREMENT_ID empty in its .env. production keeps the id it
    // has always used.
    'google_analytics' => [
        'id' => env('GA_MEASUREMENT_ID'),
        'property_id' => env('GA4_PROPERTY_ID'),
        'credentials_path' => env('GA4_CREDENTIALS_PATH'),
        'credentials_json' => env('GA4_CREDENTIALS_JSON'),
    ],

    'halasyria' => [
        'api_key' => env('HALASYRIA_API'),
        'base_url' => 'https://cfooumftuesvlmphgyhb.supabase.co/rest/v1',
    ],

    'job_sources' => [
        // Access tokens of the job sources that ask for one, by the `token`
        // name of their entry in resources/data/job-sources.json.
        'tokens' => [
            'board' => env('JOBS_BOARD_TOKEN'),
        ],
    ],

    'metrics' => [
        // Optional bearer token guarding /api/v1/metrics; unset = public scrape.
        'token' => env('METRICS_TOKEN'),
    ],

    'cloudflare' => [
        'api_token' => env('CLOUDFLARE_API_TOKEN'),
        'zone_id' => env('CLOUDFLARE_ZONE_ID'),
        'purge_enabled' => filter_var(env('CLOUDFLARE_PURGE_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
    ],

    'x_tierlist' => [
        'enabled' => env('X_TIERLIST_ENABLED', false),
        'poll_slug' => env('X_TIERLIST_POLL_SLUG', Facts::polls()['core_slug']),
        'settle_minutes' => env('X_TIERLIST_SETTLE_MINUTES', 15),
        'min_post_interval_minutes' => env('X_TIERLIST_MIN_POST_INTERVAL_MINUTES', 720),
        'daily_post_limit' => env('X_TIERLIST_DAILY_POST_LIMIT', 2),
        'base_url' => rtrim(env('X_API_BASE_URL', 'https://api.x.com'), '/'),
        'connect_timeout' => 5,
        'timeout' => 10,
        'api_key' => env('X_API_KEY'),
        'api_secret' => env('X_API_SECRET'),
        'access_token' => env('X_ACCESS_TOKEN'),
        'access_token_secret' => env('X_ACCESS_TOKEN_SECRET'),
        'expected_user_id' => env('X_EXPECTED_USER_ID'),
    ],

];
