<?php

namespace App\Services\Stats;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Fetches strictly public-safe, zero-PII aggregate traffic and custom event
 * summaries from the Google Analytics 4 Data API (v1beta) using a read-only
 * service account. Uses PHP's native OpenSSL JWT signing so no heavy gRPC
 * Composer packages are required.
 */
final class Ga4AnalyticsService
{
    public const CACHE_KEY = 'platform_stats:ga4:v4';

    private const FAILURE_COOLDOWN_KEY = 'platform_stats:ga4:failed';

    private const FAILURE_COOLDOWN_SECONDS = 300; // 5 minutes

    private const CACHE_TTL_SECONDS = 21600; // 6 hours

    private const DATA_API_BASE = 'https://analyticsdata.googleapis.com/v1beta';

    /** Minimum 30-day active users required to publish a country individually (k-anonymity). */
    private const MIN_COUNTRY_USERS = 10;

    /**
     * Concise Arabic country names where ICU's default is overly verbose.
     *
     * @var array<string, string>
     */
    private const COUNTRY_NAME_OVERRIDES = [
        'SY' => 'سوريا',
        'AE' => 'الإمارات',
        'SA' => 'السعودية',
        'US' => 'الولايات المتحدة',
        'GB' => 'المملكة المتحدة',
        'PS' => 'فلسطين',
        'TR' => 'تركيا',
        'DE' => 'ألمانيا',
        'NL' => 'هولندا',
        'SE' => 'السويد',
        'JO' => 'الأردن',
        'LB' => 'لبنان',
        'EG' => 'مصر',
        'IQ' => 'العراق',
        'KW' => 'الكويت',
        'QA' => 'قطر',
        'BH' => 'البحرين',
        'OM' => 'عُمان',
        'FR' => 'فرنسا',
        'AT' => 'النمسا',
        'CA' => 'كندا',
        'AU' => 'أستراليا',
    ];

    /**
     * Strictly allowlisted zero-PII custom events matching `AnalyticsEventMap`
     * in `resources/js/Lib/analyticsConsent.ts`.
     *
     * @var array<string, string>
     */
    private const ALLOWED_EVENTS = [
        'share_image_action' => 'مشاركة وتنزيل البطاقات',
        'global_search_select' => 'البحث العام',
        'appearance_change' => 'تخصيص السمة والخط',
        'poll_vote_submit' => 'التصويت في الاستطلاعات',
        'compass_quiz_milestone' => 'اختبار بوصلة سوريا',
        'fakenews_run_milestone' => 'اختبار الأخبار الكاذبة',
        'aman_activity_milestone' => 'تفاعلات أمان الرقمي',
        'phonebook_contact_action' => 'استخدام دليل الهاتف',
        'abroad_resource_click' => 'موارد السوريين في الخارج',
        'directory_suggestion_submit' => 'اقتراحات الأدلة',
    ];

    /**
     * Friendly Arabic names for top-level public route prefixes.
     *
     * @var array<string, string>
     */
    private const MODULE_LABELS = [
        '/' => 'الصفحة الرئيسية',
        '/promises' => 'عداد الوعود',
        '/tierlist' => 'تير ليست الحكومة',
        '/polls' => 'الاستطلاعات',
        '/compass' => 'بوصلة سوريا',
        '/transit' => 'خريطة المواصلات',
        '/mishwar' => 'مشوار',
        '/aman' => 'أمان الرقمي',
        '/games' => 'الألعاب',
        '/muslim' => 'الركن الإسلامي',
        '/syofficial' => 'الجهات الرسمية',
        '/phonebook' => 'دليل الهاتف',
        '/govapps' => 'التطبيقات الحكومية',
        '/gov-web' => 'مرصد المواقع الحكومية',
        '/govtcvs' => 'السير الذاتية للمسؤولين',
        '/house' => 'مجلس الشعب 2026',
        '/atlas' => 'أطلس سوريا',
        '/governorates' => 'محافظات سوريا',
        '/ministries' => 'وزارات سوريا',
        '/crossings' => 'المعابر الحدودية',
        '/abroad' => 'السوريون في الخارج',
        '/jobs' => 'فرص العمل',
        '/martyrs' => 'شهداء الثورة',
        '/on-this-day' => 'في مثل هذا اليوم',
        '/liberation' => 'هكذا تحررت',
        '/recipes' => 'وصفاتنا',
        '/sites' => 'دليل المواقع السورية',
        '/wild' => 'الحياة البرية',
        '/ghars' => 'غرس للنباتات',
        '/syid' => 'الهوية البصرية',
        '/museum' => 'كنوز سوريا',
        '/currency' => 'محوّل الليرة',
        '/roznama' => 'الروزنامة',
        '/stats' => 'الإحصائيات',
    ];

    /** @var list<string> */
    private const EXCLUDED_PREFIXES = ['/admin', '/dashboard', '/api', '/login', '/register', '/auth'];

    public function isConfigured(): bool
    {
        return $this->propertyId() !== null && $this->loadCredentials() !== null;
    }

    /**
     * Returns the cached 30-day GA4 public summary, or null when unconfigured
     * or temporarily unreachable.
     *
     * @return array<string, mixed>|null
     */
    public function snapshot(): ?array
    {
        if (! $this->isConfigured()) {
            return null;
        }

        $cached = Cache::get(self::CACHE_KEY);
        if (is_array($cached)) {
            return $cached;
        }

        // Avoid blocking consecutive public requests during a GA4 outage.
        if (Cache::has(self::FAILURE_COOLDOWN_KEY)) {
            return null;
        }

        return $this->refresh();
    }

    /**
     * Fetches a fresh 30-day snapshot from GA4 and caches it.
     *
     * @return array<string, mixed>|null
     */
    public function refresh(): ?array
    {
        $propertyId = $this->propertyId();
        $credentials = $this->loadCredentials();
        if ($propertyId === null || $credentials === null) {
            return null;
        }

        try {
            $token = $this->mintAccessToken($credentials);
            if ($token === null) {
                Cache::put(self::FAILURE_COOLDOWN_KEY, true, self::FAILURE_COOLDOWN_SECONDS);

                return null;
            }

            $response = Http::withToken($token)
                ->connectTimeout(3)
                ->timeout(6)
                ->post(self::DATA_API_BASE."/properties/{$propertyId}:batchRunReports", [
                    'requests' => [
                        // 0: 30-day totals
                        [
                            'dateRanges' => [['startDate' => '30daysAgo', 'endDate' => 'yesterday']],
                            'metrics' => [
                                ['name' => 'screenPageViews'],
                                ['name' => 'sessions'],
                                ['name' => 'activeUsers'],
                                ['name' => 'engagementRate'],
                            ],
                        ],
                        // 1: 30-day daily trend
                        [
                            'dateRanges' => [['startDate' => '30daysAgo', 'endDate' => 'yesterday']],
                            'dimensions' => [['name' => 'date']],
                            'metrics' => [
                                ['name' => 'screenPageViews'],
                                ['name' => 'activeUsers'],
                            ],
                            'orderBys' => [['dimension' => ['dimensionName' => 'date']]],
                        ],
                        // 2: Top pages (high limit so multi-detail modules aggregate accurately)
                        [
                            'dateRanges' => [['startDate' => '30daysAgo', 'endDate' => 'yesterday']],
                            'dimensions' => [['name' => 'pagePath']],
                            'metrics' => [['name' => 'screenPageViews']],
                            'orderBys' => [['metric' => ['metricName' => 'screenPageViews'], 'desc' => true]],
                            'limit' => 1000,
                        ],
                        // 3: Device categories
                        [
                            'dateRanges' => [['startDate' => '30daysAgo', 'endDate' => 'yesterday']],
                            'dimensions' => [['name' => 'deviceCategory']],
                            'metrics' => [['name' => 'activeUsers']],
                        ],
                        // 4: Safe custom events
                        [
                            'dateRanges' => [['startDate' => '30daysAgo', 'endDate' => 'yesterday']],
                            'dimensions' => [['name' => 'eventName']],
                            'metrics' => [['name' => 'eventCount']],
                            'dimensionFilter' => [
                                'filter' => [
                                    'fieldName' => 'eventName',
                                    'inListFilter' => [
                                        'values' => array_keys(self::ALLOWED_EVENTS),
                                    ],
                                ],
                            ],
                            'orderBys' => [['metric' => ['metricName' => 'eventCount'], 'desc' => true]],
                            'limit' => 12,
                        ],
                    ],
                ]);

            if (! $response->ok()) {
                Log::warning('GA4 batchRunReports failed', [
                    'status' => $response->status(),
                    'body' => mb_substr($response->body(), 0, 500),
                ]);
                Cache::put(self::FAILURE_COOLDOWN_KEY, true, self::FAILURE_COOLDOWN_SECONDS);

                return null;
            }

            $reports = $response->json('reports');
            if (! is_array($reports) || count($reports) < 5) {
                Cache::put(self::FAILURE_COOLDOWN_KEY, true, self::FAILURE_COOLDOWN_SECONDS);

                return null;
            }

            // GA4 batchRunReports caps at 5 requests per batch, so fetch countries
            // in a second isolated call reusing the same OAuth token. A failure here
            // degrades gracefully to `countries: null` without discarding the main reports.
            $countriesRows = null;
            try {
                $countriesResponse = Http::withToken($token)
                    ->connectTimeout(3)
                    ->timeout(5)
                    ->post(self::DATA_API_BASE."/properties/{$propertyId}:runReport", [
                        'dateRanges' => [['startDate' => '30daysAgo', 'endDate' => 'yesterday']],
                        'dimensions' => [['name' => 'countryId']],
                        'metrics' => [['name' => 'activeUsers']],
                        'orderBys' => [['metric' => ['metricName' => 'activeUsers'], 'desc' => true]],
                        'limit' => 250,
                    ]);
                if ($countriesResponse->ok() && is_array($countriesResponse->json('rows'))) {
                    $countriesRows = $countriesResponse->json('rows');
                }
            } catch (\Throwable $e) {
                Log::warning('GA4 countries runReport failed', ['error' => $e->getMessage()]);
            }

            $payload = $this->parseReports($reports, $countriesRows);
            Cache::forget(self::FAILURE_COOLDOWN_KEY);
            Cache::put(self::CACHE_KEY, $payload, self::CACHE_TTL_SECONDS);

            return $payload;
        } catch (\Throwable $e) {
            Log::warning('GA4 analytics fetch exception', ['error' => $e->getMessage()]);
            Cache::put(self::FAILURE_COOLDOWN_KEY, true, self::FAILURE_COOLDOWN_SECONDS);

            return null;
        }
    }

    public function forgetCache(): void
    {
        Cache::forget(self::CACHE_KEY);
        Cache::forget(self::FAILURE_COOLDOWN_KEY);
    }

    /**
     * @param  array<int, array<string, mixed>>  $reports
     * @param  array<int, array<string, mixed>>|null  $countryRows
     * @return array<string, mixed>
     */
    private function parseReports(array $reports, ?array $countryRows = null): array
    {
        // 0: Summary
        $summaryRow = $reports[0]['rows'][0]['metricValues'] ?? [];
        $pageviews = (int) ($summaryRow[0]['value'] ?? 0);
        $sessions = (int) ($summaryRow[1]['value'] ?? 0);
        $users = (int) ($summaryRow[2]['value'] ?? 0);
        $engagementRate = isset($summaryRow[3]['value'])
            ? round(((float) $summaryRow[3]['value']) * 100, 1)
            : null;

        // 1: Daily trend
        $dailyTrend = [];
        foreach (($reports[1]['rows'] ?? []) as $row) {
            $rawDate = (string) ($row['dimensionValues'][0]['value'] ?? '');
            if (strlen($rawDate) !== 8) {
                continue;
            }
            $day = substr($rawDate, 0, 4).'-'.substr($rawDate, 4, 2).'-'.substr($rawDate, 6, 2);
            $dailyTrend[] = [
                'day' => $day,
                'pageviews' => (int) ($row['metricValues'][0]['value'] ?? 0),
                'users' => (int) ($row['metricValues'][1]['value'] ?? 0),
            ];
        }

        // 2: Top modules (sanitize query strings & private paths, roll up by prefix)
        $moduleViews = [];
        foreach (($reports[2]['rows'] ?? []) as $row) {
            $rawPath = (string) ($row['dimensionValues'][0]['value'] ?? '/');
            $views = (int) ($row['metricValues'][0]['value'] ?? 0);
            if ($views <= 0) {
                continue;
            }

            $path = explode('?', $rawPath, 2)[0];
            $path = '/'.ltrim(strtolower(trim($path)), '/');

            $excluded = false;
            foreach (self::EXCLUDED_PREFIXES as $prefix) {
                if ($path === $prefix || str_starts_with($path, $prefix.'/')) {
                    $excluded = true;
                    break;
                }
            }
            if ($excluded) {
                continue;
            }

            $segments = array_values(array_filter(explode('/', $path)));
            $moduleKey = $segments === [] ? '/' : '/'.$segments[0];
            $moduleViews[$moduleKey] = ($moduleViews[$moduleKey] ?? 0) + $views;
        }
        arsort($moduleViews);

        $topModules = [];
        foreach (array_slice($moduleViews, 0, 8, true) as $path => $views) {
            $topModules[] = [
                'path' => $path,
                'label' => self::MODULE_LABELS[$path] ?? $path,
                'views' => $views,
            ];
        }

        // 3: Devices
        $deviceLabels = [
            'mobile' => 'الهاتف المحمول',
            'desktop' => 'الحاسوب',
            'tablet' => 'الجهاز اللوحي',
        ];
        $devices = [];
        foreach (($reports[3]['rows'] ?? []) as $row) {
            $cat = strtolower((string) ($row['dimensionValues'][0]['value'] ?? ''));
            $count = (int) ($row['metricValues'][0]['value'] ?? 0);
            if ($count <= 0 || ! isset($deviceLabels[$cat])) {
                continue;
            }
            $devices[] = [
                'key' => $cat,
                'label' => $deviceLabels[$cat],
                'users' => $count,
            ];
        }

        // 4: Safe custom events
        $events = [];
        foreach (($reports[4]['rows'] ?? []) as $row) {
            $name = (string) ($row['dimensionValues'][0]['value'] ?? '');
            $count = (int) ($row['metricValues'][0]['value'] ?? 0);
            if ($count <= 0 || ! isset(self::ALLOWED_EVENTS[$name])) {
                continue;
            }
            $events[] = [
                'key' => $name,
                'label' => self::ALLOWED_EVENTS[$name],
                'count' => $count,
            ];
        }

        $countriesPayload = $countryRows !== null ? $this->parseCountries($countryRows) : null;

        return [
            'synced_at' => now()->toIso8601String(),
            'window_days' => 30,
            'summary' => [
                'pageviews' => $pageviews,
                'sessions' => $sessions,
                'users' => $users,
                'engagement_rate' => $engagementRate,
            ],
            'daily_trend' => $dailyTrend,
            'top_modules' => $topModules,
            'devices' => $devices,
            'events' => $events,
            'countries' => $countriesPayload,
        ];
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     * @return array{
     *     items: list<array{id: string, name: string, users: int, share: float}>,
     *     breaks: list<int>,
     *     total_countries: int,
     *     other_countries_count: int,
     *     domestic_share: float|null,
     *     diaspora_share: float|null
     * }
     */
    private function parseCountries(array $rows): array
    {
        $valid = [];
        $otherCount = 0;
        $knownTotal = 0;
        $syriaSuppressed = false;

        foreach ($rows as $row) {
            $iso = strtoupper(trim((string) ($row['dimensionValues'][0]['value'] ?? '')));
            $count = (int) ($row['metricValues'][0]['value'] ?? 0);
            if ($count <= 0 || ! preg_match('/^[A-Z]{2}$/', $iso) || $iso === 'ZZ') {
                continue;
            }

            $knownTotal += $count;

            if ($count < self::MIN_COUNTRY_USERS) {
                $otherCount++;
                if ($iso === 'SY') {
                    $syriaSuppressed = true;
                }

                continue;
            }

            $valid[$iso] = ($valid[$iso] ?? 0) + $count;
        }

        arsort($valid);

        $items = [];
        $syriaUsers = $valid['SY'] ?? 0;

        foreach ($valid as $iso => $count) {
            $items[] = [
                'id' => $iso,
                'name' => $this->arabicCountryName($iso),
                'users' => $count,
                'share' => $knownTotal > 0 ? round(($count / $knownTotal) * 100, 1) : 0.0,
            ];
        }

        $breaks = $this->computeLogBreaks(array_values($valid));
        $domesticShare = ($knownTotal > 0 && ! $syriaSuppressed)
            ? round(($syriaUsers / $knownTotal) * 100, 1)
            : null;
        $diasporaShare = $domesticShare !== null ? round(max(0.0, 100.0 - $domesticShare), 1) : null;

        return [
            'items' => $items,
            'breaks' => $breaks,
            'total_countries' => count($items) + $otherCount,
            'other_countries_count' => $otherCount,
            'domestic_share' => $domesticShare,
            'diaspora_share' => $diasporaShare,
        ];
    }

    /**
     * Computes 4 human-rounded logarithmic thresholds splitting qualifying
     * country user counts into 5 visual classes (seq-1..seq-5).
     *
     * @param  list<int>  $counts
     * @return list<int>
     */
    private function computeLogBreaks(array $counts): array
    {
        if (count($counts) < 2) {
            return [25, 100, 500, 2500];
        }

        $min = max(self::MIN_COUNTRY_USERS, min($counts));
        $max = max($counts);
        if ($max <= $min) {
            return [$min, $min * 2, $min * 4, $min * 8];
        }

        $logMin = log10($min);
        $logMax = log10($max);
        $breaks = [];
        $prev = $min;

        for ($i = 1; $i <= 4; $i++) {
            $raw = 10 ** ($logMin + (($logMax - $logMin) * $i) / 5);
            $rounded = $this->niceRound($raw);
            if ($rounded <= $prev) {
                $rounded = $prev + 1;
            }
            $breaks[] = $rounded;
            $prev = $rounded;
        }

        return $breaks;
    }

    private function niceRound(float $value): int
    {
        if ($value < 50) {
            return (int) (round($value / 5) * 5);
        }
        if ($value < 500) {
            return (int) (round($value / 25) * 25);
        }
        if ($value < 5000) {
            return (int) (round($value / 100) * 100);
        }

        return (int) (round($value / 500) * 500);
    }

    private function arabicCountryName(string $iso): string
    {
        if (isset(self::COUNTRY_NAME_OVERRIDES[$iso])) {
            return self::COUNTRY_NAME_OVERRIDES[$iso];
        }

        if (class_exists(\Locale::class)) {
            $name = \Locale::getDisplayRegion('-'.$iso, 'ar');
            if (is_string($name) && $name !== '' && $name !== $iso) {
                return $name;
            }
        }

        return $iso;
    }

    private function propertyId(): ?string
    {
        $id = config('services.google_analytics.property_id');
        if (! is_string($id) || trim($id) === '') {
            return null;
        }

        $clean = preg_replace('/^properties\//', '', trim($id));

        return $clean !== '' && ctype_digit($clean) ? $clean : null;
    }

    /**
     * @return array{client_email: string, private_key: string, token_uri: string}|null
     */
    private function loadCredentials(): ?array
    {
        $raw = config('services.google_analytics.credentials_json');
        if (is_string($raw) && trim($raw) !== '') {
            $decoded = json_decode($raw, true) ?? json_decode((string) base64_decode($raw, true), true);
            if (is_array($decoded) && isset($decoded['client_email'], $decoded['private_key'])) {
                return [
                    'client_email' => (string) $decoded['client_email'],
                    'private_key' => (string) $decoded['private_key'],
                    'token_uri' => (string) ($decoded['token_uri'] ?? 'https://oauth2.googleapis.com/token'),
                ];
            }
        }

        $path = config('services.google_analytics.credentials_path');
        if (! is_string($path) || trim($path) === '') {
            $defaultPath = storage_path('app/private/ga4-service-account.json');
            $path = is_file($defaultPath) ? $defaultPath : '';
        }

        if ($path === '') {
            return null;
        }

        $resolved = str_starts_with($path, '/') ? $path : base_path($path);
        if (! is_file($resolved) || ! is_readable($resolved)) {
            return null;
        }

        $decoded = json_decode((string) file_get_contents($resolved), true);
        if (! is_array($decoded) || ! isset($decoded['client_email'], $decoded['private_key'])) {
            return null;
        }

        return [
            'client_email' => (string) $decoded['client_email'],
            'private_key' => (string) $decoded['private_key'],
            'token_uri' => (string) ($decoded['token_uri'] ?? 'https://oauth2.googleapis.com/token'),
        ];
    }

    /**
     * @param  array{client_email: string, private_key: string, token_uri: string}  $credentials
     */
    private function mintAccessToken(array $credentials): ?string
    {
        $b64 = static fn (string $data): string => rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
        $now = time();

        $header = $b64((string) json_encode(['alg' => 'RS256', 'typ' => 'JWT']));
        $claims = $b64((string) json_encode([
            'iss' => $credentials['client_email'],
            'scope' => 'https://www.googleapis.com/auth/analytics.readonly',
            'aud' => $credentials['token_uri'],
            'iat' => $now,
            'exp' => $now + 3600,
        ]));

        $signature = '';
        $signed = openssl_sign("{$header}.{$claims}", $signature, $credentials['private_key'], OPENSSL_ALGO_SHA256);
        if (! $signed) {
            return null;
        }

        $jwt = "{$header}.{$claims}.".$b64($signature);

        $response = Http::asForm()
            ->connectTimeout(3)
            ->timeout(4)
            ->post($credentials['token_uri'], [
                'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                'assertion' => $jwt,
            ]);

        if (! $response->ok()) {
            Log::warning('GA4 OAuth2 token exchange failed', ['status' => $response->status()]);

            return null;
        }

        $token = $response->json('access_token');

        return is_string($token) && $token !== '' ? $token : null;
    }
}
