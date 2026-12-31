<?php

namespace App\Services\NewsMap\Reading;

/**
 * Reads announcements that have no place in Syria: dates and results for
 * students; flights, embassies and papers for Syrians abroad. Rules only.
 *
 * @phpstan-type Reading array<string, mixed>
 */
final class NoticeReader
{
    /** Pupils and their certificates. «التاسع» alone may be a day of the month, «الثانوية» alone where a teacher is to work. */
    private const PUPILS = 'طلاب|طلبه|(?<!\w)(?:ال)?طالب|تلاميذ|بكالوريا|تعليم (?:ال)?اساسي|شهاد(?:ه|ات|تين|تي) (?:ال)?(?:ثانوي|اعدادي)|ثانويه (?:ال)?(?:عامه|مهنيه|شرعيه)'
        .'|(?:صف|مرحله|شهاده|اوراق|نتائج|امتحان\w*) (?:ال)?تاسع';

    public function __construct(private readonly Towns $towns, private readonly Abroad $abroad) {}

    /**
     * @param  string|null  $governorate  The governorate whose own channel tells it
     * @return Reading|null
     */
    public function read(string $text, ?string $governorate = null): ?array
    {
        $sentences = Sentences::of($text);
        foreach (self::leads($sentences) as $i => $sentence) {
            if ($reading = $this->told($text, $sentence, $sentences[$i + 1] ?? '', $governorate)) {
                return $reading;
            }
        }

        return null;
    }

    /**
     * From a ministry's own channel: it also explains, answers and praises, and
     * only a date for students that it sets or moves is news for certain.
     *
     * @return Reading|null
     */
    public function newDate(string $text): ?array
    {
        $reading = $this->read($text);

        return $reading && $reading['who'] === 'edu' && Rx::has(Rx::ar(Words::of('notices.new date')), Arabic::norm($reading['title'])) ? $reading : null;
    }

    /**
     * For a story that is on the map already: the cities abroad it speaks of.
     *
     * @return list<array{0: string, 1: string, 2: list<float>}>
     */
    public function abroad(string $text): array
    {
        $first = Sentences::of($text)[0] ?? null;

        return $first !== null && (self::flies($first) || self::isHouse($first) || self::isPapers($first)) ? $this->abroad->in($first, $text) : [];
    }

    /**
     * The sentence that tells the news: the first, or the one after a title.
     *
     * @param  list<string>  $sentences
     * @return list<string>
     */
    private static function leads(array $sentences): array
    {
        $leads = [];
        foreach (array_slice($sentences, 0, 4) as $sentence) {
            $leads[] = $sentence;
            if (! Rx::has(Rx::ar(Words::of('notices.only a title')), $sentence) && mb_strlen($sentence) >= 30 && ! str_ends_with($sentence, ':')) {
                break;
            }
        }

        return $leads;
    }

    /** @return Reading|null */
    private function told(string $text, string $s, string $next, ?string $governorate): ?array
    {
        $explains = Rx::ar(Words::of('notices.explains'));
        if (Rx::has($explains, $s)) {
            return null;
        }
        $lead = $s;
        $said = Rx::starts(Rx::ar(Words::of('notices.official speaks')), $s);
        $s = Rx::sub('\s*:?\s*https?://\S*', '', $said && mb_strlen(substr($s, $said->end)) > 25 ? substr($s, $said->end) : $s);
        if (Rx::has($explains, $s) || $said && Rx::has(Rx::ar(Words::of('notices.meeting')), $said->text) && ! self::isDecided($s)) {
            return null;
        }
        $opened = Rx::has(Rx::ar(Words::of('notices.ministry office')), $s) ? Rx::find(Rx::ar(Words::of('notices.office opened')), $s) : null;
        if ($opened && ! Rx::has(Rx::ar(Words::of('notices.done so far')), $s)) {
            return $this->office($text, $lead, $s, $opened, $governorate);
        }
        $reading = $this->forAbroad($s, $text);
        if ($reading) {
            // a governorate tells of its own airport's first flights, the rest is the ministry's to say
            $its = ! $governorate || self::isMinistry($lead) || $reading['thing'] === 'gate' && $reading['act'] === 'open' && $reading['far'] !== [];

            return $its ? self::shape($text, $lead, $s, $reading, 'abroad', []) : null;
        }
        $reading = self::forStudents($s, $next);
        if (! $reading) {
            return null;
        }
        $places = $this->placesOf($s, $governorate);
        if ($governorate && $places === [] && ! self::isMinistry($lead) && ! Rx::has(Words::of('notices.ministry of schools'), $text)) {
            $places = [$this->towns->governorate($governorate)];
        }

        return self::shape($text, $lead, $s, $reading, 'edu', $places);
    }

    /** @return Reading|null The foreign ministry's own office opens in a city, or stops */
    private function office(string $text, string $lead, string $s, Found $opened, ?string $governorate): ?array
    {
        $everywhere = Rx::has(Rx::ar('في (?:ال)?محافظات'), $s);
        $named = fn (string $part): array => $this->placesOf(Rx::sub(Rx::ar('(?:ال)?محافظ(?!ه)\w*'), '', $part), $governorate);
        $places = $everywhere ? [] : ($named(substr($s, $opened->start)) ?: $named($s) ?: ($governorate ? [$this->towns->governorate($governorate)] : []));
        $act = Rx::has(Rx::ar('توقف|تعليق'), $opened->text) ? 'stop' : 'open';

        return $places || $everywhere ? self::shape($text, $lead, $s, ['thing' => 'consul', 'act' => $act], 'papers', array_slice($places, 0, 1)) : null;
    }

    /** @return Reading|null */
    private function forAbroad(string $s, string $post): ?array
    {
        $has = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $s);
        if ($has(Words::of('notices.airspace')) && (self::isHere($s) || $has('هييه (?:ال)?عامه للطيران')) && ! $has(Words::of('notices.the sky of others'))) {
            return ['thing' => 'gate', 'act' => $has('(?<!\w)(?:اعاده )?(?:ت|ي)?فتح') ? 'open' : 'stop', 'far' => []];
        }
        if ($has(Words::of('notices.embassy of others')) && ! self::isHouse($s)) {
            $ours = $has('تاشير|تراخيص (?:ال)?سفر') && $has('سوري(?:ين|ون)') && ! $has('استقبل|يلتقي|يبحث|تصريح');
            $far = $ours ? array_slice($this->abroad->in($s, $post), 0, 1) : [];

            return $far ? ['thing' => 'consul', 'act' => 'tell', 'far' => $far] : null;
        }
        if ($has(Words::of('notices.not for Syrians abroad'))) {
            return null;
        }
        $first = $has(Words::of('notices.first flight'));
        $stop = $has(Words::of('notices.stops')) && ! $first && ! $has(Words::of('notices.back'));
        $far = $this->abroad->in($s, $post);
        $s = Rx::sub(Rx::ar(Words::of('notices.name of the ministry')), 'الخارجية', $s);
        if (self::flies($s)) {
            return $this->flight($s, $far, $first, $stop);
        }
        if (self::isHouse($s) && Rx::has(Rx::ar(Words::of('notices.opened')), $s) && $far) {
            return ['thing' => 'consul', 'act' => 'open', 'far' => $far];
        }
        $serves = (self::isPapers($s) || self::isHouse($s)) && Rx::has(Rx::ar(Words::of('notices.serves')), $s)
            || $far && Rx::has(Rx::ar(Words::of('notices.Syrians there')), $s) && Rx::has(Rx::ar(Words::of('notices.rule for them')), $s);

        return $serves ? ['thing' => 'consul', 'act' => $stop ? 'stop' : 'tell', 'far' => $far] : null;
    }

    /**
     * @param  list<array{0: string, 1: string, 2: list<float>}>  $far
     * @return Reading|null
     */
    private function flight(string $s, array $far, bool $first, bool $stop): ?array
    {
        $has = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $s);
        $first = $first && $has(Words::of('notices.first flight'));
        $closed = $stop && $has(Words::of('notices.whole airport'));   // a whole airport, not one flight
        if (! $has(Words::of('notices.flights change')) && ! $first || ! self::isHere($s) || $has(Words::of('notices.for one day')) && ! $closed
            || $has(Words::of('notices.inside Syria')) && ! $far && ! $closed || ! ($far || $closed || $has('خطوط (?:ال)?جويه (?:ال)?سوريه'))) {
            return null;
        }
        // a foreign airline's list of cities: the news is about its own flights to Syria
        $own = $this->abroad->companies($s);
        $far = $own && $has(Words::of('notices.Syria among others')) ? $own : $far;

        return ['thing' => 'gate', 'act' => $stop ? 'stop' : ($first ? 'open' : 'tell'), 'far' => $far];
    }

    /** @return Reading|null */
    private static function forStudents(string $s, string $next): ?array
    {
        $comma = Rx::find('^.{45,}?(?=،)', $s);
        $start = $comma->text ?? $s;
        $objects = Rx::has(Rx::ar('باب (?:ال)?اعتراض'), $s);
        if (! Rx::has(Rx::ar(Words::of('notices.pupils').($objects ? '|'.self::PUPILS : '')), $s) || ! self::isToldToPupils($s)
            || (self::isDecided($start) ? Rx::has(Rx::ar(Words::of('notices.never for pupils')), $start) : Rx::has(Rx::ar(Words::of('notices.not for pupils')), $s))) {
            return null;
        }
        // «التربية: يفتح باب الاعتراض»: also for those who applied to become teachers. The ministry's name alone says nothing about pupils
        $others = Rx::sub(Rx::ar('(?:ال)?تربيه(?: والتعليم)?'), ' ', $s);
        if ($objects && ! Rx::has(Rx::ar(Words::of('notices.pupils').'|'.self::PUPILS.'|ثانوي|اعدادي|قبول|نتائج|نتيجه|علامات|علامه'), $others)
            && ! (Rx::has(Rx::ar(self::PUPILS), $next) && ! Rx::has(Rx::ar(Words::of('notices.never for pupils').'|تدريس'), $next))) {
            return null;
        }
        if (Rx::has(Rx::ar('لا صحه|تنفي(?!ذ)|ينفي|مزور'), $s) && ! Rx::has(Rx::ar(Words::of('notices.exams or schools')), $s)) {
            return null;
        }

        return ['thing' => Rx::has(Rx::ar(Words::of('notices.university')), $s) ? 'uni' : 'school', 'act' => 'tell'];
    }

    /** @return list<array{name: string, gov: string, at: list<float>|null}> The governorates it is for; none: the whole country */
    private function placesOf(string $s, ?string $governorate): array
    {
        $named = $this->towns->governoratesIn(Arabic::words(Rx::sub(Rx::ar('جامعه \w+'), '', $s))) ?: $this->towns->governoratesIn(Arabic::words($s));
        if ($named === [] && $governorate && Rx::has(Rx::ar('مديريه|(?:ال)?محافظه'), $s)) {
            $named = [$governorate];
        }

        return count($named) < 9 ? array_map($this->towns->governorate(...), $named) : [];
    }

    /**
     * @param  Reading  $reading
     * @param  list<array<string, mixed>>  $places
     * @return Reading
     */
    private static function shape(string $text, string $lead, string $s, array $reading, string $who, array $places): array
    {
        $title = Rx::sub('\s*:?\s*https?://\S*', '', Sentences::own($text, $lead));

        return [
            ...$reading, 'who' => $who, 'far' => $reading['far'] ?? [], 'kind' => $places ? 'gov' : 'country', 'num' => null, 'places' => $places,
            'title' => self::paired($title), 's' => Rx::sub('[ :]+$', '', self::trimmed(self::news(Sentences::own($text, $s)))), 'gov' => array_column($places, 'gov'), 'note' => 1,
        ];
    }

    /** A quote mark whose other half was cut off goes too. */
    private static function paired(string $s): string
    {
        return substr_count($s, '"') % 2 ? Rx::sub('"', '', $s, 1) : $s;
    }

    /** A long sentence ends at its last comma that still fits. */
    private static function trimmed(string $s): string
    {
        $s = self::paired($s);

        return mb_strlen($s) <= 110 ? $s : Rx::find('^.{45,110}(?=،)', $s)->text ?? $s;
    }

    /** A sentence that begins with why goes to what was decided. */
    private static function news(string $s): string
    {
        $who = Rx::starts('[^:،]{3,60}:\s+', $s)->text ?? '';
        $parts = explode('،', substr($s, strlen($who)));
        if (Rx::has(Rx::ar(Words::of('notices.reason first')), $parts[0]) && ! self::isToldToPupils($parts[0])) {
            foreach ($parts as $i => $part) {
                if ($i && self::isToldToPupils($part)) {
                    return $who.Rx::strip(implode('،', array_slice($parts, $i)));
                }
            }
        }

        return $s;
    }

    private static function isToldToPupils(string $s): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.told to pupils')), $s);
    }

    /** A decision with its object right behind it is news, whatever else the sentence holds. */
    private static function isDecided(string $s): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.decided')), $s);
    }

    private static function isMinistry(string $lead): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.ministry')), $lead) || Rx::has(Rx::ar(Words::of('notices.all schools')), $lead);
    }

    private static function isHere(string $s): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.Syrian cities')), $s);
    }

    private static function flies(string $s): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.flights')), $s);
    }

    private static function isHouse(string $s): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.embassy')), $s);
    }

    private static function isPapers(string $s): bool
    {
        return Rx::has(Rx::ar(Words::of('notices.papers')), $s);
    }
}
