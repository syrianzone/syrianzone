<?php

namespace App\Services\NewsMap\Reading;

/**
 * Reads one kind of news the other readers leave out: electricity, water or
 * phones that stopped for people, or came back. Rules only.
 *
 * @phpstan-type Reading array<string, mixed>
 */
final class OutageReader
{
    private const SERVICES = ['phone', 'light', 'water'];

    /** A word before a quarter's name that says it is a place. */
    private const BEFORE_A_QUARTER = ['حي', 'حيي', 'احياء', 'منطقه', 'بمنطقه', 'منطقتي', 'مناطق', 'بحي', 'في', 'عن', 'مركز'];

    /** @var list<array{name: string, gov: string, at: list<float>, words: list<string>}> */
    private array $quarters;

    public function __construct(private readonly Towns $towns)
    {
        $this->quarters = array_map(fn (array $quarter): array => [...$quarter, 'words' => Arabic::words($quarter['name'])], Words::list('quarters'));
    }

    /**
     * @param  string|null  $governorate  The governorate whose own channel tells it; null for a countrywide one
     * @return Reading|null
     */
    public function read(string $text, ?string $governorate = null): ?array
    {
        $sentences = Sentences::of($text);
        $all = implode(' ', $sentences);
        if ($sentences === [] || Rx::has(Rx::ar(Words::of('outages.war')), mb_substr($all, 0, 480))) {
            return null;
        }
        // a countrywide source also tells of other countries
        if (! $governorate && $this->towns->governoratesIn(Arabic::words($all)) === [] && ! Rx::has(Rx::ar(Words::of('outages.in Syria')), $all)) {
            return null;
        }
        $reading = $this->ended($sentences[0], $governorate) ?? $this->stopped($sentences, $governorate);

        return $reading === null ? null : [
            ...$reading, 'title' => Sentences::own($text, $reading['title']), 's' => Sentences::own($text, $reading['s']),
            'gov' => array_values(array_unique(array_column($reading['places'], 'gov'))), 'out' => 1,
        ];
    }

    private static function loss(): string
    {
        $service = Words::of('outages.service');

        return Rx::ar('(?<!\w)(?:و|ل|ب)?(?:(?:ال)?انقطاع(?: (?:عام|كامل|موقت|جزيي|طاري|مفاجي|تام))?(?: (?:في|ل))? ?(?:ال|لل)?(?:خدمه(?!\w)|'.$service.')|انقطعت? (?:ال)?'.$service.'|خروج(?: [^\s.،]+){1,9}? (?:من|عن) (?:ال)?خدمه|توقف(?:ت)? (?:\w+ ){0,2}(?:ال)?ضخ|تعطل \w+ (?:ال)?خطوط (?:ال)?هاتفيه)');
    }

    /** @return Reading|null A service that is back */
    private function ended(string $s, ?string $governorate): ?array
    {
        $back = Rx::ar('^\W*(?:عاجل\W+)?(?:عوده|عادت?|اعاده|استعاده|استيناف|الانتهاء من اصلاح|تم اصلاح|اصلاح)(?: [^\s.،]+){0,4}? (?:ال)?(?:'.Words::of('outages.service').'|عطل|كبل|كابل)');
        if (! Rx::has($back, $s) || ! Rx::has(Rx::ar(Words::of('outages.repaired')), $s) || Rx::has(Rx::ar(Words::of('outages.long ago')), $s) || Rx::has(Rx::ar(Words::of('outages.something else')), $s)) {
            return null;
        }
        $head = Rx::split(Rx::ar(Words::of('outages.after')), $s)[0];
        $thing = self::service($head, $s);
        $at = $this->placesIn($head, $governorate) ?? ($governorate ? ['gov', [$this->towns->governorate($governorate)]] : null);

        return $thing && $at ? ['kind' => $at[0], 'thing' => $thing, 'act' => 'open', 'num' => null, 'places' => $at[1], 'title' => $s, 's' => mb_strlen($s) <= 90 ? $s : $head] : null;
    }

    /**
     * @param  non-empty-list<string>  $sentences
     * @return Reading|null A service people lost
     */
    private function stopped(array $sentences, ?string $governorate): ?array
    {
        $works = Rx::ar(Words::of('outages.works'));
        if (Rx::has($works, Rx::sub('^[^:]{4,90}:\s*', '', $sentences[0]))) {
            return null;
        }
        foreach (array_slice($sentences, 0, 4) as $s) {
            $told = Rx::starts('([^:]{4,110}):\s*(.+)', $s);
            $s = $told && ! Rx::has(self::loss(), (string) $told->group(1)) ? (string) $told->group(2) : $s;
            $lost = Rx::has($works, $s) || Rx::has(Rx::ar(Words::of('outages.something else')), $s) ? null : self::lasting($s);
            // an official who speaks about it: only a plain announcement counts
            if ($lost && ! (Rx::has(Rx::ar(Words::of('outages.officials')), $sentences[0]) && mb_strlen(substr($s, 0, $lost->start)) > 3)) {
                return $this->told($s, $lost, $sentences, $governorate);
            }
        }

        return null;
    }

    /**
     * @param  non-empty-list<string>  $sentences
     * @return Reading|null
     */
    private function told(string $s, Found $lost, array $sentences, ?string $governorate): ?array
    {
        $wide = Rx::ar('(?:كامل|كافه|عموم) (?:ال)?منطقه');
        $from = Rx::ar(Words::of('outages.between'));
        $before = substr($s, 0, $lost->start);
        $loss = Rx::strip($lost->text.Rx::split(Rx::ar(Words::of('outages.cause')), substr($s, $lost->end), 2)[0], ' ،,');
        $loss = Rx::sub(Rx::ar(Words::of('outages.small word first')), '', $loss);
        $thing = self::service($loss, $s, $sentences[0]);
        $itself = ! Rx::has($from, $before) && ! Rx::has($wide, $loss);
        $at = $this->placesIn($loss, $governorate) ?? ($itself ? $this->placesIn($before, $governorate) : null);
        // 'the Zabadani area.. out of service in the governorate'
        if ($at && $at[0] === 'gov' && $governorate && $itself && array_column($at[1], 'gov') === [$governorate]) {
            $nearer = $this->placesIn($before, $governorate);
            $at = $nearer && $nearer[0] === 'town' ? $nearer : $at;
        }
        if (! $at && $governorate) {
            $at = ['gov', [$this->towns->governorate($governorate)]];
        }
        if (! $at && Rx::has(Rx::ar(Words::of('outages.the whole country')), $loss)) {
            $at = ['gov', array_map($this->towns->governorate(...), array_keys(Towns::GOVERNORATES))];
        }
        if (! $thing || ! $at) {
            return null;
        }
        $says = fn (string $sentence): bool => Rx::has(self::loss(), $sentence);
        $first = $says($sentences[0]) || mb_strlen($sentences[0]) > 25 && self::service($sentences[0]) && ! str_starts_with($s, $sentences[0]) ? $sentences[0] : $s;

        return ['kind' => $at[0], 'thing' => $thing, 'act' => 'stop', 'num' => self::many($loss), 'places' => $at[1], 'title' => $says($first) ? $first : $s, 's' => self::short($s, $loss, $thing)];
    }

    /** The words that say a service is lost now, not once. */
    private static function lasting(string $s): ?Found
    {
        return array_find(Rx::all(self::loss(), $s), function (Found $found) use ($s): bool {
            $before = substr($s, 0, $found->start);
            $around = mb_substr($before, -25).$found->text.mb_substr(substr($s, $found->end), 0, 60);

            return ! Rx::has(Rx::ar(Words::of('outages.past')), Rx::sub('\s+$', '', $before).' ') && ! Rx::has(Rx::ar(Words::of('outages.long ago')), $around);
        });
    }

    /** Which service, from the first text that names one. */
    private static function service(string ...$texts): ?string
    {
        foreach ($texts as $text) {
            foreach (self::SERVICES as $service) {
                $words = match ($service) {
                    'phone' => Words::of('outages.phone'),
                    'light' => Words::of('outages.light'),
                    'water' => 'مياه|(?<!\w)(?:ال)?ضخ(?!\w)',
                };
                if (Rx::has(Rx::ar($words), $text)) {
                    return $service;
                }
            }
        }

        return null;
    }

    /** @return array{0: int, 1: string, 2?: int}|null How many subscribers; 1 at the end: more than that */
    private static function many(string $loss): ?array
    {
        $found = Rx::find(Rx::ar(Words::of('outages.how many')), $loss);
        if (! $found) {
            return null;
        }
        $count = (float) str_replace(',', '', (string) $found->group(1)) * match (mb_substr((string) $found->group(2), 0, 1)) {
            'ا', 'أ', 'آ' => 1e3,
            'م' => 1e6,
            default => 1,
        };
        $more = Rx::has(Rx::ar(Words::of('outages.more than')), Rx::sub('\s+$', '', substr($loss, 0, $found->start)));

        return $count >= 2 ? [(int) $count, 'sub', ...($more ? [1] : [])] : null;
    }

    /** Only the post's own words: the whole sentence, or the loss and what it hit. */
    private static function short(string $s, string $loss, string $thing): string
    {
        if (mb_strlen($s) <= 90) {
            return $s;
        }
        $loss = Rx::sub(Rx::ar(' عن تلك (?:ال)?مناطق$'), '', $loss);
        if (self::service($loss) && ! str_contains($loss, 'مشترك')) {
            return $loss;
        }
        $at = strpos($s, $loss);
        $words = match ($thing) {
            'phone' => Words::of('outages.phone line'),
            'light' => Words::of('outages.power line'),
            'water' => Words::of('outages.water line'),
        };
        $line = Rx::find(Rx::ar($words), $at === false ? mb_substr($s, 0, -1) : substr($s, 0, $at));

        return $line ? "{$line->text} … {$loss}" : $loss;
    }

    /**
     * Quarters first, then towns, then the governorate itself.
     *
     * @return array{0: string, 1: list<array<string, mixed>>}|null
     */
    private function placesIn(string $text, ?string $governorate): ?array
    {
        $named = $this->towns->governoratesIn(Arabic::words($text));
        if ($governorate === 'damascus' && in_array('rural-damascus', $named, true)) {
            $governorate = 'rural-damascus';
        }
        foreach ($governorate ? [$governorate] : $named as $id) {
            if ($quarters = $this->quartersIn($text, $id)) {
                return ['town', $quarters];
            }
        }
        $spread = Rx::sub(Rx::ar(Words::of('outages.list of towns')), 'بلدات ', $text);
        if ($spread !== $text) {
            $spread = Rx::sub('\s*[،,]\s*و?(?=\S)', ' و', $spread);
        }
        $towns = [];
        foreach ($this->towns->in(Arabic::words($spread), $named ?: ($governorate ? [$governorate] : null)) as ['town' => $town, 'same' => $same]) {
            if ($same === 1) {
                $towns[$town['id']] = ['id' => $town['id'], 'name' => SanaReader::asked($town, $text), 'gov' => $town['gov'], 'at' => $town['at']];
            }
        }
        if ($towns !== []) {
            return ['town', array_slice(array_values($towns), 0, 8)];
        }
        $inside = count($named) === 1 && Rx::has(Rx::ar(Words::of('outages.inside the city')), $text) && ! Rx::has(Rx::ar('محافظه|ريف'), $text);

        return $named ? [$inside ? 'city' : 'gov', array_map($this->towns->governorate(...), $named)] : null;
    }

    /** @return list<array{name: string, gov: string, at: list<float>, id: string}> */
    private function quartersIn(string $text, string $governorate): array
    {
        $words = Arabic::words($text);
        $found = [];
        foreach ($this->quarters as $quarter) {
            [$name, $size] = [$quarter['words'], count($quarter['words'])];
            for ($i = 0; $quarter['gov'] === $governorate && $i <= count($words) - $size; $i++) {
                $glued = $words[$i] === 'ب'.$name[0] || $words[$i] === 'و'.$name[0];
                $said = $words[$i] === $name[0] && $i && in_array($words[$i - 1], self::BEFORE_A_QUARTER, true);
                if (($glued || $said) && array_slice($words, $i + 1, $size - 1) === array_slice($name, 1)) {
                    $found[] = ['name' => $quarter['name'], 'gov' => $governorate, 'at' => $quarter['at'], 'id' => 'q'.$quarter['name']];
                    break;
                }
            }
        }

        return $found;
    }
}
