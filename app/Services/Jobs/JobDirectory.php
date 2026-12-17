<?php

namespace App\Services\Jobs;

use App\Models\JobListing;
use App\Models\JobListingSource;
use App\Support\ArabicSearch;
use Illuminate\Support\Facades\Cache;

/**
 * The one reader of the public jobs section: the page, the public API and the
 * share preview take their rows from here, so they cannot disagree. Only open
 * jobs an editor has not hidden are public.
 *
 * @phpstan-type PublicJob array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, posted_at: string|null, deadline: string|null}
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
     * @return list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, posted_at: string|null, deadline: string|null}>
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
     * @return list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, posted_at: string|null, deadline: string|null}>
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
     * @return array{jobs: list<array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, posted_at: string|null, deadline: string|null}>, checked_at: string|null}
     */
    private function snapshot(): array
    {
        return Cache::remember(self::CACHE_KEY, self::CACHE_SECONDS, function (): array {
            $jobs = JobListing::active()->open()
                ->orderByRaw('deadline IS NULL')
                ->orderBy('deadline')
                ->orderByDesc('posted_at')
                ->orderBy('id')
                ->get()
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
                    'posted_at' => $job->posted_at?->toDateString(),
                    'deadline' => $job->deadline?->toDateString(),
                ])
                ->values()
                ->all();

            $checkedAt = JobListingSource::query()->whereNotNull('succeeded_at')->orderByDesc('succeeded_at')->first()?->succeeded_at;

            return ['jobs' => $jobs, 'checked_at' => $checkedAt?->toIso8601String()];
        });
    }
}
