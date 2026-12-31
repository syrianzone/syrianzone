<?php

namespace Database\Seeders;

use App\Models\NewsChannel;
use App\Models\NewsStory;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Loads the first stories of the news map, and how far each channel was read,
 * from resources/data/news-stories.json. Writes are upserts by link.
 * datasets:seed-once runs it once per installation.
 */
class NewsStorySeeder extends Seeder
{
    private const COLUMNS = ['link', 'told_at', 'title', 'short', 'reach', 'thing', 'state'];

    public function run(): void
    {
        // Read here and not through Facts, which would keep three megabytes in memory.
        $file = json_decode((string) file_get_contents(resource_path('data/news-stories.json')), true, flags: JSON_THROW_ON_ERROR);

        // All or nothing: the reader starts only when the channels are here, and goes on from these stories.
        DB::transaction(function () use ($file): void {
            foreach (array_chunk($file['stories'], 500) as $stories) {
                NewsStory::query()->upsert(array_map(fn (array $story): array => [
                    'link' => $story['link'],
                    'told_at' => CarbonImmutable::parse($story['told_at'])->utc()->toDateTimeString(),
                    'title' => $story['title'],
                    'short' => $story['short'] ?? null,
                    'reach' => $story['reach'],
                    'thing' => $story['thing'],
                    'state' => $story['state'],
                    'details' => json_encode(array_diff_key($story, array_flip(self::COLUMNS)), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                ], $stories), ['link']);
            }

            // Where the reader goes on; a channel it has read since keeps its place.
            foreach ($file['read'] as $channel => $post) {
                NewsChannel::query()->firstOrCreate(['name' => $channel], ['last_post' => $post]);
            }
        });
    }
}
