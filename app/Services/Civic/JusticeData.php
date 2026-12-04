<?php

namespace App\Services\Civic;

use App\Support\Facts;

/**
 * Transitional justice (/justice): the former regime's people the Ministry of
 * Interior announced as detained, counted by rank, with the named individuals
 * and the regime's chain of command marked against that list.
 *
 * The content is `resources/data/justice.json`, which the web page imports
 * too. Photos are site paths in the file and absolute URLs here.
 */
final class JusticeData
{
    /** @param array<string, mixed>|null $facts */
    public function __construct(private readonly ?array $facts = null) {}

    /**
     * @return array{
     *     meta: array{source: string, source_handle: string, source_url: string, as_of: string, total_detainees: int, ranked_total: int},
     *     ranks: list<array{name_ar: string, count: int}>,
     *     individuals: list<array{name: string, role: string, sect: string|null, photo_url: string|null}>,
     *     hierarchy: array{
     *         source: string,
     *         source_url: string,
     *         root: array{name: string, role: string|null, sect: string|null, photo_url: string|null, detained: bool},
     *         groups: list<array{title: string, members: list<array{name: string, role: string|null, sect: string|null, photo_url: string|null, detained: bool}>}>
     *     }
     * }
     */
    public function all(): array
    {
        /** @var array{meta: array<string, mixed>, ranks: list<array{ar: string, count: int}>, individuals: list<array{name: string, role: string, sect?: string|null, photo: string|null}>, hierarchy: array{source: string, sourceUrl: string, root: array{name: string, role?: string, sect?: string|null, photo?: string}, groups: list<array{title: string, members: list<array{name: string, role?: string, sect?: string|null, photo?: string}>}>}} $facts */
        $facts = $this->facts ?? Facts::json('justice');
        $detained = array_flip(array_column($facts['individuals'], 'name'));

        $member = fn (array $m): array => [
            'name' => (string) $m['name'],
            'role' => isset($m['role']) ? (string) $m['role'] : null,
            'sect' => $this->sect($m['sect'] ?? null),
            'photo_url' => $this->photoUrl($m['photo'] ?? null),
            'detained' => isset($detained[$m['name']]),
        ];

        return [
            'meta' => [
                'source' => (string) $facts['meta']['source'],
                'source_handle' => (string) $facts['meta']['sourceHandle'],
                'source_url' => (string) $facts['meta']['sourceUrl'],
                'as_of' => (string) $facts['meta']['asOf'],
                'total_detainees' => (int) $facts['meta']['totalDetainees'],
                'ranked_total' => (int) $facts['meta']['rankedTotal'],
            ],
            'ranks' => array_map(fn (array $r): array => ['name_ar' => (string) $r['ar'], 'count' => (int) $r['count']], $facts['ranks']),
            'individuals' => array_map(fn (array $p): array => [
                'name' => (string) $p['name'],
                'role' => (string) $p['role'],
                'sect' => $this->sect($p['sect'] ?? null),
                'photo_url' => $this->photoUrl($p['photo'] ?? null),
            ], $facts['individuals']),
            'hierarchy' => [
                'source' => (string) $facts['hierarchy']['source'],
                'source_url' => (string) $facts['hierarchy']['sourceUrl'],
                'root' => $member($facts['hierarchy']['root']),
                'groups' => array_map(fn (array $g): array => [
                    'title' => (string) $g['title'],
                    'members' => array_map($member, $g['members']),
                ], $facts['hierarchy']['groups']),
            ],
        ];
    }

    private function sect(?string $value): ?string
    {
        $value = trim($value ?? '');

        return $value === '' ? null : $value;
    }

    private function photoUrl(?string $path): ?string
    {
        return $path === null || $path === '' ? null : url($path);
    }
}
