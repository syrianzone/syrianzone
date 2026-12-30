<?php

namespace App\Services\Jobs;

use App\Support\Facts;
use Dom\Element;
use Dom\HTMLDocument;
use GuzzleHttp\Psr7\Uri;
use GuzzleHttp\Psr7\UriResolver;

/**
 * Reads the open jobs of one source, as its entry in
 * resources/data/job-sources.json describes the page.
 *
 * A wrong "nothing here" would close every job of an organisation, so the
 * reader throws whenever it cannot be sure it saw the whole list: a page
 * without its marker, a job without a title, a part of the list sent twice,
 * more parts than it reads, or fewer jobs than the page itself announces.
 *
 * @phpstan-import-type Source from JobSources
 *
 * @phpstan-type FoundJob array{external_id: string, title: string, organization: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, posted_at: string|null, deadline: string|null, explicit_location?: bool}
 */
final class JobSourceReader
{
    private const MAX_PAGES = 100;

    private const MONTHS = [
        'كانون الثاني' => 1, 'شباط' => 2, 'آذار' => 3, 'نيسان' => 4, 'أيار' => 5, 'حزيران' => 6,
        'تموز' => 7, 'آب' => 8, 'أيلول' => 9, 'تشرين الأول' => 10, 'تشرين الثاني' => 11, 'كانون الأول' => 12,
    ];

    private const JARD_GOVERNORATES = [
        'rif_damascus' => 'rural-damascus',
        'suwayda' => 'sweida',
        'deir_ez_zor' => 'deir-ez-zor',
    ];

    private const JARD_ROLES = [
        'finance_audit' => 'finance',
        'it_tech' => 'it',
        'medical_health' => 'health',
        'education' => 'research',
        'engineering' => 'engineering',
        'technical_trades' => 'engineering',
        'media_comms' => 'design',
        'legal_oversight' => 'legal',
        'admin_hr' => 'hr',
        'middle_management' => 'admin',
        'support_services' => 'supply',
    ];

    public function __construct(
        private readonly JobPageFetcher $fetcher,
    ) {}

    /**
     * @param  Source  $source
     * @return list<FoundJob>
     *
     * @throws JobSourceException
     */
    public function read(array $source): array
    {
        $rows = match ($source['format']) {
            'json' => $this->jsonRows($source),
            'next' => $this->nextRows($source),
            'jard' => $this->jardRows($source),
            default => $this->htmlRows($source),
        };

        $jobs = [];
        foreach ($rows as $row) {
            $job = $this->job($source, $row);
            // Two openings with the same name and no id of their own are one row.
            $jobs[$job['external_id']] = $job;
        }

        $today = JobClock::today();

        return array_values(array_filter($jobs, fn (array $j): bool => $j['deadline'] === null || $j['deadline'] >= $today));
    }

    /**
     * A JSON answer: the whole list as an array, or, when `item` names the key
     * that holds it, a list sent in parts that states its `total`, such as
     * `{"data": [...], "meta": {"total": …}}`.
     *
     * @param  Source  $source
     * @return list<array<string, string|null>>
     */
    private function jsonRows(array $source): array
    {
        if (isset($source['item'])) {
            return $this->pagedRows($source, function (string $body) use ($source): array {
                // Decoded as objects first: as arrays, `{}` would pass for an empty list.
                $isList = is_array(data_get(json_decode($body), $source['item']));
                $answer = json_decode($body, true);

                return [
                    'data' => $isList ? data_get($answer, $source['item']) : null,
                    'total' => isset($source['total']) ? data_get($answer, $source['total']) : null,
                ];
            });
        }

        $body = $this->page($source, $source['fetch_url'] ?? $source['page_url']);
        // Decoded as objects first: as arrays, `{}` would pass for an empty list.
        if (! is_array(json_decode($body))) {
            throw new JobSourceException('the answer is not a JSON list');
        }

        return array_map(fn (mixed $item): array => self::jsonRow($source, $item), json_decode($body, true));
    }

    /**
     * The list a Next.js page carries in its own HTML: `item` names the object
     * that holds it, as `{"data": [...], "meta": {"total": …}}`.
     *
     * @param  Source  $source
     * @return list<array<string, string|null>>
     */
    private function nextRows(array $source): array
    {
        return $this->pagedRows($source, function (string $body) use ($source): array {
            $list = NextPageData::list($body, $source['item'] ?? '');

            return ['data' => $list['data'] ?? null, 'total' => $list['meta']['total'] ?? null];
        });
    }

    /**
     * Reads a list sent in parts, each stating the total of the whole list.
     * `$part` turns the body of one part into its items and that total.
     *
     * @param  Source  $source
     * @param  \Closure(string): array{data: mixed, total: mixed}  $part
     * @return list<array<string, string|null>>
     */
    private function pagedRows(array $source, \Closure $part): array
    {
        $size = $source['pages']['size'] ?? PHP_INT_MAX;
        $rows = [];
        $total = null;
        for ($page = 0; $page < self::MAX_PAGES; $page++) {
            $url = $page === 0 ? $source['fetch_url'] ?? $source['page_url'] : self::pageUrl($source, $page);
            ['data' => $items, 'total' => $announced] = $part($this->page($source, $url));
            if (! is_array($items) || ! is_int($announced) || $announced < 0) {
                throw new JobSourceException('the page no longer looks like a job list');
            }
            $total ??= $announced;
            if ($announced !== $total) {
                throw new JobSourceException('the list changed while it was read');
            }

            $rows = self::withPage($rows, array_map(fn (mixed $item): array => self::jsonRow($source, $item), array_values($items)));
            if (self::distinct($rows) >= $total || count($items) < $size) {
                break;
            }
        }
        self::assertComplete($rows, (int) $total);

        return $rows;
    }

    /**
     * Jard's public deduplicated jobs feed (`GET /api/v1/jobs?status=open&dedup=1`):
     * `{data: [...], meta: {pagination: {current_page, last_page, per_page, total}}}`.
     * Completeness is verified against that total before skipping items
     * that mirror portals we already scrape role-by-role (e.g. MOAD).
     *
     * @param  Source  $source
     * @return list<array<string, string|null>>
     */
    private function jardRows(array $source): array
    {
        $size = $source['pages']['size'] ?? 100;
        $skipPortals = $source['skip_portal_sources'] ?? [];
        $all = [];
        $kept = [];
        $total = null;

        for ($page = 0; $page < self::MAX_PAGES; $page++) {
            $url = $page === 0 ? ($source['fetch_url'] ?? $source['page_url']) : self::pageUrl($source, $page);
            $body = $this->page($source, $url);
            // Decoded as objects first: as arrays, `{"data":{}}` would pass for an empty list.
            $raw = json_decode($body);
            if (! is_object($raw) || ! is_array($raw->data ?? null)) {
                throw new JobSourceException('the page no longer looks like a job list');
            }
            $decoded = json_decode($body, true);
            $items = is_array($decoded) ? ($decoded['data'] ?? null) : null;
            $announced = is_array($decoded) ? ($decoded['meta']['pagination']['total'] ?? null) : null;
            if (! is_array($items) || ! is_int($announced) || $announced < 0) {
                throw new JobSourceException('the page no longer looks like a job list');
            }
            $total ??= $announced;
            if ($announced !== $total) {
                throw new JobSourceException('the list changed while it was read');
            }

            $pageRows = [];
            $pageKept = [];
            foreach ($items as $item) {
                if (! is_array($item)) {
                    throw new JobSourceException('the page no longer looks like a job list');
                }
                $row = self::jardRow($source, $item);
                $pageRows[] = $row;

                $mentionsMoad = (bool) ($item['mentions_moad'] ?? false);
                $portals = is_array($item['portal_sources'] ?? null) ? $item['portal_sources'] : [];
                $mirrorsSkippedPortal = $mentionsMoad || array_intersect($portals, $skipPortals) !== [];
                if (! $mirrorsSkippedPortal && ($item['is_primary'] ?? true) !== false) {
                    $pageKept[] = $row;
                }
            }

            $all = self::withPage($all, $pageRows);
            $kept = [...$kept, ...$pageKept];
            if (self::distinct($all) >= $total || count($items) < $size) {
                break;
            }
        }
        self::assertComplete($all, (int) $total);

        return $kept;
    }

    /**
     * Maps one Jard API notice into a normalized reader row, converting Jard's
     * canonical governorates and job_roles into Syrian Zone's vocabulary.
     *
     * @param  Source  $source
     * @param  array<string, mixed>  $item
     * @return array<string, string|null>
     */
    private static function jardRow(array $source, array $item): array
    {
        $row = self::jsonRow($source, $item);

        // Preserve official Telegram channel post URL alongside Jard's archive URL.
        $official = is_string($item['source_url'] ?? null) ? self::clean($item['source_url']) : null;
        $row['official_url'] = self::telegramUrl($official);

        // Map Jard canonical job_roles[0] as a field hint when title is generic.
        $roles = is_array($item['job_roles'] ?? null) ? $item['job_roles'] : [];
        foreach ($roles as $role) {
            if (is_string($role) && isset(self::JARD_ROLES[$role])) {
                $row['field_hint'] = self::JARD_ROLES[$role];
                break;
            }
        }

        // Map Jard governorates[]: 1 governorate -> governorate id, multiple -> Arabic list in `place`, national -> "جميع المحافظات".
        $rawGovs = is_array($item['governorates'] ?? null) ? $item['governorates'] : [];
        $govs = [];
        $isNational = false;
        foreach ($rawGovs as $slug) {
            if (! is_string($slug) || $slug === '') {
                continue;
            }
            if ($slug === 'national') {
                $isNational = true;

                continue;
            }
            $mapped = self::JARD_GOVERNORATES[$slug] ?? str_replace('_', '-', $slug);
            if (Facts::governorate($mapped) !== null) {
                $govs[] = $mapped;
            }
        }
        $govs = array_values(array_unique($govs));

        if (count($govs) === 1) {
            $row['governorate_exact'] = $govs[0];
        } elseif (count($govs) > 1) {
            $names = array_values(array_filter(array_map(fn (string $id): ?string => Facts::governorate($id)['name_ar'] ?? null, $govs)));
            $row['place_exact'] = $names !== [] ? implode('، ', $names) : null;
            $row['explicit_location'] = '1';
        } elseif ($isNational) {
            $row['place_exact'] = 'جميع المحافظات';
            $row['explicit_location'] = '1';
        }

        return $row;
    }

    /**
     * A field of a JSON item is a key, a dotted path (`title.ar`), or a text
     * with keys in braces (`/jobs/{code}`). A list of plain values, such as the
     * places of a job, reads as one text.
     *
     * @param  Source  $source
     * @return array<string, string|null>
     */
    private static function jsonRow(array $source, mixed $item): array
    {
        $value = function (string $path) use ($item): ?string {
            $found = is_array($item) ? data_get($item, $path) : null;
            if (is_array($found) && array_is_list($found) && array_filter($found, is_scalar(...)) === $found) {
                $found = implode('، ', $found);
            }

            return is_scalar($found) ? self::clean((string) $found) : null;
        };

        $row = [];
        foreach ($source['fields'] as $name => $spec) {
            if (! is_string($spec)) {
                continue;
            }
            $row[$name] = str_contains($spec, '{')
                ? preg_replace_callback('/\{([^}]+)\}/', fn (array $m): string => rawurlencode((string) $value($m[1])), $spec)
                : $value($spec);
        }

        $places = is_array($item) && is_string($source['fields']['place'] ?? null) ? data_get($item, $source['fields']['place']) : null;

        return is_array($places) && isset($row['place']) ? [...$row, ...self::severalPlaces($places)] : $row;
    }

    /**
     * A job listed with several places: in more than one governorate it belongs
     * to none of them alone, so its place names them all, as for Jard. Places
     * whose governorate is unknown stay as written; read as one text, the first
     * would pass for a country. Nothing to add when one governorate holds them.
     *
     * @param  array<mixed>  $places
     * @return array<string, string>
     */
    private static function severalPlaces(array $places): array
    {
        $names = [];
        $governorates = [];
        $countries = [];
        foreach ($places as $text) {
            $place = JobClassifier::place((string) $text);
            if ($place['is_remote']) {
                return [];
            }
            // Syria named alone has no name to show, yet it is not abroad.
            if (self::clean((string) $text) !== null) {
                $countries[] = $place['country'];
            }
            $governorate = $place['governorate'];
            $name = $governorate === null ? $place['place'] : (Facts::governorate($governorate)['name_ar'] ?? null);
            if ($name !== null) {
                $names[] = $name;
                $governorates[] = $governorate;
            }
        }
        $names = array_values(array_unique($names));
        $known = array_unique(array_filter($governorates));
        if (count($names) < 2 || count($known) === 1) {
            return [];
        }

        $row = ['place_exact' => implode('، ', $names)];
        if ($known !== []) {
            $row['explicit_location'] = '1';
        }
        // Cities of one country abroad keep it.
        if ($countries[0] !== null && count(array_unique($countries)) === 1) {
            $row['country_exact'] = $countries[0];
        }

        return $row;
    }

    /**
     * The address of a later part of the list; `$index` 1 is the second part.
     *
     * @param  Source  $source
     */
    private static function pageUrl(array $source, int $index): string
    {
        $pages = $source['pages'] ?? throw new JobSourceException('the list has more pages than its entry describes');

        return strtr($pages['url'], [
            '{page}' => (string) (($pages['first'] ?? 0) + $index),
            '{offset}' => (string) ($index * $pages['size']),
        ]);
    }

    /**
     * @param  Source  $source
     * @return list<array<string, string|null>>
     */
    private function htmlRows(array $source): array
    {
        $first = $this->document($source, $source['fetch_url'] ?? $source['page_url']);
        $this->assertMarker($source, $first);

        $rows = $this->rowsOf($source, $first);

        if (isset($source['pages']) && count($first->querySelectorAll($source['item'])) >= $source['pages']['size']) {
            $page = 1;
            do {
                if ($page === self::MAX_PAGES) {
                    throw new JobSourceException('the list goes on after '.self::MAX_PAGES.' pages');
                }
                $next = $this->document($source, self::pageUrl($source, $page++));
                // A later part may be a bare fragment; then the total vouches for it.
                if (! isset($source['total'])) {
                    $this->assertMarker($source, $next);
                }
                $rows = self::withPage($rows, $this->rowsOf($source, $next));
            } while (count($next->querySelectorAll($source['item'])) >= $source['pages']['size']);
        }

        if (isset($source['total'])) {
            $announced = (string) preg_replace('/\D/', '', (string) self::pick($first->documentElement, $source['total']));
            if ($announced === '') {
                throw new JobSourceException('the page no longer says how many jobs it lists');
            }
            self::assertComplete($rows, (int) $announced);
        }

        return $rows;
    }

    /**
     * The rows with the next part of the list added. A site or its cache can
     * answer with a part it already sent; the jobs of the real one are unread.
     *
     * @param  list<array<string, string|null>>  $rows
     * @param  list<array<string, string|null>>  $page
     * @return list<array<string, string|null>>
     */
    private static function withPage(array $rows, array $page): array
    {
        $all = [...$rows, ...$page];
        if ($page !== [] && self::distinct($all) === self::distinct($rows)) {
            throw new JobSourceException('a page of the list repeats jobs already read');
        }

        return $all;
    }

    /** @param  list<array<string, string|null>>  $rows */
    private static function assertComplete(array $rows, int $announced): void
    {
        $read = self::distinct($rows);
        if ($read < $announced) {
            throw new JobSourceException("read {$read} jobs, the page announces {$announced}");
        }
    }

    /**
     * How many different jobs the rows hold. Rows without an id or a link
     * cannot be told apart, so each one counts.
     *
     * @param  list<array<string, string|null>>  $rows
     */
    private static function distinct(array $rows): int
    {
        $ids = array_map(fn (array $row): ?string => $row['id'] ?? $row['link'] ?? null, $rows);
        $known = array_filter($ids, fn (?string $id): bool => $id !== null);

        return count(array_unique($known)) + count($ids) - count($known);
    }

    /** @param  Source  $source */
    private function document(array $source, string $url): HTMLDocument
    {
        $body = trim($this->page($source, $url));

        return HTMLDocument::createFromString($body, LIBXML_NOERROR, 'UTF-8');
    }

    /**
     * The body of one page of a source. A source that names a `token` is read
     * with the access token its site issued, kept in the environment
     * (`services.job_sources.tokens`), never in the entry.
     *
     * @param  Source  $source
     *
     * @throws JobSourceException
     */
    private function page(array $source, string $url): string
    {
        if (! isset($source['token'])) {
            return $this->fetcher->body($url);
        }

        $token = config('services.job_sources.tokens.'.$source['token']);
        if (! is_string($token) || $token === '') {
            throw new JobSourceException('its access token is not set');
        }
        $site = fn (string $address): string => strtolower(parse_url($address, PHP_URL_SCHEME).'://'.parse_url($address, PHP_URL_HOST));
        if ($site($url) !== $site($source['page_url'])) {
            throw new JobSourceException('its access token is only for its own site');
        }

        return $this->fetcher->body($url, $token);
    }

    /** @param  Source  $source */
    private function assertMarker(array $source, HTMLDocument $document): void
    {
        $found = isset($source['marker_text'])
            ? str_contains((string) $document->body?->textContent, $source['marker_text'])
            : $document->querySelector($source['marker'] ?? 'body') !== null;

        if (! $found) {
            throw new JobSourceException('the page no longer looks like a job list');
        }
    }

    /**
     * @param  Source  $source
     * @return list<array<string, string|null>>
     */
    private function rowsOf(array $source, HTMLDocument $document): array
    {
        $rows = [];
        foreach ($document->querySelectorAll($source['item']) as $item) {
            if (isset($source['closed_text']) && str_contains((string) $item->textContent, $source['closed_text'])) {
                continue;
            }
            $rows[] = array_map(fn (string|array $spec): ?string => self::pick($item, $spec), $source['fields']);
        }

        return $rows;
    }

    /**
     * One value of an item: `selector`, `selector@attribute`, `@attribute` of
     * the item itself, '' for the item's own text, or `{label}` for the text
     * that follows a visually hidden label.
     *
     * @param  string|array{label: string}  $spec
     */
    private static function pick(Element $item, string|array $spec): ?string
    {
        if (is_array($spec)) {
            foreach ($item->querySelectorAll('.sr-only') as $label) {
                if (self::clean($label->textContent) === $spec['label']) {
                    return self::clean(str_replace((string) $label->textContent, '', (string) $label->parentElement?->textContent));
                }
            }

            return null;
        }

        [$selector, $attribute] = preg_match('/^(.*)@([a-z-]+)$/', $spec, $m) === 1 ? [$m[1], $m[2]] : [$spec, null];
        $node = $selector === '' ? $item : $item->querySelector($selector);
        if ($node === null) {
            return null;
        }

        return self::clean((string) ($attribute === null ? $node->textContent : $node->getAttribute($attribute)));
    }

    /**
     * @param  Source  $source
     * @param  array<string, string|null>  $row
     * @return FoundJob
     */
    private function job(array $source, array $row): array
    {
        $title = $row['title'] ?? null;
        if ($title === null) {
            throw new JobSourceException('a job has no title');
        }

        $defaults = $source['defaults'] ?? [];
        $link = $row['link'] ?? null;
        $place = $row['place'] ?? $defaults['place'] ?? null;
        // Without an id or a link of its own, a job is its title and place.
        $id = $row['id'] ?? ($link === null ? null : basename((string) parse_url($link, PHP_URL_PATH)));
        $id = $id === null || $id === '' ? sha1($title.'|'.$place) : $id;

        $placeData = isset($row['governorate_exact'])
            ? ['place' => null, 'governorate' => $row['governorate_exact'], 'country' => null, 'is_remote' => false]
            : (isset($row['place_exact'])
                ? ['place' => $row['place_exact'], 'governorate' => null, 'country' => $row['country_exact'] ?? null, 'is_remote' => false]
                : JobClassifier::place($place));

        $field = JobClassifier::field($title, $row['unit'] ?? null);
        if ($field === 'other' && isset($row['field_hint'])) {
            $field = $row['field_hint'];
        }

        $result = [
            'external_id' => mb_substr($id, 0, 128),
            'title' => mb_substr((string) preg_replace(['/\(\s+/u', '/\s+\)/u'], ['(', ')'], $title), 0, 250),
            'organization' => mb_substr($row['organization'] ?? $source['organization'], 0, 250),
            'unit' => isset($row['unit']) ? mb_substr($row['unit'], 0, 250) : null,
            'field' => $field,
            'employment_type' => JobClassifier::employmentType($row['type'] ?? null) ?? $defaults['employment_type'] ?? null,
            ...$placeData,
            'vacancies' => self::vacancies($row['vacancies'] ?? null),
            'url' => self::absoluteUrl($source['page_url'], $link),
            'official_url' => $row['official_url'] ?? null,
            'posted_at' => self::date($row['posted'] ?? null),
            'deadline' => self::date($row['deadline'] ?? null),
        ];

        if (($row['explicit_location'] ?? null) === '1') {
            $result['explicit_location'] = true;
        }

        return $result;
    }

    /** The number of vacancies a job states; the ministry's portal sends 0 when an announcement gives none. */
    private static function vacancies(?string $text): ?int
    {
        return preg_match('/^[1-9]\d{0,5}$/', (string) $text) === 1 ? (int) $text : null;
    }

    /** Allows only HTTPS Telegram channel links for Jard's secondary Telegram destination. */
    private static function telegramUrl(?string $url): ?string
    {
        if ($url === null) {
            return null;
        }

        try {
            $uri = new Uri($url);
        } catch (\InvalidArgumentException) {
            return null;
        }

        $host = strtolower($uri->getHost());

        return $uri->getScheme() === 'https' && in_array($host, ['t.me', 'telegram.me'], true)
            ? mb_substr((string) $uri, 0, 2048)
            : null;
    }

    /** The job's own page when its link works and is on the source's site, else the list. */
    private static function absoluteUrl(string $base, ?string $link): string
    {
        if ($link === null) {
            return $base;
        }

        try {
            $resolved = UriResolver::resolve(new Uri($base), new Uri($link));
        } catch (\InvalidArgumentException) {
            return $base;
        }
        $sameSite = $resolved->getHost() === (new Uri($base))->getHost();

        return in_array($resolved->getScheme(), ['http', 'https'], true) && $sameSite ? (string) $resolved : $base;
    }

    /** `2026-12-31…`, or a Syrian date in words such as «نُشرت 16 كانون الأول 2026». */
    private static function date(?string $text): ?string
    {
        if ($text === null) {
            return null;
        }

        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $text, $m) === 1) {
            return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? "{$m[1]}-{$m[2]}-{$m[3]}" : null;
        }

        if (preg_match('/(\d{1,2})\s+('.implode('|', array_keys(self::MONTHS)).')\s+(\d{4})/u', $text, $m) === 1) {
            $month = self::MONTHS[$m[2]];

            return checkdate($month, (int) $m[1], (int) $m[3]) ? sprintf('%04d-%02d-%02d', $m[3], $month, $m[1]) : null;
        }

        return null;
    }

    private static function clean(?string $text): ?string
    {
        $text = trim((string) preg_replace('/[\s\x{00A0}\x{200E}\x{200F}]+/u', ' ', (string) $text));

        return $text === '' ? null : $text;
    }
}
