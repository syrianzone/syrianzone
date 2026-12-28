<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\GovernorateReader;
use App\Services\NewsMap\Reading\NoticeReader;
use App\Services\NewsMap\Reading\Rx;
use App\Support\Facts;

/**
 * Takes what new posts tell into the stories that are told already. A story
 * changes only when a new post joins it, so what an editor corrected stays.
 *
 * @phpstan-type Place array{name: string, governorate?: string, country?: string, at: list<float>}
 * @phpstan-type Step array{link: string, told_at: string, state: string, title: string}
 * @phpstan-type Story array{
 *     row: int|null, link: string, told_at: string, title: string, short: string|null, reach: string, thing: string, state: string,
 *     number: array{value: float, unit: string}|null, places: list<Place>, audience: string|null, abroad: list<Place>, steps: list<Step>,
 *     follows: string|null, total: array{what: string, count: int}|null, road: array<string, mixed>|null, detour: array<string, mixed>|null,
 *     ends: list<string>|null, outage: bool, notice: bool, site: bool,
 * }
 */
final class StoryBook
{
    /** What the readers say => what the page says. */
    private const STATES = ['begin' => 'started', 'open' => 'open', 'tell' => 'announced', 'need' => 'needed', 'stop' => 'stopped', 'warn' => 'warning', 'move' => 'moved'];

    private const REACHES = ['town' => 'town', 'city' => 'city', 'gov' => 'governorate', 'country' => 'country'];

    /** Rural Damascus has no city of its own name. */
    private const RURAL_DAMASCUS = [36.62, 33.7];

    /** Days within which the same headline is the same post. */
    private const AGAIN = 7;

    private const LONGEST_TITLE = 330;

    private const LONGEST_SHORT = 170;

    /** @var array<int, Story> The stories, the newest first */
    private array $told = [];

    /** @var array<int, true> */
    private array $changed = [];

    /** @var array<int, int> Rows whose news another story tells now => the key of that story */
    private array $gone = [];

    public function __construct(
        private readonly Joiner $joiner,
        private readonly NoticeJoiner $notices,
        private readonly NoticeReader $noticeReader,
        private readonly Mender $mender,
        private readonly Twins $twins,
    ) {}

    /** @param list<Story> $told */
    public function open(array $told): void
    {
        [$this->told, $this->changed, $this->gone] = [$told, [], []];
        $this->sort();
    }

    /** @param list<Story> $news What new posts tell */
    public function add(array $news): void
    {
        // the stories on the map first: an announcement of the same news joins them
        usort($news, fn (array $a, array $b): int => [$a['notice'], $a['told_at']] <=> [$b['notice'], $b['told_at']]);
        foreach ($news as $new) {
            if (! self::isSilentDay($new) && ! $this->isTold($new)) {
                $this->take($new);
            }
        }
    }

    /** @return list<Story> */
    public function changed(): array
    {
        return array_values(array_intersect_key($this->told, $this->changed));
    }

    /** @return array<int, int> Rows whose news another row tells now => that row */
    public function gone(): array
    {
        return array_map(fn (int $key): int => (int) $this->told[$key]['row'], $this->gone);
    }

    /** @return list<Story> */
    public function told(): array
    {
        return array_values($this->told);
    }

    /**
     * What a reading tells, as a story of one post. Null when it is not drawn.
     *
     * @param  array<string, mixed>  $reading
     * @return Story|null
     */
    public static function story(array $reading, string $link, string $toldAt, string $title): ?array
    {
        $notice = isset($reading['note']);
        $places = array_map(self::place(...), $reading['kind'] === 'gov' ? $reading['places'] : array_slice($reading['places'] ?? [], 0, 6));
        if (! $notice && (! GovernorateReader::isDrawn($reading) || $places === [])) {
            return null;
        }
        $far = array_map(fn (array $place): array => ['name' => $place[0], 'country' => $place[1], 'at' => $place[2]], $reading['far'] ?? []);

        return [
            'row' => null, 'link' => $link, 'told_at' => $toldAt, 'title' => $reading['title'] ?? $title, 'short' => $reading['s'] ?? null,
            'reach' => $far ? 'abroad' : self::REACHES[$reading['kind']], 'thing' => $reading['thing'], 'state' => self::STATES[$reading['act']],
            'number' => $reading['num'] ? ['value' => (float) $reading['num'][0], 'unit' => $reading['num'][1]] : null, 'places' => $far ?: $places,
            'audience' => $reading['who'] ?? null, 'abroad' => [], 'steps' => [], 'follows' => null, 'total' => null, 'road' => null, 'detour' => null,
            'ends' => isset($reading['road']) ? array_column($reading['road'], 'name') : null, 'outage' => isset($reading['out']), 'notice' => $notice,
            'site' => array_any($reading['places'] ?? [], fn (array $place): bool => str_starts_with($place['id'] ?? '', 'x')),
        ];
    }

    /**
     * @param  array{name: string, gov: string, at?: list<float>|null}  $place
     * @return Place
     */
    public static function place(array $place): array
    {
        return ['name' => $place['name'], 'governorate' => $place['gov'], 'at' => array_map(fn (float $x): float => round($x, 5), $place['at'] ?? self::RURAL_DAMASCUS)];
    }

    /** @param Story $story @return non-empty-list<Step> The posts that told it, the story's own link last */
    public static function steps(array $story): array
    {
        return $story['steps'] ?: [self::step($story)];
    }

    /** @param Story $story @return Step */
    public static function step(array $story): array
    {
        return ['link' => $story['link'], 'told_at' => $story['told_at'], 'state' => $story['state'], 'title' => $story['title']];
    }

    /**
     * @param  list<Step>  $steps
     * @return list<Step>
     */
    public static function byTime(array $steps): array
    {
        usort($steps, fn (array $a, array $b): int => $a['told_at'] <=> $b['told_at']);

        return $steps;
    }

    /** SANA's posts carry the address of its own site. */
    public static function channel(string $link): string
    {
        return Rx::find('t\.me/(\w+)/', $link)?->group(1) ?? 'sana_gov';
    }

    /** Whole days from one time to a later one. */
    public static function days(string $from, string $to): int
    {
        return (int) floor(abs(strtotime($to) - strtotime($from)) / 86400);
    }

    /**
     * The post itself, or the same headline posted again on its channel that
     * week. An announcement still joins the story of its own post on the map.
     *
     * @param  Story  $new
     */
    private function isTold(array $new): bool
    {
        $title = Arabic::norm($new['title']);

        $told = $new['notice'] ? array_filter($this->told, fn (array $story): bool => $story['notice']) : $this->told;

        return array_any($told, fn (array $story): bool => array_any(self::steps($story), fn (array $step): bool => $step['link'] === $new['link']
            || Arabic::norm($step['title']) === $title && self::channel($step['link']) === self::channel($new['link']) && self::days($step['told_at'], $new['told_at']) <= self::AGAIN));
    }

    /**
     * Days of killing: 'the market is open again' next to that would be a lie
     * by silence, so the map says nothing there.
     *
     * @param  Story  $story
     */
    private static function isSilentDay(array $story): bool
    {
        $day = substr($story['told_at'], 0, 10);

        return array_any(Facts::json('news-map')['silent_days'], fn (array $silent): bool => $silent['from'] <= $day && $day <= $silent['to']
            && array_intersect($silent['governorates'], array_column($story['places'], 'governorate')) !== []);
    }

    /** @param Story $new */
    private function take(array $new): void
    {
        $key = $new['notice'] ? $this->notices->find($new, $this->told) : $this->joiner->find($new, $this->told);
        $old = $key === null ? null : $this->told[$key];
        $story = match (true) {
            $old === null => $new,
            $new['notice'] => $this->notices->join($old, $new),
            default => Joiner::join($old, $new),
        };
        $story = $this->finished($story, $old);
        if ($story === null) {
            return;   // the new words are not ours to draw: what was told stays as it was
        }
        $this->put($key, $story, $old['link'] ?? null);
    }

    /**
     * @param  Story  $story
     * @param  Story|null  $old
     * @return Story|null
     */
    private function finished(array $story, ?array $old): ?array
    {
        if ($old !== null && $old['title'] === $story['title'] && $old['state'] === $story['state']) {
            return $story;
        }
        $story['detour'] = $story['state'] === 'stopped' ? $story['detour'] : null;   // the way around ends with the closure
        if ($story['thing'] === 'gate') {
            $story['thing'] = match (true) {
                Rx::has('مرف[أا]|ميناء', $story['title']) || str_starts_with($story['places'][0]['name'] ?? '', 'مرف') => 'port',
                Rx::has('منفذ|معبر|منافذ|معابر', $story['title']) => 'cross',
                default => 'gate',
            };
        }
        if (! $story['notice'] && $story['thing'] === 'gate' && $story['state'] !== 'needed' && ! Flights::isAid($story['title'])) {
            $far = array_map(fn (array $place): array => ['name' => $place[0], 'country' => $place[1], 'at' => $place[2]], $this->noticeReader->abroad($story['title']));
            $story['abroad'] = $far ?: $story['abroad'];
        }
        $names = $story['reach'] === 'governorate' ? [] : array_column($story['places'], 'name');
        $short = $story['short'] ?? ShortTitle::of($story['title'], $names, str_contains($story['link'], 'Gov1/'));
        $story['short'] = $short === $story['title'] ? null : self::upTo($short, self::LONGEST_SHORT);
        $story['title'] = self::upTo($story['title'], self::LONGEST_TITLE);

        return Twins::isSpeech($story['title']) ? null : $this->mender->mend($story);
    }

    /** @param Story $story */
    private function put(?int $key, array $story, ?string $was): void
    {
        $twin = array_find_key($this->told, fn (array $other, int $at): bool => $at !== $key && self::days($other['told_at'], $story['told_at']) <= Twins::DAYS && $this->twins->areOne($story, $other));
        if ($twin !== null) {
            $other = $this->told[$twin];
            $key ??= $this->newKey();
            $this->moveGone($twin, $key);
            if ($other['row'] !== null && $story['row'] !== null) {
                $this->gone[$story['row']] = $key;
            }
            $story = [...Twins::merge($story, $other), 'row' => $other['row'] ?? $story['row']];
            $this->rename($other['link'], $story['link']);
            unset($this->told[$twin], $this->changed[$twin]);
        }
        if ($was !== null) {
            $this->rename($was, $story['link']);
        }
        if (in_array($story['follows'], array_column(self::steps($story), 'link'), true)) {
            $story['follows'] = null;   // it took in the story it followed
        }
        $key ??= $this->newKey();
        $this->told[$key] = $story;
        $this->changed[$key] = true;
        if (! $story['notice'] && in_array($story['thing'], ['gate', 'school', 'uni'], true)) {
            $this->takeInNotices($key);
        }
        $this->sort();
    }

    /** An announcement read earlier that this story tells too. */
    private function takeInNotices(int $key): void
    {
        foreach ($this->told as $at => $notice) {
            if ($notice['notice'] && $at !== $key && $this->notices->tellsIt($this->told[$key], $notice)) {
                $this->told[$key] = NoticeJoiner::attach($this->told[$key], $notice);
                $this->rename($notice['link'], $this->told[$key]['link']);
                $this->moveGone($at, $key);
                if ($notice['row'] !== null && $this->told[$key]['row'] === null) {
                    $this->told[$key]['row'] = $notice['row'];
                } elseif ($notice['row'] !== null) {
                    $this->gone[$notice['row']] = $key;
                }
                unset($this->told[$at], $this->changed[$at]);
            }
        }
    }

    private function newKey(): int
    {
        return $this->told === [] ? 0 : max(array_keys($this->told)) + 1;
    }

    private function moveGone(int $from, int $to): void
    {
        $this->gone = array_map(fn (int $key): int => $key === $from ? $to : $key, $this->gone);
    }

    /** A story that followed the old link follows the new one. */
    private function rename(string $from, string $to): void
    {
        if ($from === $to) {
            return;
        }
        foreach ($this->told as $key => $story) {
            if ($story['follows'] === $from) {
                $this->told[$key]['follows'] = $story['link'] === $to ? null : $to;
                $this->changed[$key] = true;
            }
        }
    }

    private function sort(): void
    {
        uasort($this->told, fn (array $a, array $b): int => [$b['told_at'], $b['link']] <=> [$a['told_at'], $a['link']]);
    }

    /** The channel's own words up to the end of a thought. */
    private static function upTo(string $text, int $most): string
    {
        if (mb_strlen($text) <= $most) {
            return $text;
        }
        $kept = mb_substr($text, 0, $most);
        foreach (['. ', '، ', ' '] as $end) {
            $at = mb_strrpos($kept, $end);
            if ($at !== false && $at >= intdiv($most, 3)) {
                return Rx::strip(mb_substr($kept, 0, $at), ' ،.').'…';
            }
        }

        return $kept.'…';
    }
}
