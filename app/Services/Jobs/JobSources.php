<?php

namespace App\Services\Jobs;

use App\Support\Facts;

/**
 * The job sources and the link-only portals of resources/data/job-sources.json.
 *
 * @phpstan-type Source array{key: string, organization: string, label?: string, attribution?: string, org_type: string, page_url: string, fetch_url?: string, token?: string, format: 'html'|'json'|'next'|'jard', marker?: string, marker_text?: string, item?: string, total?: string, pages?: array{url: string, size: int, first?: int}, skip_portal_sources?: list<string>, defaults?: array<string, string>, fields: array<string, string|array{label: string}>, closed_text?: string}
 */
final class JobSources
{
    /** @return list<Source> */
    public static function all(): array
    {
        return array_values(Facts::json('job-sources')['sources'] ?? []);
    }

    /** @return Source|null */
    public static function find(string $key): ?array
    {
        foreach (self::all() as $source) {
            if ($source['key'] === $key) {
                return $source;
            }
        }

        return null;
    }

    /**
     * Official job pages the sync cannot read, shown on /jobs as links.
     *
     * @return list<array{name: string, org_type: string, url: string}>
     */
    public static function portals(): array
    {
        return array_values(array_map(fn (array $p): array => [
            'name' => (string) $p['name'],
            'org_type' => (string) $p['org_type'],
            'url' => (string) $p['url'],
        ], Facts::json('job-sources')['portals'] ?? []));
    }
}
