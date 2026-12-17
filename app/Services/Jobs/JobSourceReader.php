<?php

namespace App\Services\Jobs;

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
 * without its marker, a job without a title, or fewer jobs than the page
 * itself announces.
 *
 * @phpstan-import-type Source from JobSources
 *
 * @phpstan-type FoundJob array{external_id: string, title: string, organization: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, posted_at: string|null, deadline: string|null}
 */
final class JobSourceReader
{
    private const MAX_PAGES = 20;

    private const MONTHS = [
        'كانون الثاني' => 1, 'شباط' => 2, 'آذار' => 3, 'نيسان' => 4, 'أيار' => 5, 'حزيران' => 6,
        'تموز' => 7, 'آب' => 8, 'أيلول' => 9, 'تشرين الأول' => 10, 'تشرين الثاني' => 11, 'كانون الأول' => 12,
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
     * @param  Source  $source
     * @return list<array<string, string|null>>
     */
    private function jsonRows(array $source): array
    {
        $items = json_decode($this->fetcher->body($source['fetch_url'] ?? $source['page_url']), true);
        if (! is_array($items) || ! array_is_list($items)) {
            throw new JobSourceException('the answer is not a JSON list');
        }

        return array_map(fn (mixed $item): array => self::jsonRow($source, $item), $items);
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
        $size = $source['pages']['size'] ?? PHP_INT_MAX;
        $rows = [];
        for ($page = 0; $page < self::MAX_PAGES; $page++) {
            $url = $page === 0 ? $source['fetch_url'] ?? $source['page_url'] : self::pageUrl($source, $page);
            $list = NextPageData::list($this->fetcher->body($url), $source['item'] ?? '');
            $items = $list['data'] ?? null;
            $total = $list['meta']['total'] ?? null;
            if (! is_array($items) || ! is_int($total)) {
                throw new JobSourceException('the page no longer looks like a job list');
            }

            array_push($rows, ...array_map(fn (mixed $item): array => self::jsonRow($source, $item), array_values($items)));
            if (count($rows) >= $total || count($items) < $size) {
                break;
            }
        }

        if (count($rows) < $total) {
            throw new JobSourceException('read '.count($rows)." jobs, the page announces {$total}");
        }

        return $rows;
    }

    /**
     * A field of a JSON item is a key, a dotted path (`title.ar`), or a text
     * with keys in braces (`/jobs/{code}`).
     *
     * @param  Source  $source
     * @return array<string, string|null>
     */
    private static function jsonRow(array $source, mixed $item): array
    {
        $value = function (string $path) use ($item): ?string {
            $found = is_array($item) ? data_get($item, $path) : null;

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
        $first = $this->document($source['fetch_url'] ?? $source['page_url']);
        $this->assertMarker($source, $first);

        $rows = $this->rowsOf($source, $first);
        $seen = count($first->querySelectorAll($source['item']));

        if (isset($source['pages']) && $seen >= $source['pages']['size']) {
            for ($page = 1; $page < self::MAX_PAGES; $page++) {
                $next = $this->document(self::pageUrl($source, $page));
                $found = count($next->querySelectorAll($source['item']));
                array_push($rows, ...$this->rowsOf($source, $next));
                $seen += $found;
                if ($found < $source['pages']['size']) {
                    break;
                }
            }
        }

        if (isset($source['total'])) {
            $announced = (int) preg_replace('/\D/', '', (string) self::pick($first->documentElement, $source['total']));
            if (count($rows) < $announced) {
                throw new JobSourceException('read '.count($rows)." jobs, the page announces {$announced}");
            }
        }

        return $rows;
    }

    private function document(string $url): HTMLDocument
    {
        $body = trim($this->fetcher->body($url));

        return HTMLDocument::createFromString($body, LIBXML_NOERROR, 'UTF-8');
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

        return [
            'external_id' => mb_substr($id, 0, 128),
            'title' => mb_substr((string) preg_replace(['/\(\s+/u', '/\s+\)/u'], ['(', ')'], $title), 0, 250),
            'organization' => mb_substr($row['organization'] ?? $source['organization'], 0, 250),
            'unit' => isset($row['unit']) ? mb_substr($row['unit'], 0, 250) : null,
            'field' => JobClassifier::field($title, $row['unit'] ?? null),
            'employment_type' => JobClassifier::employmentType($row['type'] ?? null) ?? $defaults['employment_type'] ?? null,
            ...JobClassifier::place($place),
            'url' => self::absoluteUrl($source['page_url'], $link),
            'posted_at' => self::date($row['posted'] ?? null),
            'deadline' => self::date($row['deadline'] ?? null),
        ];
    }

    /** The job's own page when it is on the source's site, else the list. */
    private static function absoluteUrl(string $base, ?string $link): string
    {
        if ($link === null) {
            return $base;
        }

        $resolved = UriResolver::resolve(new Uri($base), new Uri($link));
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
