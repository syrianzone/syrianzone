<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Official National Early Warning Feed (ClimWeb / CAP 1.2)
    |--------------------------------------------------------------------------
    |
    | Syrian Ministry of Emergency and Disaster Management (MED) publishes
    | official Common Alerting Protocol (CAP 1.2) warnings via ClimWeb.
    |
    */
    'source_key' => 'climweb_syria',

    'source_name' => 'وزارة الطوارئ وإدارة الكوارث',

    'portal_url' => env('ALERTS_PORTAL_URL', 'https://climweb.med.gov.sy/'),

    'feed_url' => env('ALERTS_CAP_RSS_URL', 'https://climweb.med.gov.sy/api/cap/rss.xml'),

    /*
    |--------------------------------------------------------------------------
    | Allowed CAP XML Hosts (SSRF Protection)
    |--------------------------------------------------------------------------
    |
    | RSS item links are fetched to retrieve full CAP 1.2 XML documents. Only
    | HTTPS URLs on these hosts are fetched automatically during sync.
    |
    */
    'allowed_hosts' => array_values(array_filter(array_map(
        static fn (string $host): string => strtolower(trim($host)),
        explode(',', (string) env('ALERTS_ALLOWED_HOSTS', 'climweb.med.gov.sy')),
    ))),

    'http_timeout_seconds' => max(5, (int) env('ALERTS_HTTP_TIMEOUT', 20)),

    'max_items_per_sync' => max(10, (int) env('ALERTS_MAX_ITEMS_PER_SYNC', 100)),

    /*
    |--------------------------------------------------------------------------
    | Sync Freshness Thresholds (Minutes)
    |--------------------------------------------------------------------------
    |
    | Used to report honest feed health to citizens so an upstream outage is
    | never misinterpreted as "all clear / no active hazards".
    |
    */
    'stale_after_minutes' => max(15, (int) env('ALERTS_STALE_AFTER_MINUTES', 90)),

    'outage_failure_threshold' => max(1, (int) env('ALERTS_OUTAGE_FAILURE_THRESHOLD', 3)),
];
