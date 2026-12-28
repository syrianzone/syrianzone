<?php

namespace App\Console\Commands;

use App\Models\AbroadResource;
use App\Models\Crossing;
use App\Models\JobListing;
use App\Models\NewsStory;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Jobs\JobDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use Database\Seeders\AbroadSeeder;
use Database\Seeders\CrossingSeeder;
use Database\Seeders\JobListingSeeder;
use Database\Seeders\NewsStorySeeder;
use Database\Seeders\SyOfficialSeeder;
use Database\Seeders\SyrianSiteSeeder;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Gives a dataset its first rows, once in the life of an installation.
 *
 * The public reads used to do this themselves: an empty SyOfficial directory
 * was seeded by the first GET, and an empty crossings table was answered from
 * the bundled JSON. Either way an admin who emptied the dataset saw it come
 * back. Reads no longer write or fall back, so the first rows come from here,
 * at deploy (docker/10-startup.sh and docker/s6/post-boot-run).
 *
 * A row in `site_settings` records that a dataset was handled, so a later run
 * never seeds it again, even if it is empty by then. A dataset that already
 * has rows is recorded and left alone. The record is claimed with an insert
 * on the unique key, so two releases booting together (blue/green) cannot
 * both seed.
 */
class SeedDatasetsOnce extends Command
{
    public const MARKER_PREFIX = 'dataset_seeded:';

    protected $signature = 'datasets:seed-once {dataset?* : crossings, syofficial, abroad, sites, jobs, news (default: all)}';

    protected $description = 'Seed a dataset the first time only; never again once it has been seeded or already has rows';

    public function handle(): int
    {
        $datasets = $this->datasets();
        $wanted = (array) $this->argument('dataset') ?: array_keys($datasets);
        $failed = false;

        foreach ($wanted as $name) {
            if (! isset($datasets[$name])) {
                $this->error("Unknown dataset: {$name}");
                $failed = true;

                continue;
            }

            try {
                $this->info("{$name}: ".$this->seedOnce($name, $datasets[$name]));
            } catch (\Throwable $e) {
                report($e);
                $this->error("{$name}: seeding failed and will be retried on the next run ({$e->getMessage()})");
                $failed = true;
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }

    /**
     * `atomic` wraps the claim and the seeding in one transaction, so a boot
     * killed half-way leaves nothing behind. SyOfficial cannot be: its seeder
     * calls a third-party sheet and uploads images, too long to hold a
     * transaction open.
     *
     * @return array<string, array{atomic: bool, empty: \Closure(): bool, seed: \Closure(): void, flush: \Closure(): void}>
     */
    private function datasets(): array
    {
        return [
            'crossings' => [
                'atomic' => true,
                'empty' => fn (): bool => ! Crossing::query()->exists(),
                'seed' => fn () => (new CrossingSeeder)->run(),
                'flush' => fn () => Crossing::forgetPublicCache(),
            ],
            'abroad' => [
                'atomic' => true,
                'empty' => fn (): bool => ! AbroadResource::query()->exists(),
                'seed' => fn () => (new AbroadSeeder)->run(),
                'flush' => fn () => AbroadDirectory::forgetCache(),
            ],
            'sites' => [
                'atomic' => true,
                'empty' => fn (): bool => ! SyrianSite::query()->exists(),
                'seed' => fn () => (new SyrianSiteSeeder)->run(),
                'flush' => fn () => SyrianSite::forgetPublicCache(),
            ],
            'jobs' => [
                'atomic' => true,
                'empty' => fn (): bool => ! JobListing::query()->exists(),
                'seed' => fn () => (new JobListingSeeder)->run(),
                'flush' => fn () => JobDirectory::forgetCache(),
            ],
            'news' => [
                'atomic' => true,
                'empty' => fn (): bool => ! NewsStory::query()->exists(),
                'seed' => fn () => (new NewsStorySeeder)->run(),
                // The public answer is not cached on the server.
                'flush' => fn () => null,
            ],
            'syofficial' => [
                'atomic' => false,
                // Judged by the entities, not the categories: the seeder writes
                // its fixed categories first and only logs a failed sheet
                // download, so categories alone mean nothing was imported.
                // With no entity the claim is released and the next boot
                // retries; the seeder's writes are updateOrCreate, so a retry
                // over the categories already written is safe.
                'empty' => fn (): bool => ! OfficialEntity::query()->exists(),
                'seed' => fn () => (new SyOfficialSeeder)->run(),
                'flush' => function (): void {
                    Cache::forget(SyOfficialDirectoryService::CATEGORIES_CACHE_KEY);
                    Cache::forget(SyOfficialDirectoryService::ENTITIES_CACHE_KEY);
                },
            ],
        ];
    }

    /**
     * @param  array{atomic: bool, empty: \Closure(): bool, seed: \Closure(): void, flush: \Closure(): void}  $dataset
     */
    private function seedOnce(string $name, array $dataset): string
    {
        $key = self::MARKER_PREFIX.$name;

        $run = function () use ($key, $dataset): string {
            // On a conflict with another run's uncommitted claim the database
            // waits for that run, then reports no row inserted.
            $claimed = DB::table('site_settings')->insertOrIgnore([
                'key' => $key,
                'value' => json_encode(['at' => now()->toIso8601String()]),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            if ($claimed === 0) {
                return 'already handled, left alone';
            }

            if (! $dataset['empty']()) {
                return 'already has rows, recorded and left alone';
            }

            try {
                $dataset['seed']();

                if ($dataset['empty']()) {
                    throw new \RuntimeException('the seeder wrote no rows');
                }
            } catch (\Throwable $e) {
                // Inside a transaction the rollback removes the claim.
                if (! $dataset['atomic']) {
                    DB::table('site_settings')->where('key', $key)->delete();
                }

                throw $e;
            }

            return 'seeded';
        };

        $outcome = $dataset['atomic'] ? DB::transaction($run) : $run();

        // After the commit: a reader that refilled the cache while the rows
        // were still invisible would otherwise keep the empty answer.
        $dataset['flush']();

        return $outcome;
    }
}
