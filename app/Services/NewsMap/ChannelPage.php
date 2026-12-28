<?php

namespace App\Services\NewsMap;

use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Reads the public web page of an official Telegram channel, forward from a post. */
class ChannelPage
{
    /** A post with neither words nor one of these has a shape we do not know. */
    private const WITHOUT_WORDS = '/tgme_widget_message_(?:photo|video|roundvideo|document|voice|audio|sticker|poll|location|contact|game|grouped)|message_media_not_supported|service_message/';

    /** This many of them on a page: the page changed. */
    private const TOO_MANY = 3;

    /** What Telegram writes when a channel has nothing newer. */
    private const NOTHING_NEWER = 'tme_no_messages_found';

    /**
     * The next posts after one, the oldest first; without one, the newest.
     * A page that changed shape throws: it must never look like a quiet day.
     *
     * @return list<array{id: int, told_at: CarbonImmutable, text: string, address: string|null}>
     */
    public function after(string $channel, ?int $post): array
    {
        $html = $this->open($channel, $post);
        $posts = [];
        $unknown = 0;
        foreach (array_slice(explode('<div class="tgme_widget_message_wrap', $html), 1) as $block) {
            if (! preg_match('/data-post="\w+\/(\d+)"/', $block, $id) || ! preg_match('/<time datetime="([^"]+)"/', $block, $time)) {
                continue;
            }
            // a quoted post comes first with its own class; js-message_text is the post's own
            $text = preg_match('/js-message_text"[^>]*>(.*?)<\/div>/s', $block, $found) ? $found[1] : '';
            $unknown += $found === [] && ! preg_match(self::WITHOUT_WORDS, $block) ? 1 : 0;
            $posts[] = [
                'id' => (int) $id[1],
                'told_at' => CarbonImmutable::parse($time[1]),
                'text' => mb_scrub(html_entity_decode((string) preg_replace('/<[^>]+>/', '', (string) preg_replace('/<br\s*\/?>/', "\n", $text)), ENT_QUOTES | ENT_HTML5)),
                'address' => preg_match('/href="https?:\/\/(sana\.sy\/[\w\-\/]+\/\d+)\/?"/', $text, $address) ? "https://{$address[1]}/" : null,
            ];
        }
        if ($unknown >= self::TOO_MANY) {
            throw new RuntimeException("{$unknown} posts have no words we can find");
        }
        if ($unknown > 0) {
            report(new RuntimeException("t.me/{$channel}: a post after {$post} has no words we can find"));
        }
        if ($posts === [] && ! str_contains($html, self::NOTHING_NEWER)) {
            throw new RuntimeException('the page has no posts');
        }

        return array_values(array_filter($posts, fn (array $one): bool => $post === null || $one['id'] > $post));
    }

    private function open(string $channel, ?int $post): string
    {
        try {
            $response = Http::timeout(20)->withoutRedirecting()
                ->withUserAgent('Mozilla/5.0 (compatible; +'.config('app.url').')')
                ->get("https://t.me/s/{$channel}", $post === null ? [] : ['after' => $post]);
        } catch (ConnectionException $e) {
            throw new RuntimeException('no answer', previous: $e);
        }
        if ($response->status() !== 200) {
            throw new RuntimeException("HTTP {$response->status()}");
        }

        return $response->body();
    }
}
