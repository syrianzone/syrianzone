<?php

namespace App\Services\Jobs;

use App\Models\JobListing;
use App\Models\JobListingSource;

/** Admin representation of job listings and of how each source's last check went. */
final class JobPresenter
{
    /**
     * @return array{slug: string, origin: string, source_key: string|null, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, url: string, posted_at: string|null, deadline: string|null, status: string, is_open: bool, is_active: bool, last_seen_at: string|null}
     */
    public function job(JobListing $job): array
    {
        return [
            'slug' => $job->slug,
            'origin' => $job->origin,
            'source_key' => $job->source_key,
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
            // What was decided; `is_open` also weighs the deadline.
            'status' => $job->status,
            'is_open' => $job->isOpen(),
            'is_active' => $job->is_active,
            'last_seen_at' => $job->last_seen_at?->toIso8601String(),
        ];
    }

    /**
     * @return list<array{key: string, organization: string, page_url: string, checked_at: string|null, succeeded_at: string|null, open_count: int, error: string|null}>
     */
    public function sources(): array
    {
        $states = JobListingSource::query()->get()->keyBy('key');

        return array_map(function (array $source) use ($states): array {
            $state = $states->get($source['key']);

            return [
                'key' => $source['key'],
                'organization' => $source['label'] ?? $source['organization'],
                'page_url' => $source['page_url'],
                'checked_at' => $state?->checked_at?->toIso8601String(),
                'succeeded_at' => $state?->succeeded_at?->toIso8601String(),
                'open_count' => (int) ($state->open_count ?? 0),
                'error' => $state?->error,
            ];
        }, JobSources::all());
    }
}
