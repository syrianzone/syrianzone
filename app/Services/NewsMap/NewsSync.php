<?php

namespace App\Services\NewsMap;

use App\Models\NewsChannel;
use App\Models\NewsStory;
use App\Services\NewsMap\Telling\Chain;
use App\Services\NewsMap\Telling\Joiner;
use App\Services\NewsMap\Telling\StoryBook;
use App\Support\Facts;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Sleep;
use RuntimeException;
use Throwable;

/**
 * Reads what the official channels posted since the last time and takes it into
 * the stories of the news map. A channel that does not answer keeps its place
 * and is read again next time; the others go on.
 *
 * @phpstan-import-type Story from StoryBook
 */
class NewsSync
{
    /** Pages of one channel in one run; a longer gap is read over the next runs. */
    private const PAGES = 5;

    /** One post nobody can read is passed over; this many mean that the reader itself fails. */
    private const TOO_MANY = 3;

    /** A story takes in new posts this long after its first one. */
    private const DAYS = Joiner::DAYS + 5;

    public function __construct(
        private readonly ChannelPage $page,
        private readonly PostReader $reader,
        private readonly StoryBook $book,
        private readonly Chain $chain,
    ) {}

    /** @return list<string> */
    public static function channels(): array
    {
        return array_values(array_unique([PostReader::SANA, ...array_keys(Facts::json('news-map')['channels'])]));
    }

    /**
     * @param  list<string>  $channels
     * @return array{posts: int, stories: int, failed: array<string, string>}
     */
    public function run(array $channels): array
    {
        [$read, $failed, $posts] = [[], [], 0];
        foreach ($channels as $channel) {
            $state = NewsChannel::query()->firstOrNew(['name' => $channel]);
            try {
                [$told, $last, $count] = $this->readChannel($channel, $state->last_post);
                $posts += $count;
                $read[$channel] = [$state->fill(['last_post' => $last, 'read_at' => now(), 'error' => null]), $told];
            } catch (Throwable $e) {
                $e instanceof RuntimeException || report($e);   // a channel that does not answer is no fault of ours; the rest is
                $failed[$channel] = $e->getMessage();
                $state->fill(['error' => mb_substr($e->getMessage(), 0, 250)])->save();
            }
        }
        try {
            $stories = $this->save($read);
        } catch (Throwable $e) {
            // one story that cannot be saved must not stop every channel: each is saved by itself
            report($e);
            $stories = 0;
            foreach ($read as $channel => $one) {
                try {
                    $stories += $this->saveOne(...$one);
                } catch (Throwable $e) {
                    report($e);
                    $failed[$channel] = $e->getMessage();
                    NewsChannel::query()->updateOrCreate(['name' => $channel], ['error' => mb_substr($e->getMessage(), 0, 250)]);
                }
            }
        }

        return ['posts' => $posts, 'stories' => $stories, 'failed' => $failed];
    }

    /**
     * The stories and how far the channels were read, together or not at all.
     *
     * @param  array<array{0: NewsChannel, 1: list<Story>}>  $read
     * @return int How many stories are new or changed
     */
    public function save(array $read): int
    {
        return DB::transaction(function () use ($read): int {
            $changed = $this->take(array_merge(...array_values(array_column($read, 1))));
            foreach ($read as [$state]) {
                NewsChannel::query()->updateOrCreate(['name' => $state->name], $state->only(['last_post', 'read_at', 'error']));
            }

            return $changed;
        });
    }

    /**
     * What one source told. A story that cannot be saved is passed over; when
     * too many cannot, the source keeps its place.
     *
     * @param  list<Story>  $told
     * @return int How many stories are new or changed
     */
    public function saveOne(NewsChannel $state, array $told): int
    {
        try {
            return $this->save([[$state, $told]]);
        } catch (Throwable $e) {
            report($e);
        }
        [$changed, $lost] = [0, 0];
        foreach ($told as $story) {
            try {
                $changed += DB::transaction(fn (): int => $this->take([$story]));
            } catch (Throwable $e) {
                report($e);
                $lost++;
            }
        }
        if ($lost >= self::TOO_MANY) {
            throw new RuntimeException("{$lost} stories could not be saved");
        }
        $this->save([[$state, []]]);

        return $changed;
    }

    /** @return array{0: list<Story>, 1: int|null, 2: int} What its new posts tell, the last one read, and how many */
    private function readChannel(string $channel, ?int $last): array
    {
        [$told, $count, $unread] = [[], 0, 0];
        for ($page = 0; $page < self::PAGES; $page++) {
            Sleep::for(1)->second();   // politely: one page a second
            $posts = $this->page->after($channel, $last);
            if ($posts === []) {
                break;
            }
            foreach ($posts as $post) {
                try {
                    $told = [...$told, ...$this->reader->read($channel, $post)];
                } catch (Throwable $e) {
                    report($e);
                    $unread++;
                }
            }
            if ($unread >= self::TOO_MANY) {
                throw new RuntimeException("{$unread} posts could not be read");
            }
            $first = $last === null;
            $last = max(array_column($posts, 'id'));
            $count += count($posts);
            if ($first) {
                break;
            }
        }

        return [$told, $last, $count];
    }

    /** @param list<Story> $news */
    private function take(array $news): int
    {
        if ($news === []) {
            return 0;
        }
        $since = CarbonImmutable::parse(min(array_column($news, 'told_at')))->subDays(self::DAYS)->utc();
        // SANA's posts can lead to an article that was told long ago
        $rows = NewsStory::query()->where('told_at', '>=', $since)->orWhereIn('link', array_column($news, 'link'))->lockForUpdate()->get()->keyBy('id');
        $this->book->open(array_values($rows->map(self::story(...))->all()));
        $this->book->add($news);
        foreach ($this->book->gone() as $gone => $row) {
            // a story an editor took off the page does not come back inside another
            if ($rows[$gone]->hidden_at !== null) {
                NewsStory::query()->whereKey($row)->update(['hidden_at' => $rows[$gone]->hidden_at]);
            }
            NewsStory::query()->whereKey($gone)->delete();
        }
        $changed = array_reverse($this->book->changed());   // the oldest first: a newer one may follow it
        foreach ($changed as $story) {
            $story['follows'] = $this->chain->before($story, $this->earlier($story)) ?? $story['follows'];
            NewsStory::query()->findOrNew($story['row'])->fill(self::columns($story))->save();
        }

        return count($changed);
    }

    /**
     * @param  Story  $story
     * @return iterable<Story>
     */
    private function earlier(array $story): iterable
    {
        return NewsStory::query()->shown()->where('thing', $story['thing'])->where('told_at', '<', CarbonImmutable::parse($story['told_at'])->utc())
            ->when($story['row'], fn ($query, int $row) => $query->whereKeyNot($row))
            ->orderByDesc('told_at')->lazy(200)->map(self::story(...));
    }

    /** @return Story */
    private static function story(NewsStory $row): array
    {
        $details = $row->details;

        return [
            'row' => $row->id, 'link' => $row->link, 'told_at' => $row->told_at->setTimezone(NewsStories::TIMEZONE)->toIso8601String(),
            'title' => $row->title, 'short' => $row->short, 'reach' => $row->reach, 'thing' => $row->thing, 'state' => $row->state,
            'number' => $details['number'] ?? null, 'places' => $details['places'] ?? [], 'audience' => $details['audience'] ?? null, 'abroad' => $details['abroad'] ?? [],
            'steps' => $details['steps'] ?? [], 'follows' => $details['follows'] ?? null, 'total' => $details['total'] ?? null, 'road' => $details['road'] ?? null,
            'detour' => $details['detour'] ?? null, 'ends' => $details['ends'] ?? null, 'outage' => $details['outage'] ?? false, 'notice' => $details['notice'] ?? false, 'site' => false,
        ];
    }

    /**
     * @param  Story  $story
     * @return array<string, mixed>
     */
    private static function columns(array $story): array
    {
        $columns = ['title', 'short', 'reach', 'thing', 'state', 'link'];

        return [
            ...array_intersect_key($story, array_flip($columns)),
            'told_at' => CarbonImmutable::parse($story['told_at'])->utc(),
            'details' => array_filter(array_diff_key($story, array_flip([...$columns, 'told_at', 'row', 'site'])), fn (mixed $value): bool => ! in_array($value, [null, [], false], true)),
        ];
    }
}
