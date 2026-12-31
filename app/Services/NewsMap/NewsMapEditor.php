<?php

namespace App\Services\NewsMap;

use App\Models\NewsChannel;
use App\Models\NewsStory;
use App\Services\Edge\CloudflareEdgePurge;

/** What an editor sees and does on /admin/news-map. */
final class NewsMapEditor
{
    private const PER_PAGE = 50;

    /** @return array{stories: list<array{id: int, link: string, told_at: string, title: string, places: list<string>, hidden: bool}>, pages: array{page: int, last: int, total: int}} */
    public function find(string $words, bool $hiddenOnly): array
    {
        $like = '%'.addcslashes($words, '%_\\').'%';
        $stories = NewsStory::query()
            ->when($words !== '', fn ($query) => $query->where(fn ($found) => $found
                ->whereAny(['title', 'link'], 'like', $like)
                // the links of its steps stand in `details`, with or without a backslash before each «/»
                ->when(str_contains($words, '/'), fn ($found) => $found->orWhere('details', 'like', str_replace('/', '%/', $like).'"%'))))
            ->when($hiddenOnly, fn ($query) => $query->whereNotNull('hidden_at'))
            ->orderByDesc('told_at')->orderByDesc('id')->paginate(self::PER_PAGE);

        return [
            'stories' => array_values(array_map(fn (NewsStory $story): array => [
                'id' => $story->id,
                'link' => $story->link,
                'told_at' => $story->told_at->setTimezone(NewsStories::TIMEZONE)->toIso8601String(),
                'title' => $story->title,
                'places' => array_column($story->details['places'] ?? $story->details['abroad'] ?? [], 'name'),
                'hidden' => $story->hidden_at !== null,
            ], $stories->items())),
            'pages' => ['page' => $stories->currentPage(), 'last' => $stories->lastPage(), 'total' => $stories->total()],
        ];
    }

    /** @return list<array{name: string, error: string}> The channels whose last reading failed */
    public function failing(): array
    {
        return NewsChannel::query()->whereNotNull('error')->orderBy('name')->get(['name', 'error'])->toArray();
    }

    /** Takes a story off the page, or puts it back; says how it stands after. */
    public function hide(NewsStory $story, bool $hidden): bool
    {
        $story->update(['hidden_at' => $hidden ? $story->hidden_at ?? now() : null]);
        CloudflareEdgePurge::purgePaths(['/news-map', '/api/v1/news-stories']);

        return $story->hidden_at !== null;
    }
}
