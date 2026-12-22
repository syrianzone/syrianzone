<?php

namespace App\Services\Push;

use App\Models\GovtTenure;
use App\Models\JobListing;
use App\Models\Promise;
use App\Models\PromiseUpdate;
use App\Services\Jobs\JobDirectory;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * What is new in a section since a moment, as one message per topic. A digest
 * and not a message per change, because editors publish many rows at once.
 */
final class DailyDigest
{
    public const TOPICS = ['jobs', 'promises', 'appointments'];

    /** An appointment older than this is history an editor filled in, not news. */
    private const APPOINTMENT_DAYS = 14;

    private const LINES = 3;

    public function __construct(private readonly JobDirectory $jobs) {}

    /**
     * What is new in a topic, or null.
     *
     * @param  value-of<self::TOPICS>  $topic
     */
    public function about(string $topic, CarbonInterface $since): ?PushMessage
    {
        return match ($topic) {
            'jobs' => $this->message($this->newJobs($since), 'فرصة عمل جديدة', 'فرص عمل جديدة', '/jobs'),
            'promises' => $this->message($this->promiseNews($since), 'عداد الوعود: جديد اليوم', 'عداد الوعود، عدد التحديثات', '/promises'),
            'appointments' => $this->message($this->appointments($since), 'تعيين حكومي جديد', 'تعيينات حكومية جديدة', '/govtcvs/movements'),
        };
    }

    /**
     * @param  Collection<int, array{line: string, url: string|null}>  $news
     */
    private function message(Collection $news, string $one, string $many, string $url): ?PushMessage
    {
        if ($news->isEmpty()) {
            return null;
        }

        return new PushMessage(
            title: $news->count() === 1 ? $one : "{$many}: {$news->count()}",
            body: $news->take(self::LINES)->map(fn (array $item): string => Str::limit($item['line'], 90))->implode("\n"),
            url: $news->count() === 1 ? $news->first()['url'] ?? $url : $url,
        );
    }

    /** @return Collection<int, array{line: string, url: string|null}> */
    private function newJobs(CarbonInterface $since): Collection
    {
        $new = JobListing::query()->where('created_at', '>=', $since)->pluck('slug')->flip();

        // Its cached copy can be older than the newest row, which would then be
        // missed for good: the next digest starts after it.
        JobDirectory::forgetCache();

        // The directory drops hidden, ended and duplicate rows. One opening in
        // several governorates has a row for each, so it counts once.
        return collect($this->jobs->jobs())
            ->filter(fn (array $job): bool => $new->has($job['slug']))
            ->unique(fn (array $job): string => "{$job['organization']}|{$job['title']}|{$job['unit']}")
            ->values()
            ->map(fn (array $job): array => ['line' => "{$job['organization']}: {$job['title']}", 'url' => null]);
    }

    /** @return Collection<int, array{line: string, url: string|null}> */
    private function promiseNews(CarbonInterface $since): Collection
    {
        $changed = PromiseUpdate::query()
            ->where('type', 'status_change')
            ->where('created_at', '>=', $since)
            ->pluck('promise_id');

        return Promise::query()
            ->published()
            ->where(fn ($query) => $query->where('published_at', '>=', $since)->orWhereIn('id', $changed))
            ->orderByDesc('number')
            ->get(['number', 'title', 'published_at'])
            ->toBase()
            ->map(fn (Promise $promise): array => [
                'line' => ($promise->published_at?->gte($since) ? 'وعد جديد: ' : 'تغيّرت الحالة: ').$promise->title,
                'url' => "/promises/{$promise->number}",
            ]);
    }

    /** @return Collection<int, array{line: string, url: string|null}> */
    private function appointments(CarbonInterface $since): Collection
    {
        return GovtTenure::query()
            ->with('official:id,slug,display_name_ar')
            ->whereRelation('official', 'publish_status', 'published')
            // An official is often a draft for some days before the page is public.
            ->where(fn ($query) => $query->where('created_at', '>=', $since)->orWhereRelation('official', 'published_at', '>=', $since))
            ->whereDate('started_at', '>=', now()->subDays(self::APPOINTMENT_DAYS))
            ->orderByDesc('started_at')
            ->orderBy('id')
            ->get()
            ->toBase()
            ->map(fn (GovtTenure $tenure): array => [
                'line' => "{$tenure->official->display_name_ar}: {$tenure->role_title_ar}",
                'url' => "/govtcvs/{$tenure->official->slug}",
            ]);
    }
}
