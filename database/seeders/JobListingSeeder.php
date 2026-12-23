<?php

namespace Database\Seeders;

use App\Models\JobListing;
use App\Models\JobListingSource;
use App\Services\Jobs\JobDirectory;
use App\Support\Facts;
use Illuminate\Database\Seeder;

/**
 * Loads the first listings of the jobs section from resources/data/jobs.json,
 * a snapshot jobs:sync keeps current from then on. Writes are updateOrCreate
 * by slug. datasets:seed-once runs it once per installation.
 */
class JobListingSeeder extends Seeder
{
    public function run(): void
    {
        $data = Facts::json('jobs');
        $readAt = $data['read_at'];

        foreach ($data['jobs'] as $job) {
            JobListing::updateOrCreate(['slug' => $job['slug']], [...$job, 'status' => JobListing::OPEN, 'last_seen_at' => $readAt]);
        }

        foreach (array_count_values(array_column($data['jobs'], 'source_key')) as $key => $count) {
            JobListingSource::updateOrCreate(['key' => $key], ['checked_at' => $readAt, 'succeeded_at' => $readAt, 'open_count' => $count]);
        }

        JobDirectory::forgetCache();
    }
}
