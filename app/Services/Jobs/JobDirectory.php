<?php

namespace App\Services\Jobs;

use App\Models\JobListing;
use App\Models\JobListingSource;
use App\Services\Edge\CloudflareEdgePurge;
use App\Support\ArabicSearch;
use Illuminate\Support\Facades\Cache;

/**
 * The one reader of the public jobs section: the page, the public API and the
 * share preview take their rows from here, so they cannot disagree. Only open
 * jobs an editor has not hidden are public.
 *
 * @phpstan-type PublicJob array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}
 */
final class JobDirectory
{
    public const CACHE_KEY = 'jobs:public_v2';

    private const CACHE_SECONDS = 300;

    public static function forgetCache(): void
    {
        Cache::forget(self::CACHE_KEY);
        CloudflareEdgePurge::purgePaths(['/jobs', '/api/v1/jobs']);
    }

    /**
     * Open jobs, soonest deadline first, then those without one, newest first.
     *
     * @return list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>
     */
    public function jobs(): array
    {
        $today = JobClock::today();

        // Filter expired rows BEFORE deduplication so an undated ministry row
        // is never hidden after its matching MOAD row expires at Damascus midnight.
        $current = array_values(array_filter(
            $this->snapshot()['jobs'],
            fn (array $job): bool => $job['deadline'] === null || $job['deadline'] >= $today,
        ));

        return array_map(
            static fn (array $job): array => [
                'slug' => $job['slug'],
                'title' => $job['title'],
                'organization' => $job['organization'],
                'org_type' => $job['org_type'],
                'unit' => $job['unit'],
                'field' => $job['field'],
                'employment_type' => $job['employment_type'],
                'governorate' => $job['governorate'],
                'place' => $job['place'],
                'country' => $job['country'],
                'is_remote' => $job['is_remote'],
                'vacancies' => $job['vacancies'],
                'url' => $job['url'],
                'official_url' => $job['official_url'],
                'via' => $job['via'],
                'posted_at' => $job['posted_at'],
                'deadline' => $job['deadline'],
            ],
            self::deduplicate($current),
        );
    }

    /** When the official pages were last read, as an ISO 8601 time. */
    public function checkedAt(): ?string
    {
        return $this->snapshot()['checked_at'];
    }

    /**
     * Jobs matching every given filter. `governorate` also accepts `abroad`
     * and `remote`, the two places on the map that are not governorates.
     *
     * @param  array{governorate?: string|null, field?: string|null, org_type?: string|null, employment_type?: string|null, q?: string|null}  $filters
     * @return list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>
     */
    public function search(array $filters): array
    {
        $where = $filters['governorate'] ?? null;
        $needle = ArabicSearch::fold((string) ($filters['q'] ?? ''));

        return array_values(array_filter($this->jobs(), function (array $job) use ($filters, $where, $needle): bool {
            foreach (['field', 'org_type', 'employment_type'] as $key) {
                if (($filters[$key] ?? null) !== null && $job[$key] !== $filters[$key]) {
                    return false;
                }
            }

            $matchesPlace = match ($where) {
                null => true,
                'remote' => $job['is_remote'],
                'abroad' => $job['country'] !== null,
                default => $job['governorate'] === $where,
            };

            return $matchesPlace && ($needle === '' || str_contains(
                ArabicSearch::fold(implode(' ', array_filter([$job['title'], $job['organization'], $job['unit'], $job['place'], $job['country']]))),
                $needle,
            ));
        }));
    }

    /**
     * @return array{jobs: list<array{id: int, origin: string, source_key: string|null, slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>, checked_at: string|null}
     */
    private function snapshot(): array
    {
        return Cache::flexible(self::CACHE_KEY, [self::CACHE_SECONDS, self::CACHE_SECONDS * 2], function (): array {
            $attributions = [];
            foreach (JobSources::all() as $source) {
                if (isset($source['attribution'])) {
                    $attributions[$source['key']] = $source['attribution'];
                }
            }

            $jobs = JobListing::active()->open()
                ->orderByRaw('deadline IS NULL')
                ->orderBy('deadline')
                ->orderByDesc('posted_at')
                ->orderBy('id')
                ->get()
                ->map(fn (JobListing $job): array => [
                    'id' => $job->id,
                    'origin' => $job->origin,
                    'source_key' => $job->source_key,
                    'slug' => $job->slug,
                    'title' => $job->title,
                    'organization' => $job->organization,
                    'org_type' => $job->org_type,
                    'unit' => $job->unit,
                    'field' => $job->field,
                    'employment_type' => $job->employment_type,
                    'governorate' => $job->governorate,
                    'place' => $job->place,
                    'country' => $job->country,
                    'is_remote' => $job->is_remote,
                    'vacancies' => $job->vacancies,
                    'url' => $job->url,
                    'official_url' => $job->official_url,
                    'via' => $job->source_key !== null ? ($attributions[$job->source_key] ?? null) : null,
                    'posted_at' => $job->posted_at?->toDateString(),
                    'deadline' => $job->deadline?->toDateString(),
                ])
                ->values()
                ->all();

            $checkedAt = JobListingSource::query()->whereNotNull('succeeded_at')->orderByDesc('succeeded_at')->first()?->succeeded_at;

            return ['jobs' => $jobs, 'checked_at' => $checkedAt?->toIso8601String()];
        });
    }

    /**
     * Removes cross-source duplicates when the same opening appears on both
     * MOAD (the central civil-service portal) and another source. MOAD wins as
     * the canonical entry; distinct departments (`unit`) or distinct workplaces
     * (`place`), as well as rows from the same source, are preserved. The final
     * list is re-sorted to uphold soonest-deadline-first ordering.
     *
     * @param  list<array{id: int, origin: string, source_key: string|null, slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>  $rows
     * @return list<array{id: int, origin: string, source_key: string|null, slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>
     */
    private static function deduplicate(array $rows): array
    {
        $kept = [];

        foreach ($rows as $row) {
            $sig = self::dedupeSignature($row);
            $unit = self::foldOptional($row['unit']);
            $place = self::foldOptional($row['place']);
            $employmentType = $row['employment_type'];
            $deadline = $row['deadline'];
            $matchedIndex = null;

            foreach ($kept as $index => $existing) {
                if ($existing['sig'] !== $sig) {
                    continue;
                }
                if (in_array($row['source_key'], $existing['sources'], true)) {
                    continue;
                }
                if (
                    ! self::optionalMatches($existing['unit'], $unit)
                    || ! self::optionalMatches($existing['place'], $place)
                    || ! self::optionalMatches($existing['employment_type'], $employmentType)
                    || ! self::optionalMatches($existing['deadline'], $deadline)
                ) {
                    continue;
                }
                $matchedIndex = $index;
                break;
            }

            if ($matchedIndex === null) {
                $kept[] = [
                    'sig' => $sig,
                    'sources' => [$row['source_key']],
                    'unit' => $unit,
                    'place' => $place,
                    'employment_type' => $employmentType,
                    'deadline' => $deadline,
                    'row' => $row,
                ];

                continue;
            }

            $kept[$matchedIndex]['sources'][] = $row['source_key'];
            $kept[$matchedIndex]['unit'] ??= $unit;
            $kept[$matchedIndex]['place'] ??= $place;
            $kept[$matchedIndex]['employment_type'] ??= $employmentType;
            $kept[$matchedIndex]['deadline'] ??= $deadline;

            if (self::prefersOver($row, $kept[$matchedIndex]['row'])) {
                $kept[$matchedIndex]['row'] = $row;
            }
        }

        $result = array_column($kept, 'row');
        usort($result, static function (array $a, array $b): int {
            $aHasDeadline = $a['deadline'] !== null ? 0 : 1;
            $bHasDeadline = $b['deadline'] !== null ? 0 : 1;

            return [$aHasDeadline, $a['deadline'] ?? '', $b['posted_at'] ?? '', $a['id']]
                <=> [$bHasDeadline, $b['deadline'] ?? '', $a['posted_at'] ?? '', $b['id']];
        });

        return $result;
    }

    /** @param  array{organization: string, title: string, is_remote: bool, country: string|null, governorate: string|null}  $job */
    private static function dedupeSignature(array $job): string
    {
        $workplace = $job['is_remote']
            ? 'remote'
            : ($job['country'] !== null ? 'abroad:'.ArabicSearch::fold($job['country']) : ($job['governorate'] ?? 'unplaced'));

        return ArabicSearch::fold($job['organization']).'|'.ArabicSearch::fold($job['title']).'|'.$workplace;
    }

    private static function foldOptional(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $folded = ArabicSearch::fold($value);

        return $folded === '' ? null : $folded;
    }

    private static function optionalMatches(?string $a, ?string $b): bool
    {
        return $a === $b || $a === null || $b === null;
    }

    /** @param  array{source_key: string|null, deadline: string|null, origin: string}  $candidate
     *  @param  array{source_key: string|null, deadline: string|null, origin: string}  $existing */
    private static function prefersOver(array $candidate, array $existing): bool
    {
        if ($candidate['source_key'] === 'moad' && $existing['source_key'] !== 'moad') {
            return true;
        }
        if ($existing['source_key'] === 'moad' && $candidate['source_key'] !== 'moad') {
            return false;
        }
        if ($candidate['deadline'] !== null && $existing['deadline'] === null) {
            return true;
        }
        if ($existing['deadline'] !== null && $candidate['deadline'] === null) {
            return false;
        }

        return $candidate['origin'] === JobListing::ORIGIN_SYNC && $existing['origin'] !== JobListing::ORIGIN_SYNC;
    }
}
