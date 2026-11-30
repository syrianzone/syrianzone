<?php

namespace App\Services\Answers;

use App\Exceptions\UpstreamUnavailable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * The newest questions on the Apache Answer instance at answers.syrian.zone,
 * normalized to the handful of fields the widget renders, so an upstream shape
 * change cannot reach the client verbatim.
 */
class AnswersService
{
    private const TTL = 300;

    /**
     * @return list<array{id: string, title: string, url: string, tags: list<string>, answer_count: int, created_at: int}>
     *
     * @throws UpstreamUnavailable when the instance fails or answers no list
     *                             (never cached)
     */
    public function newest(int $limit): array
    {
        $key = "answers:v2:{$limit}";
        $cached = Cache::get($key);
        if (is_array($cached)) {
            return $cached;
        }

        $base = rtrim((string) config('services.answers.url'), '/');

        try {
            $response = Http::timeout(5)->get("{$base}/answer/api/v1/question/page", [
                'page' => 1,
                'page_size' => $limit,
                'order' => 'newest',
            ]);
        } catch (\Throwable $e) {
            throw new UpstreamUnavailable('answers', previous: $e);
        }

        // Upstream answers 200 with a `code` in the body, so an HTTP 200 is not
        // enough on its own to call this a success.
        $list = $response->successful() && $response->json('code') === 200 ? $response->json('data.list') : null;
        if (! is_array($list)) {
            throw new UpstreamUnavailable('answers');
        }

        $items = [];
        foreach ($list as $question) {
            if (is_array($question)) {
                $items[] = $this->normalize($question, $base);
            }
        }

        Cache::put($key, $items, self::TTL);

        return $items;
    }

    /**
     * @param  array<string, mixed>  $q
     * @return array{id: string, title: string, url: string, tags: list<string>, answer_count: int, created_at: int}
     */
    private function normalize(array $q, string $base): array
    {
        $id = (string) ($q['id'] ?? '');

        $tags = [];
        foreach (is_array($q['tags'] ?? null) ? $q['tags'] : [] as $tag) {
            $name = is_array($tag) ? (string) ($tag['display_name'] ?? $tag['slug_name'] ?? '') : '';
            if ($name !== '') {
                $tags[] = $name;
            }
        }

        return [
            'id' => $id,
            'title' => (string) ($q['title'] ?? ''),
            // `/questions/{id}` is the canonical permalink and resolves on its
            // own. The upstream `url_title` is the literal placeholder "topic"
            // on every row, so it is deliberately not used to build a slug.
            'url' => "{$base}/questions/{$id}",
            'tags' => $tags,
            'answer_count' => (int) ($q['answer_count'] ?? 0),
            'created_at' => (int) ($q['created_at'] ?? 0),
        ];
    }
}
