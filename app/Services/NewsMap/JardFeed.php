<?php

namespace App\Services\NewsMap;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Jard's feed of civic posts from official channels: a plain headline, the
 * places a post names, and its subject. It points at posts; what the map shows
 * is read from the channel itself.
 *
 * @phpstan-import-type Hint from Reading\HintedReader
 *
 * @phpstan-type Pointer array{id: int, channel: string, post: int, text: string, hint: Hint}
 */
class JardFeed
{
    private const URL = 'https://jard.chat/api/v1/feeds/civic-updates';

    /** «مشاريع وإعمار» */
    private const WORKS = '04';

    private const MOST = 50;

    public function isOn(): bool
    {
        return (string) config('services.jard.key') !== '';
    }

    /**
     * The next posts after a number, in the order Jard took them in. Its
     * numbers never change; its times can be hours off, so they are not used.
     *
     * @return array{posts: list<Pointer>, last: int, more: bool}
     */
    public function after(int $last): array
    {
        $answer = $this->ask(['after_id' => $last, 'limit' => self::MOST]);

        return [
            'posts' => array_values(array_filter(array_map(self::pointer(...), $answer['data']))),
            'last' => max([$last, ...array_map(intval(...), array_column($answer['data'], 'id'))]),
            'more' => (bool) ($answer['meta']['has_more'] ?? false) && $answer['data'] !== [],
        ];
    }

    /** The newest number, where a first reading begins. */
    public function newest(): int
    {
        return (int) ($this->ask(['limit' => 1])['data'][0]['id'] ?? throw new RuntimeException('Jard: an answer without posts'));
    }

    /**
     * @param  array<string, int>  $query
     * @return array{data: list<array<string, mixed>>, meta?: array<string, mixed>}
     */
    private function ask(array $query): array
    {
        try {
            $response = Http::timeout(30)->acceptJson()->withToken((string) config('services.jard.key'))->get(self::URL, $query);
        } catch (ConnectionException $e) {
            throw new RuntimeException('Jard does not answer', previous: $e);
        }
        if (! $response->successful()) {
            throw new RuntimeException('Jard: HTTP '.$response->status());
        }
        $answer = $response->json();
        if (! is_array($answer) || ! is_array($answer['data'] ?? null)) {
            throw new RuntimeException('Jard: an answer without posts');
        }

        return $answer;
    }

    /**
     * @param  array<string, mixed>  $post
     * @return Pointer|null
     */
    private static function pointer(array $post): ?array
    {
        if (! preg_match('~^https://t\.me/(\w+)/(\d+)$~', (string) ($post['telegram_url'] ?? ''), $at) || ! is_string($post['title'] ?? null)) {
            return null;
        }
        $names = fn (string $key): array => array_values(array_filter((array) ($post[$key] ?? []), is_string(...)));

        return [
            'id' => (int) $post['id'], 'channel' => $at[1], 'post' => (int) $at[2], 'text' => str_replace(['**', '__'], '', (string) ($post['content'] ?? '')),
            'hint' => ['headline' => $post['title'], 'places' => $names('cities_and_zones'), 'governorates' => $names('governorates'), 'works' => ($post['category'] ?? null) === self::WORKS],
        ];
    }
}
