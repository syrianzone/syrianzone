<?php

namespace App\Services\NewsMap;

use App\Services\NewsMap\Reading\Channels;
use App\Services\NewsMap\Reading\GovernorateReader;
use App\Services\NewsMap\Reading\MinistryReader;
use App\Services\NewsMap\Reading\NoticeReader;
use App\Services\NewsMap\Reading\OutageReader;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\SanaReader;
use App\Services\NewsMap\Telling\StoryBook;
use Carbon\CarbonImmutable;

/**
 * What one post of an official channel tells, by the reader that knows the
 * channel.
 *
 * @phpstan-import-type Story from StoryBook
 */
final class PostReader
{
    public const SANA = 'sana_gov';

    /** State television, countrywide: only its news of services that stopped or came back is read. */
    public const OUTAGES_ONLY = ['AlekhbariahSY'];

    private const TOO_SHORT = 20;

    public function __construct(
        private readonly SanaReader $sana,
        private readonly GovernorateReader $governorates,
        private readonly MinistryReader $ministries,
        private readonly OutageReader $outages,
        private readonly NoticeReader $notices,
    ) {}

    /**
     * @param  array{id: int, told_at: CarbonImmutable, text: string, address: string|null}  $post
     * @return list<Story> At most two: what changed at a place, and what it announces
     */
    public function read(string $channel, array $post): array
    {
        $link = "https://t.me/{$channel}/{$post['id']}";
        $title = '';
        if ($channel === self::SANA) {
            [$title, $rest] = self::headlineOfSana($post['text']);
            $link = $post['address'] ?? $link;
            $text = "{$title}\n{$rest}";
            $readings = $title === '' ? [] : [$this->outages->read($text) ?? $this->sana->read($title, $rest), $this->notices->read($text)];
        } else {
            $readings = mb_strlen($post['text']) < self::TOO_SHORT ? [] : $this->readChannel($channel, $post['text']);
        }
        $toldAt = $post['told_at']->setTimezone(NewsStories::TIMEZONE)->startOfMinute()->toIso8601String();

        return array_values(array_filter(array_map(fn (?array $reading): ?array => $reading === null ? null : StoryBook::story($reading, $link, $toldAt, $title), $readings)));
    }

    /** @return list<array<string, mixed>|null> */
    private function readChannel(string $channel, string $text): array
    {
        if (in_array($channel, self::OUTAGES_ONLY, true)) {
            return [$this->outages->read($text)];
        }
        $governorate = Channels::GOVERNORATES[$channel] ?? null;
        if ($governorate === null) {
            return [$this->ministries->read($text), $this->notices->newDate($text)];
        }

        return [$this->outages->read($text, $governorate) ?? $this->governorates->read($text, $governorate), $this->notices->read($text, $governorate)];
    }

    /** @return array{0: string, 1: string} SANA's headline, and the rest without its tags and addresses */
    private static function headlineOfSana(string $text): array
    {
        $lines = [];
        foreach (explode("\n", str_replace(["\u{200f}", "\u{a0}"], ['', ' '], $text)) as $line) {
            $line = Rx::strip($line);
            if ($line !== '' && ! Rx::starts('#|ـ{3}|تابعونا|التفاصيل|https?:|sana\.sy', $line)) {
                $lines[] = Rx::sub('\s+', ' ', $line);
            }
        }

        return [Rx::sub('^\W+|[.\s]+$', '', $lines[0] ?? ''), implode(' ', array_slice($lines, 1))];
    }
}
