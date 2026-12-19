<?php

namespace App\Services\Jobs;

use App\Models\JobListing;
use App\Models\JobListingSource;
use App\Support\ArabicSearch;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/**
 * The one reader of the public jobs section: the page, the public API and the
 * share preview take their rows from here, so they cannot disagree. Only open
 * jobs an editor has not hidden are public.
 *
 * @phpstan-type PublicJob array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}
 */
final class JobDirectory
{
    public const CACHE_KEY = 'jobs:public_v1';

    private const CACHE_SECONDS = 300;

    public static function forgetCache(): void
    {
        Cache::forget(self::CACHE_KEY);
    }

    /**
     * Open jobs, soonest deadline first, then those without one, newest first.
     *
     * @return list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>
     */
    public function jobs(): array
    {
        $today = JobClock::today();

        // The snapshot may have been cached just before midnight in Damascus.
        return array_values(array_filter(
            $this->snapshot()['jobs'],
            fn (array $job): bool => $job['deadline'] === null || $job['deadline'] >= $today,
        ));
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
     * @return list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>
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
     * @return array{jobs: list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}>, checked_at: string|null}
     */
    private function snapshot(): array
    {
        return Cache::remember(self::CACHE_KEY, self::CACHE_SECONDS, function (): array {
            $attributions = [];
            foreach (JobSources::all() as $source) {
                if (isset($source['attribution'])) {
                    $attributions[$source['key']] = $source['attribution'];
                }
            }

            $rows = JobListing::active()->open()
                ->orderByRaw('deadline IS NULL')
                ->orderBy('deadline')
                ->orderByDesc('posted_at')
                ->orderBy('id')
                ->get();

            $jobs = self::deduplicate($rows)
                ->map(fn (JobListing $job): array => [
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
     * the canonical entry; rows from the same source are never collapsed here
     * (multi-governorate MOAD postings keep distinct apply URLs and are grouped
     * visually on the page).
     *
     * @param  Collection<int, JobListing>  $rows
     * @return Collection<int, JobListing>
     */
    private static function deduplicate(Collection $rows): Collection
    {
        /** @var list<array{sig: string, source: string|null, deadline: string|null, row: JobListing}> $kept */
        $kept = [];

        foreach ($rows as $row) {
            $sig = self::dedupeSignature($row);
            $deadline = $row->deadline?->toDateString();
            $matchedIndex = null;

            foreach ($kept as $index => $existing) {
                if ($existing['sig'] !== $sig) {
                    continue;
                }
                if ($existing['source'] === $row->source_key) {
                    continue;
                }
                if (! self::deadlinesCompatible($existing['deadline'], $deadline)) {
                    continue;
                }
                $matchedIndex = $index;
                break;
            }

            if ($matchedIndex === null) {
                $kept[] = ['sig' => $sig, 'source' => $row->source_key, 'deadline' => $deadline, 'row' => $row];

                continue;
            }

            if (self::prefersOver($row, $kept[$matchedIndex]['row'])) {
                $kept[$matchedIndex] = ['sig' => $sig, 'source' => $row->source_key, 'deadline' => $deadline, 'row' => $row];
            }
        }

        return collect(array_column($kept, 'row'));
    }

    private static function dedupeSignature(JobListing $job): string
    {
        $workplace = $job->is_remote
            ? 'remote'
            : ($job->country !== null ? 'abroad:'.ArabicSearch::fold($job->country) : ($job->governorate ?? 'unplaced'));

        return ArabicSearch::fold($job->organization).'|'.ArabicSearch::fold($job->title).'|'.$workplace;
    }

    private static function deadlinesCompatible(?string $a, ?string $b): bool
    {
        return $a === $b || $a === null || $b === null;
    }

    private static function prefersOver(JobListing $candidate, JobListing $existing): bool
    {
        if ($candidate->source_key === 'moad' && $existing->source_key !== 'moad') {
            return true;
        }
        if ($existing->source_key === 'moad' && $candidate->source_key !== 'moad') {
            return false;
        }
        if ($candidate->deadline !== null && $existing->deadline === null) {
            return true;
        }
        if ($existing->deadline !== null && $candidate->deadline === null) {
            return false;
        }

        return $candidate->origin === JobListing::ORIGIN_SYNC && $existing->origin !== JobListing::ORIGIN_SYNC;
    }
}
