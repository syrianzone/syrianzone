<?php

namespace App\Services\Civic;

use App\Models\Crossing;
use App\Models\GovtOfficial;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;
use App\Services\Sites\SyrianSitesDirectory;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\Governorates;
use App\Support\HouseMembers;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

/**
 * The read side of the civic datasets: the queries the admin pages, the
 * public pages and the JSON API answer from. Writes go through CivicEditor.
 */
class CivicDirectory
{
    public function __construct(
        private readonly ?SyrianSitesDirectory $sitesDirectory = null,
    ) {}

    // ── Border crossings ───────────────────────────────────────────────

    /**
     * Every crossing in display order, or none before the table exists.
     *
     * @return Collection<int, Crossing>|array{}
     */
    public function adminCrossings(): Collection|array
    {
        return Schema::hasTable('crossings') ? Crossing::ordered()->get() : [];
    }

    /**
     * Crossings matching the admin list filters, in display order. A null
     * filter is not applied; `$q` matches the names, slug, country or
     * governorate.
     *
     * @return Collection<int, Crossing>
     */
    public function searchCrossings(?string $type, ?string $status, ?bool $isActive, ?string $q): Collection
    {
        $query = Crossing::query()->ordered();

        if ($type !== null) {
            $query->where('type', $type);
        }
        if ($status !== null) {
            $query->where('status', $status);
        }
        if ($isActive !== null) {
            $query->where('is_active', $isActive);
        }
        if ($q !== null) {
            $q = '%'.$q.'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name_ar', 'like', $q)
                    ->orWhere('name_en', 'like', $q)
                    ->orWhere('slug', 'like', $q)
                    ->orWhere('country', 'like', $q)
                    ->orWhere('governorate', 'like', $q);
            });
        }

        return $query->get();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function crossingOrFail(int $id): Crossing
    {
        return Crossing::findOrFail($id);
    }

    /**
     * The public crossing dataset narrowed for the public MCP search: by an
     * Arabic-folded country match, an exact (case-insensitive) border
     * direction, and an Arabic-folded search over the name, slug, country and
     * operation type. An empty filter is not applied; `meta` stays whole.
     *
     * @return array{meta: array<string, mixed>, crossings: list<array<string, mixed>>}
     */
    public function searchPublicCrossings(string $q = '', string $country = '', string $direction = ''): array
    {
        $data = Crossing::publicDataset();
        $filtered = is_array($data['crossings'] ?? null) ? $data['crossings'] : [];

        if ($country !== '') {
            $countryFold = ArabicSearch::fold($country);
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $c): bool => str_contains(ArabicSearch::fold((string) ($c['country'] ?? '')), $countryFold),
            ));
        }

        if ($direction !== '') {
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $c): bool => mb_strtolower((string) ($c['direction'] ?? '')) === mb_strtolower($direction),
            ));
        }

        $folded = ArabicSearch::fold($q);
        if ($folded !== '') {
            $filtered = array_values(array_filter($filtered, function (array $c) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', [
                    (string) ($c['name'] ?? ''),
                    (string) ($c['slug'] ?? ''),
                    (string) ($c['country'] ?? ''),
                    (string) ($c['opType'] ?? ''),
                ]));

                return str_contains($haystack, $folded);
            }));
        }

        return ['meta' => $data['meta'] ?? [], 'crossings' => $filtered];
    }

    // ── Syrian sites ───────────────────────────────────────────────────

    /**
     * Every site in display order, or none before the table exists.
     *
     * @return Collection<int, SyrianSite>|array{}
     */
    public function adminSites(): Collection|array
    {
        return Schema::hasTable('syrian_sites') ? SyrianSite::ordered()->get() : [];
    }

    /**
     * Sites matching the admin list filters, in display order. A null filter
     * is not applied; `$q` matches the name, slug, description, url or
     * category.
     *
     * @return Collection<int, SyrianSite>
     */
    public function searchSites(?string $category, ?bool $isActive, ?string $q): Collection
    {
        $query = SyrianSite::query()->ordered();

        if ($category !== null) {
            $query->where('category', $category);
        }
        if ($isActive !== null) {
            $query->where('is_active', $isActive);
        }
        if ($q !== null) {
            $q = '%'.$q.'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', $q)
                    ->orWhere('slug', 'like', $q)
                    ->orWhere('description', 'like', $q)
                    ->orWhere('url', 'like', $q)
                    ->orWhere('category', 'like', $q);
            });
        }

        return $query->get();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function siteOrFail(int $id): SyrianSite
    {
        return SyrianSite::findOrFail($id);
    }

    /**
     * The active projected sites as the public API serves them, from the cache
     * when it holds them. Combines OfficialEntity websites, GovApp official
     * portals, and curated SyrianSite entries.
     *
     * @return list<array<string, mixed>>
     */
    public function activeSitePayloads(): array
    {
        return ($this->sitesDirectory ?? app(SyrianSitesDirectory::class))->all();
    }

    /**
     * The active sites in display order once the table has any row at all,
     * or null while it is empty (the page then falls back to the sheet).
     *
     * @return Collection<int, SyrianSite>|null
     */
    public function activeSitesOnceSeeded(): ?Collection
    {
        if (SyrianSite::query()->exists()) {
            return SyrianSite::active()->ordered()->get();
        }

        return null;
    }

    // ── People's Assembly (2026) ───────────────────────────────────────

    /**
     * Every member by governorate then name, or none before the table exists.
     *
     * @return Collection<int, HouseMember2026>|array{}
     */
    public function adminHouseMembers(): Collection|array
    {
        return Schema::hasTable('house_members_2026')
            ? HouseMember2026::query()
                ->orderBy('governorate_ar')
                ->orderBy('name_ar')
                ->get()
            : [];
    }

    /**
     * Members matching the admin list filters, by governorate then name. A
     * null filter is not applied; `$gender` is compared upper-cased; `$q`
     * matches the name, governorate, district, town, member number or
     * management position.
     *
     * @return Collection<int, HouseMember2026>
     */
    public function searchHouseMembers(?string $governorate, ?string $status, ?string $gender, ?string $q, ?string $governorateId = null): Collection
    {
        $query = HouseMember2026::query()
            ->orderBy('governorate_ar')
            ->orderBy('name_ar');

        if ($governorate !== null) {
            $query->where('governorate_ar', $governorate);
        }
        if ($governorateId !== null) {
            $query->where('governorate_id', $governorateId);
        }
        if ($status !== null) {
            $query->where('status', $status);
        }
        if ($gender !== null) {
            $query->where('gender', strtoupper($gender));
        }
        if ($q !== null) {
            $q = '%'.$q.'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name_ar', 'like', $q)
                    ->orWhere('governorate_ar', 'like', $q)
                    ->orWhere('district', 'like', $q)
                    ->orWhere('town', 'like', $q)
                    ->orWhere('member_number', 'like', $q)
                    ->orWhere('management_position', 'like', $q);
            });
        }

        return $query->get();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function houseMemberOrFail(int $id): HouseMember2026
    {
        return HouseMember2026::findOrFail($id);
    }

    /**
     * The roster rows for the House page, from the cache when it holds them.
     *
     * @return array<int, array<string, mixed>>
     */
    public function houseRoster(): array
    {
        // The roster only changes with a deploy (seeder or migration), so it is
        // cached. A failed or empty read is not cached, so a table that appears
        // later (a deploy mid-flight) shows up on the next request.
        $members = Cache::get(HouseMember2026::CACHE_KEY);
        if (! is_array($members)) {
            $members = [];
            try {
                $members = HouseMember2026::query()
                    ->orderBy('governorate_ar')->orderBy('name_ar')
                    ->get()->toArray();
                if ($members !== []) {
                    Cache::put(HouseMember2026::CACHE_KEY, $members, 600);
                }
            } catch (\Throwable $e) {
                Log::warning('house_members_2026 read failed', ['error' => $e->getMessage()]);
            }
        }

        return $members;
    }

    /**
     * Every member for the public API, each with its governorate resolved:
     * from the cache, else the table, else the CSV snapshot.
     *
     * @return list<array<string, mixed>>
     */
    public function publicHouseMembers(): array
    {
        $cached = Cache::get(HouseMember2026::CACHE_KEY);
        if (is_array($cached) && $cached !== []) {
            return array_map(fn (array $row) => $this->normalizeHouseRow($row), $cached);
        }

        try {
            $rows = HouseMember2026::query()
                ->orderBy('governorate_ar')
                ->orderBy('name_ar')
                ->get()
                ->toArray();

            if ($rows !== []) {
                Cache::put(HouseMember2026::CACHE_KEY, $rows, 600);

                return array_map(fn (array $row) => $this->normalizeHouseRow($row), $rows);
            }
        } catch (\Throwable $e) {
            Log::warning('house_members_2026 DB read failed, falling back to CSV snapshot', ['error' => $e->getMessage()]);
        }

        try {
            return HouseMembers::all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function normalizeHouseRow(array $row): array
    {
        $govRaw = trim((string) ($row['governorate_ar'] ?? ''));
        $storedGovId = trim((string) ($row['governorate_id'] ?? ''));
        $storedLabel = $storedGovId !== '' ? Governorates::label($storedGovId) : null;

        if ($storedLabel !== null) {
            $govId = $storedGovId;
            $govDisplayAr = $storedLabel;
        } else {
            $gov = $govRaw !== '' ? Facts::governorateByAnyName($govRaw) : null;
            $govId = $gov !== null ? (string) $gov['id'] : null;
            $govDisplayAr = $gov !== null ? (string) $gov['name_ar'] : $govRaw;
        }

        return array_merge($row, [
            'governorate_display_ar' => $govDisplayAr,
            'governorate_id' => $govId,
            'status' => ($row['status'] ?? 'active') ?: 'active',
        ]);
    }

    /**
     * One member's page from the table: the member and the other sitting members
     * of their governorate. Either is null when the table has no such member or
     * the read failed (logged), and the page falls back to the snapshot.
     *
     * @return array{0: array<string, mixed>|null, 1: list<array<string, string>>|null}
     */
    public function houseMemberPage(string $memberNumber): array
    {
        $member = null;
        $sameGovernorateMembers = null;

        try {
            $row = HouseMember2026::query()
                ->where('member_number', $memberNumber)
                ->first();

            if ($row !== null) {
                $govRaw = trim((string) ($row->governorate_ar ?? ''));
                $storedGovId = trim((string) ($row->governorate_id ?? ''));
                $storedLabel = $storedGovId !== '' ? Governorates::label($storedGovId) : null;

                if ($storedLabel !== null) {
                    $govId = $storedGovId;
                    $govDisplayAr = $storedLabel;
                } else {
                    $gov = $govRaw !== '' ? Facts::governorateByAnyName($govRaw) : null;
                    $govId = $gov !== null ? (string) $gov['id'] : null;
                    $govDisplayAr = $gov !== null ? (string) $gov['name_ar'] : $govRaw;
                }

                $officialSlug = null;
                try {
                    $officialSlug = GovtOfficial::published()
                        ->where('house_member_id', $row->id)
                        ->value('slug');
                } catch (\Throwable) {
                    $officialSlug = null;
                }

                $member = [
                    'name_ar' => (string) $row->name_ar,
                    'governorate_ar' => $govRaw,
                    'governorate_display_ar' => $govDisplayAr,
                    'governorate_id' => $govId,
                    'official_slug' => is_string($officialSlug) && $officialSlug !== '' ? $officialSlug : null,
                    'district' => (string) ($row->district ?? ''),
                    'town' => (string) ($row->town ?? ''),
                    'gender' => (string) ($row->gender ?? ''),
                    'birth_year' => $row->birth_year !== null ? (string) $row->birth_year : '',
                    'age' => $row->age !== null ? (string) $row->age : '',
                    'selection_method' => (string) ($row->selection_method ?? ''),
                    'category' => (string) ($row->category ?? ''),
                    'status' => (string) ($row->status ?: 'active'),
                    'member_number' => (string) $row->member_number,
                    'management_position' => (string) ($row->management_position ?? ''),
                    'facebook_url' => (string) ($row->facebook_url ?? ''),
                    'twitter_url' => (string) ($row->twitter_url ?? ''),
                    'source_url' => HouseMembers::sourceUrl(),
                ];

                $sameGovernorateQuery = HouseMember2026::query()
                    ->where('status', 'active')
                    ->where('member_number', '!=', $memberNumber);

                if ($govId !== null) {
                    $sameGovernorateQuery->where(function ($q) use ($govId, $govRaw): void {
                        $q->where('governorate_id', $govId);
                        if ($govRaw !== '') {
                            $q->orWhere(function ($sub) use ($govRaw): void {
                                $sub->whereNull('governorate_id')
                                    ->where('governorate_ar', $govRaw);
                            });
                        }
                    });
                } else {
                    $sameGovernorateQuery->where('governorate_ar', $govRaw);
                }

                $sameGovernorateMembers = $sameGovernorateQuery
                    ->orderBy('name_ar')
                    ->get(['member_number', 'name_ar', 'district', 'management_position', 'selection_method'])
                    ->map(fn (HouseMember2026 $peer) => [
                        'member_number' => (string) ($peer->member_number ?? ''),
                        'name_ar' => (string) $peer->name_ar,
                        'district' => (string) ($peer->district ?? ''),
                        'management_position' => (string) ($peer->management_position ?? ''),
                        'selection_method' => (string) ($peer->selection_method ?? ''),
                    ])
                    ->all();
            }
        } catch (\Throwable $e) {
            Log::warning('house_members_2026 member read failed, falling back to snapshot', ['error' => $e->getMessage()]);
        }

        return [$member, $sameGovernorateMembers];
    }
}
