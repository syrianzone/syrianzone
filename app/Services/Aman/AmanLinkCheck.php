<?php

namespace App\Services\Aman;

use App\Models\AmanLinkCase;
use App\Support\CanonicalHost;

final class AmanLinkCheck
{
    public function __construct(private readonly AmanLinkDirectory $directory) {}

    /** @return array{host: string, government_namespace: bool, matches: list<array{source: string, name: string, href: string, kind: string, match: string}>, warning: array{scope: string, category: string, note: ?string, reviewed_at: ?string}|null} */
    public function check(AmanLink $link): array
    {
        $urlDigests = $link->urlWarningDigests();
        $hostDigests = $link->hostWarningDigests();

        $warning = AmanLinkCase::query()->where('status', 'published')
            ->where(function ($query) use ($urlDigests, $hostDigests) {
                $query->where(fn ($exact) => $exact->where('scope', 'url')->whereIn('digest', $urlDigests))
                    ->orWhere(fn ($host) => $host->where('scope', 'host')->whereIn('digest', $hostDigests));
            })
            // 'url' sorts after 'host', so DESC prioritizes specific URL warnings over host-wide ones.
            ->orderByDesc('scope')
            ->latest('reviewed_at')
            ->orderByDesc('id')
            ->first();

        return [
            'host' => $link->host,
            'government_namespace' => CanonicalHost::isGovSyHost($link->host),
            'matches' => $this->directory->matches($link),
            'warning' => $warning === null ? null : [
                'scope' => $warning->scope,
                'category' => $warning->category,
                'note' => $warning->public_note,
                'reviewed_at' => $warning->reviewed_at?->toDateString(),
            ],
        ];
    }
}
