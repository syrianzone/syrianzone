<?php

namespace App\Services\NewsMap;

use App\Models\NewsChannel;
use App\Services\NewsMap\Reading\HintedReader;
use App\Services\NewsMap\Telling\StoryBook;
use Carbon\CarbonImmutable;
use Illuminate\Support\Sleep;
use RuntimeException;

/**
 * The second opinion of the news map: goes through what Jard took in since the
 * last time, and where its headline and places make a post clear that our
 * reader left out, opens that post on the official channel and takes it in.
 *
 * @phpstan-import-type Story from StoryBook
 * @phpstan-import-type Pointer from JardFeed
 * @phpstan-import-type Hint from Reading\HintedReader
 */
class JardSync
{
    /** Its row beside the channels: how far the feed was read. */
    public const NAME = 'jard';

    /** Jard takes posts in by batches and answers a limited number of questions a day. */
    private const MINUTES = 15;

    /** Pages of the feed in one run; a longer gap is read over the next runs. */
    private const PAGES = 4;

    public function __construct(
        private readonly JardFeed $feed,
        private readonly ChannelPage $page,
        private readonly HintedReader $reader,
        private readonly NewsSync $sync,
    ) {}

    /** @return array{posts: int, stories: int, error: string|null}|null Null when no key is set, or when it was asked a moment ago */
    public function run(): ?array
    {
        if (! $this->feed->isOn()) {
            return null;
        }
        $state = NewsChannel::query()->firstOrNew(['name' => self::NAME]);
        if ($state->updated_at?->gt(now()->subMinutes(self::MINUTES))) {
            return null;
        }
        [$posts, $stories] = [0, 0];
        try {
            $state->last_post ??= $this->feed->newest();
            for ($page = 0; $page < self::PAGES; $page++) {
                $answer = $this->feed->after($state->last_post);
                $news = $this->told($answer['posts']);
                $stories += $this->sync->saveOne($state->fill(['last_post' => $answer['last'], 'read_at' => now(), 'error' => null]), $news);
                $posts += count($answer['posts']);
                if (! $answer['more']) {
                    break;
                }
            }
        } catch (RuntimeException $e) {
            NewsChannel::query()->updateOrCreate(['name' => self::NAME], ['error' => mb_substr($e->getMessage(), 0, 250)])->touch();

            return ['posts' => $posts, 'stories' => $stories, 'error' => $e->getMessage()];
        }

        return ['posts' => $posts, 'stories' => $stories, 'error' => null];
    }

    /**
     * @param  list<Pointer>  $posts
     * @return list<Story>
     */
    private function told(array $posts): array
    {
        $ours = [];
        foreach (array_diff(NewsSync::channels(), [PostReader::SANA, ...PostReader::OUTAGES_ONLY]) as $channel) {
            $ours[strtolower($channel)] = $channel;
        }
        $told = [];
        foreach ($posts as $post) {
            $channel = $ours[strtolower($post['channel'])] ?? null;
            if ($channel === null || ! rescue(fn (): bool => $this->reader->adds($channel, $post['text'], $post['hint']), false)) {
                continue;
            }
            $official = $this->official($channel, $post['post']);
            if ($official !== null) {
                $told[] = rescue(fn (): ?array => $this->story($channel, $official, $post['hint']));
            }
        }

        return array_values(array_filter($told));
    }

    /**
     * @param  array{id: int, told_at: \Carbon\CarbonImmutable, text: string}  $post
     * @param  Hint  $hint
     * @return Story|null
     */
    private function story(string $channel, array $post, array $hint): ?array
    {
        $reading = $this->reader->read($channel, $post['text'], $hint);

        return $reading ? StoryBook::story($reading, "https://t.me/{$channel}/{$post['id']}", $post['told_at']->setTimezone(NewsStories::TIMEZONE)->startOfMinute()->toIso8601String(), '') : null;
    }

    /**
     * The post as it stands on the channel now; null when it was taken down.
     *
     * @return array{id: int, told_at: CarbonImmutable, text: string, address: string|null}|null
     */
    private function official(string $channel, int $id): ?array
    {
        Sleep::for(1)->second();   // politely: one page a second
        try {
            return array_find($this->page->after($channel, $id - 1), fn (array $post): bool => $post['id'] === $id);
        } catch (RuntimeException $e) {
            // a channel that is down is asked again next time; one that has not answered us for a day holds up nothing
            if (NewsChannel::query()->where('name', $channel)->where('read_at', '>', now()->subDay())->exists()) {
                throw $e;
            }
            report($e);

            return null;
        }
    }
}
