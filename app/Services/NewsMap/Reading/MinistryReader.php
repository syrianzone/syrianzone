<?php

namespace App\Services\NewsMap\Reading;

/**
 * Reads a ministry's post. When it names one governorate, it is read as that
 * governorate's own; otherwise by the main reader, and only with the second
 * opinion.
 *
 * @phpstan-type Reading array<string, mixed>
 */
final class MinistryReader
{
    public function __construct(private readonly Towns $towns, private readonly SanaReader $reader, private readonly GovernorateReader $governorates) {}

    /** @return Reading */
    public function read(string $text): array
    {
        // «المفوضية السامية» is an agency of the United Nations, not the village السامية
        $text = Rx::sub('(المفوضية) السامية', '\1', $text);
        [$title, $body] = ChannelPost::headline($text);
        if ($title === '') {
            return ['kind' => 'skip', 'why' => 'no words', 'title' => ''];
        }
        $words = Arabic::norm($title);
        $talks = Rx::has(Rx::ar(Words::of('ministries.minister')), $words) && Rx::has(Rx::ar(Words::of('ministries.follows')), $words);
        if ($talks || Rx::has(Rx::ar(Words::of('ministries.statement')), $words) || Rx::has(Rx::ar(Words::of('ministries.nothing new')), $words)) {
            return ['kind' => 'skip', 'why' => 'nothing changed', 'title' => $title];
        }
        $reading = [...$this->placed($text, $title, $body), 'title' => $title];
        // a water main under a road is water, not a road
        if (($reading['thing'] ?? null) === 'road' && Rx::has(Rx::ar(Words::of('ministries.water main')), $words) && Rx::has(Rx::ar('(?<!\w)(?:مياه|المياه)(?!\w)'), $words)) {
            $reading['thing'] = 'water';
        }

        return $reading;
    }

    /** @return Reading */
    private function placed(string $text, string $title, string $body): array
    {
        $named = $this->named($title, $body);
        if (count($named) === 1) {
            return $this->governorates->read($text, $named[0]);
        }
        $reading = $this->reader->read($title, mb_substr($body, 0, 520));
        $sure = ! GovernorateReader::isDrawn($reading) || $this->governorates->isAgreed($text, [...$reading, 'title' => $title]);

        return $sure ? $reading : [...$reading, 'kind' => 'look', 'why' => GovernorateReader::DISAGREE, 'was' => $reading['kind']];
    }

    /** @return list<string> The governorates a post names, or that its towns are in */
    private function named(string $title, string $body): array
    {
        foreach ([$title, mb_substr($body, 0, 260)] as $text) {
            if ($found = $this->towns->governoratesIn(Arabic::words($text))) {
                return $found;
            }
        }

        return array_values(array_unique($this->reader->read($title, mb_substr($body, 0, 520))['gov'] ?? []));
    }
}
