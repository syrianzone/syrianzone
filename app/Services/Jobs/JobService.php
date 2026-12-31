<?php

namespace App\Services\Jobs;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\JobListing;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Transport-free admin reads and mutations for the jobs section. */
final class JobService
{
    /**
     * What an editor may change on a synced job. Everything else is copied
     * from the official page again every day, so an edit would not last.
     */
    public const SYNCED_EDITABLE = ['field', 'governorate', 'is_active'];

    private const CLOSED_LISTED = 500;

    /**
     * Every open job, then the most recently closed, and whichever of `$slugs`
     * are older than those: what a link or a pending suggestion points to.
     *
     * @param  list<string>  $slugs
     * @return Collection<int, JobListing>
     */
    public function list(array $slugs = []): Collection
    {
        $closed = JobListing::query()->where('status', JobListing::CLOSED)->orderByDesc('closed_at')->orderByDesc('id')->limit(self::CLOSED_LISTED)->pluck('id');

        return JobListing::query()
            ->where(fn (Builder $q) => $q->where('status', JobListing::OPEN)->orWhereIn('id', $closed)->orWhereIn('slug', $slugs))
            ->orderByRaw("CASE WHEN status = 'open' THEN 0 ELSE 1 END")
            ->orderByDesc('closed_at')
            ->orderByRaw('deadline IS NULL')
            ->orderBy('deadline')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * Filtered admin listing for MCP tools.
     *
     * @return Collection<int, JobListing>
     */
    public function listFiltered(
        ?string $status = null,
        ?string $origin = null,
        ?bool $isActive = null,
        ?string $field = null,
        ?string $orgType = null,
        ?string $governorate = null,
        ?string $q = null,
    ): Collection {
        $needle = ArabicSearch::fold((string) ($q ?? ''));

        return $this->list()->filter(function (JobListing $job) use ($status, $origin, $isActive, $field, $orgType, $governorate, $needle): bool {
            if ($status !== null && $job->status !== $status) {
                return false;
            }
            if ($origin !== null && $job->origin !== $origin) {
                return false;
            }
            if ($isActive !== null && $job->is_active !== $isActive) {
                return false;
            }
            if ($field !== null && $job->field !== $field) {
                return false;
            }
            if ($orgType !== null && $job->org_type !== $orgType) {
                return false;
            }
            if ($governorate !== null) {
                $matchesPlace = match ($governorate) {
                    'remote' => $job->is_remote,
                    'abroad' => $job->country !== null,
                    default => $job->governorate === $governorate,
                };
                if (! $matchesPlace) {
                    return false;
                }
            }

            if ($needle === '') {
                return true;
            }

            return str_contains(
                ArabicSearch::fold(implode(' ', array_filter([$job->slug, $job->title, $job->organization, $job->unit, $job->place, $job->country]))),
                $needle,
            );
        })->values();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     */
    public function create(Actor $actor, array $data): JobListing
    {
        $this->authorize($actor, PermissionCatalogue::JOBS_CREATE);

        $job = JobListing::create([
            'is_remote' => false,
            'is_active' => true,
            ...self::oneWorkplace($data),
            'slug' => 'manual-'.Str::lower(Str::random(10)),
            'origin' => JobListing::ORIGIN_MANUAL,
            'status' => JobListing::OPEN,
        ]);
        JobDirectory::forgetCache();

        return $job;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function update(Actor $actor, string $slug, array $data): JobListing
    {
        $this->authorize($actor, PermissionCatalogue::JOBS_EDIT);

        // Locked, so a daily check cannot move the job while it is edited.
        $job = DB::transaction(fn (): JobListing => $this->applyEdit($actor, $this->find($slug, lock: true), $data));
        JobDirectory::forgetCache();

        return $job;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     */
    private function applyEdit(Actor $actor, JobListing $job, array $data): JobListing
    {
        if ($job->origin === JobListing::ORIGIN_SYNC) {
            $data = Arr::only($data, self::SYNCED_EDITABLE);
            // The official page already says the job is remote or abroad.
            if ($job->is_remote || $job->country !== null) {
                unset($data['governorate']);
            }
        }
        if (array_key_exists('is_active', $data) && (bool) $data['is_active'] !== $job->is_active) {
            $this->authorize($actor, PermissionCatalogue::JOBS_TOGGLE);
        }
        if (isset($data['status']) && $data['status'] !== $job->status) {
            $data['closed_at'] = $data['status'] === JobListing::CLOSED ? now() : null;
        }

        $job->update(self::oneWorkplace($data));

        return $job;
    }

    /**
     * Show or hide a job. Null flips its current visibility.
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function setActive(Actor $actor, string $slug, ?bool $isActive = null): JobListing
    {
        $this->authorize($actor, PermissionCatalogue::JOBS_TOGGLE);

        $job = $this->find($slug);
        $job->update(['is_active' => $isActive ?? ! $job->is_active]);
        JobDirectory::forgetCache();

        return $job;
    }

    /**
     * A job is in one place: remote, in a country abroad, or in a governorate.
     * Naming one clears the others, also those the request left out.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function oneWorkplace(array $data): array
    {
        if (! empty($data['is_remote'])) {
            return [...$data, 'governorate' => null, 'country' => null];
        }

        if (! empty($data['country'])) {
            return [...$data, 'is_remote' => false, 'governorate' => null];
        }

        return empty($data['governorate']) ? $data : [...$data, 'is_remote' => false, 'country' => null];
    }

    private function find(string $slug, bool $lock = false): JobListing
    {
        return JobListing::query()->where('slug', $slug)->when($lock, fn (Builder $q) => $q->lockForUpdate())->first()
            ?? throw DirectoryActionException::notFound("الوظيفة المطلوبة ({$slug}) غير موجودة.");
    }

    private function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }
}
