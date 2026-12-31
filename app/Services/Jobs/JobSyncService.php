<?php

namespace App\Services\Jobs;

use App\Models\JobListing;
use App\Models\JobListingSource;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Brings job_listings in line with the official pages. A source that could not
 * be read leaves its jobs as they were; only a page read in full can close one.
 *
 * @phpstan-import-type Source from JobSources
 * @phpstan-import-type FoundJob from JobSourceReader
 */
final class JobSyncService
{
    /** Longer than the slowest list of pages can take. */
    private const LOCK_SECONDS = 3600;

    public function __construct(
        private readonly JobSourceReader $reader,
        private readonly JobPageFetcher $fetcher,
    ) {}

    /**
     * @param  Source  $source
     * @return array{ok: bool, open: int, added: int, closed: int, error: string|null}
     */
    public function syncSource(array $source): array
    {
        // Two runs at once could each close what only the other one read.
        $lock = Cache::lock('jobs-sync:'.$source['key'], self::LOCK_SECONDS);
        if (! $lock->get()) {
            return ['ok' => false, 'open' => 0, 'added' => 0, 'closed' => 0, 'error' => 'another check is reading it now'];
        }

        try {
            return $this->readAndApply($source);
        } finally {
            $lock->release();
        }
    }

    /**
     * @param  Source  $source
     * @return array{ok: bool, open: int, added: int, closed: int, error: string|null}
     */
    private function readAndApply(array $source): array
    {
        $state = JobListingSource::firstOrNew(['key' => $source['key']]);
        $state->checked_at = now();

        try {
            $found = $this->reader->read($source);

            // A site that was just redesigned can look like an empty list, so
            // a list that empties at once is believed on the second check in a row.
            if ($found === [] && $state->open_count > 0 && $state->emptied_at === null) {
                $state->fill(['emptied_at' => now(), 'error' => 'the list is empty; its jobs close if the next check agrees'])->save();

                return ['ok' => false, 'open' => 0, 'added' => 0, 'closed' => 0, 'error' => $state->error];
            }

            $result = DB::transaction(fn (): array => $this->apply($source, $found));
        } catch (JobSourceException $e) {
            $state->fill(['emptied_at' => null, 'error' => mb_substr($e->getMessage(), 0, 250)])->save();

            return ['ok' => false, 'open' => 0, 'added' => 0, 'closed' => 0, 'error' => $state->error];
        } finally {
            JobDirectory::forgetCache();
        }

        $state->fill(['succeeded_at' => now(), 'open_count' => count($found), 'emptied_at' => null, 'error' => null])->save();

        return ['ok' => true, 'open' => count($found), ...$result, 'error' => null];
    }

    /**
     * Close what is past its deadline, and every manual job whose own page the
     * server now reports as gone. Returns how many were closed.
     */
    public function closeEnded(): int
    {
        $closed = JobListing::query()
            ->where('status', JobListing::OPEN)
            ->whereDate('deadline', '<', JobClock::today())
            ->update($this->closing());

        $manual = JobListing::active()->open()->where('origin', JobListing::ORIGIN_MANUAL)->get(['id', 'url']);
        foreach ($manual as $job) {
            if ($this->fetcher->isGone($job->url)) {
                // Only while it is still the address that was checked.
                $closed += JobListing::query()->whereKey($job->id)->open()->where('url', $job->url)->update($this->closing());
            }
        }

        JobDirectory::forgetCache();

        return $closed;
    }

    /**
     * @param  Source  $source
     * @param  list<FoundJob>  $found
     * @return array{added: int, closed: int}
     */
    private function apply(array $source, array $found): array
    {
        $known = JobListing::query()->where('source_key', $source['key'])->lockForUpdate()->get()->keyBy('external_id');
        $added = 0;

        foreach ($found as $job) {
            $explicitLocation = (bool) ($job['explicit_location'] ?? false);
            unset($job['explicit_location']);

            $facts = [
                ...$job,
                'org_type' => $source['org_type'],
                'status' => JobListing::OPEN,
                'closed_at' => null,
                'last_seen_at' => now(),
            ];

            $row = $known->get($job['external_id']);
            if ($row === null) {
                JobListing::create([
                    ...$facts,
                    'slug' => $source['key'].'-'.substr(sha1($job['external_id']), 0, 10),
                    'origin' => JobListing::ORIGIN_SYNC,
                    'source_key' => $source['key'],
                ]);
                $added++;

                continue;
            }

            // The field is a guess an editor may have corrected, so it is only
            // made again when the words it was made from changed. The same for
            // a governorate an editor filled in where the page names no place
            // (explicit multi-governorate / nationwide coverage clears stale single-governorate assignments).
            if ($row->title === $job['title'] && $row->unit === $job['unit']) {
                unset($facts['field']);
            }
            if ($job['governorate'] === null && $job['country'] === null && ! $job['is_remote'] && ! $explicitLocation) {
                unset($facts['governorate']);
            }
            $row->update($facts);
        }

        $closed = JobListing::query()
            ->where('source_key', $source['key'])
            ->where('status', JobListing::OPEN)
            ->whereNotIn('external_id', array_column($found, 'external_id'))
            ->update($this->closing());

        return ['added' => $added, 'closed' => $closed];
    }

    /** @return array<string, mixed> */
    private function closing(): array
    {
        return ['status' => JobListing::CLOSED, 'closed_at' => now(), 'updated_at' => now()];
    }
}
