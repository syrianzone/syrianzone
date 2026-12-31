<?php

namespace App\Services\NewsMap\Reading;

/**
 * Reads a post of a governorate's own channel. These posts are long sentences
 * that begin with who did it and with whom, so the headline is first said the
 * way SANA says it; then the main reader reads it.
 *
 * @phpstan-type Reading array<string, mixed>
 */
final class GovernorateReader
{
    /** The rules know what it is, and the second opinion does not agree; `was` keeps what the rules said. */
    public const DISAGREE = 'the readers disagree';

    /** Before the name of a wider place: 'the village of A in the area of B'. */
    private const WIDER = '(?<!\w)(?:ب|و|ل)?(?:منطقه|ريف|ناحيه|قرب|محيط) ';

    /** A town's name alone in the headline counts only from this size on. */
    private const BIG = 1000;

    /** The verb a post uses => the noun the main reader knows. */
    private const VERBS = [
        ['posts.carried out', 'انتهاء'], ['posts.opened', 'افتتاح'], ['posts.began', 'بدء'], ['posts.does again', 'اعادة'], ['posts.restores', 'تأهيل'],
        ['posts.built', 'انتهاء انشاء'], ['posts.goes on', 'استمرار'], ['posts.carries out', 'تنفيذ'], ['posts.installed', 'تركيب'],
    ];

    private const PASSIVE = ['تم', 'تمت', 'جرى', 'جرت'];

    /** Names that are also everyday words, or belong to a street or to a person in office. */
    private const EVERYDAY = [
        'الشجرة', 'عياش', 'الثورة', 'التل', 'القصر', 'جديدة', 'الجبلي', 'المزرعة', 'الجسر', 'السلامة', 'الوحدة', 'النصر', 'الكرامة', 'السلام', 'الأمل', 'الحرية', 'الجديدة',
        'الشيخ', 'المدينة', 'البلد', 'الريف', 'الزراعة', 'الصناعة', 'القلعة', 'السد', 'المحطة', 'منين', 'العلي', 'الغاوي', 'بنين',
    ];

    /** A piece of a longer name is another place. */
    private const NOT_THERE = [['باب (?:ال)?هوي', 'الهوى'], ['(?:ال)?هضبه (?:ال)?خضراء', 'الخضراء']];

    /** @var array<string, true> */
    private array $everyday;

    public function __construct(private readonly Towns $towns, private readonly SanaReader $reader, private readonly SecondOpinion $second)
    {
        $this->everyday = array_fill_keys(array_map(fn (string $name): string => implode(' ', Arabic::words($name)), self::EVERYDAY), true);
    }

    /**
     * What the rules say, when the second opinion agrees; the rest waits.
     *
     * @return Reading
     */
    public function read(string $text, string $governorate): array
    {
        $reading = $this->byRules($text, $governorate);

        return ! self::isDrawn($reading) || $this->isAgreed($text, $reading) ? $reading : [...$reading, 'kind' => 'look', 'why' => self::DISAGREE, 'was' => $reading['kind']];
    }

    /** @param Reading $reading */
    public static function isDrawn(array $reading): bool
    {
        return in_array($reading['kind'], ['town', 'city', 'gov'], true) && ! in_array($reading['act'] ?? null, ['plan', null], true);
    }

    /** @param Reading $reading */
    public function isAgreed(string $text, array $reading): bool
    {
        [$title, $body] = array_map(fn (string $part): string => SanaReader::civil(Arabic::norm($part)), ChannelPost::headline($text));

        return $this->second->agrees($title, $body, $reading['thing'] ?? null, $reading['act'] ?? null);
    }

    /**
     * The headline; when that is about nothing on the map, the next line, if it
     * opens with what was done.
     *
     * @return Reading
     */
    public function byRules(string $text, string $governorate): array
    {
        $reading = $this->headline($text, $governorate);
        if (in_array($reading['kind'], ['skip', 'look'], true) && in_array($reading['why'] ?? null, ['nothing on the map', 'no town, not firm', 'advice'], true)) {
            $rest = implode("\n", array_slice(ChannelPost::lines($text), 1));
            if ($this->isFirm(self::short(ChannelPost::headline($rest)[0]))) {
                $again = $this->headline($rest, $governorate);
                if ($again['kind'] === 'town' && in_array($again['act'] ?? null, ['open', 'begin'], true)) {
                    return $again;
                }
            }
        }

        return $reading;
    }

    /** @return Reading */
    private function headline(string $text, string $governorate): array
    {
        [$title, $body] = ChannelPost::headline($text);
        if ($title === '') {
            return ['kind' => 'skip', 'why' => 'no words', 'title' => ''];
        }
        $short = self::short($title);
        if ($refused = self::refused($title, $body, $short)) {
            return [...$refused, 'title' => $title];
        }
        $said = $this->said($short, $governorate);
        $reading = $this->reader->read($said, mb_substr(Rx::sub(Rx::ar(Words::of('posts.person')), ' ', $body), 0, 520), $governorate);
        // the people of the Golan who live near Damascus and in Daraa
        if ($governorate === 'quneitra' && Rx::has(Rx::ar(Words::of('posts.away from the Golan')), $title)) {
            $there = array_map(fn (string $id): array => $this->reader->read($said, '', $id), ['rural-damascus', 'daraa']);
            $reading = array_find($there, fn (array $one): bool => $one['kind'] === 'town') ?? [...$reading, 'kind' => 'look'];
        }
        if (Rx::has(Rx::ar(Words::of('posts.whole country')), $title) && $reading['kind'] === 'gov' && ! isset($reading['src'])
            && ! in_array(Arabic::words(Towns::GOVERNORATES[$governorate])[0], Arabic::words($title), true)) {
            return ['kind' => 'skip', 'why' => 'country', 'title' => $title];
        }
        $reading = $this->townsNamed($reading, $title, $body, $said, $governorate);
        if ($reading['kind'] === 'gov' && ! isset($reading['src']) && ! in_array($reading['act'] ?? null, ['stop', 'warn'], true) && ! $this->isFirm($said)) {
            return [...$reading, 'kind' => 'look', 'why' => 'no town, not firm', 'title' => $title, 'said' => $said];
        }
        if (isset($reading['thing'])) {
            if ($reading['kind'] === 'city' && Rx::has(Rx::ar('(?<!\w)(?:ب|في )?ريف(?!\w)'), $said) && ! self::isInQuarter($said)) {
                $reading['kind'] = 'gov';
            }
            $reading = $this->subject($reading, $title, $said);
        }
        $reading = $this->state($reading, $title, $body, $said);

        return [...$this->narrowed($reading, $title, $said, $governorate), 'title' => $title, 'said' => $said];
    }

    /** Nothing changed anywhere, or it is not ours to draw. @return Reading|null */
    private static function refused(string $title, string $body, string $short): ?array
    {
        $has = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $title);
        $starts = fn (string $pattern): bool => Rx::starts(Rx::ar($pattern), $title) !== null;
        $work = Rx::find(Rx::ar(Words::of('posts.works')), $title);
        if ($starts(Words::of('posts.advice'))) {
            return ['kind' => 'skip', 'why' => 'advice'];
        }
        if ($has(Words::of('posts.notice')) && ! $has('عدم استخدام')) {
            return ['kind' => 'skip', 'why' => 'notice'];
        }
        if ($has(Words::of('posts.talk')) && ! $has(Words::of('posts.work first'))) {
            return ['kind' => 'skip', 'why' => 'talk'];
        }
        if ($has('(?<!\w)(?:ت|ي)تابع(?!\w)') && ! $work) {
            return ['kind' => 'skip', 'why' => 'visit'];
        }
        $toured = Rx::ar(Words::of('posts.toured'));
        $lead = Rx::ar(Words::of('posts.lead'));
        if ($starts(Words::of('posts.toured')) || $has(Words::of('posts.inspected')) && ! $has('افتتاح|افتتح|بدء|انطلاق')
            || Rx::starts($toured, Rx::sub($lead, '', Rx::sub($lead, '', $title, 1), 1)) || $has(Words::of('posts.toured after a comma'))
            || $starts(Words::of('posts.meets')) && ! $has('افتتاح (?!مدرسه)|تدشين|بدء')) {
            return ['kind' => 'skip', 'why' => 'meeting'];
        }
        if (self::isGrave($title, $body)) {
            return ['kind' => 'quiet', 'why' => 'grave'];
        }
        if (Rx::has(Rx::ar('احتجاج|اعتراض|تخريب'), $title.' '.mb_substr($body, 0, 220))) {
            return ['kind' => 'look', 'why' => 'people object'];
        }
        // the headline names a problem, the first line tells of a meeting about it
        if (Rx::starts(Rx::ar(Words::of('posts.sat together')), $body) && ! $has('افتتاح|(?:ي|ت)فتتح|بدء|انطلاق')) {
            return ['kind' => 'skip', 'why' => 'meeting'];
        }
        // a river bed cleared before the rain is news
        $cleaning = Rx::ar(Words::of('posts.cleaning'));
        $clean = Rx::find($cleaning, $title);
        if (! $has(Words::of('posts.river bed')) && ($clean && ! ($work && $work->start < $clean->start)
            || Rx::starts(Rx::ar('(?:انتهاء|بدء|استمرار) اعمال ')."(?:{$cleaning})", $short))) {
            return ['kind' => 'skip', 'why' => 'routine'];
        }

        return Rx::has(Rx::ar(Words::of('posts.visit')), $short) ? ['kind' => 'skip', 'why' => 'visit'] : null;
    }

    /** The short headline in the words the main reader knows. */
    private function said(string $short, string $governorate): string
    {
        $said = str_replace('كفر روما', 'كفرومة', $short);
        // 'ends years of suffering', 'at the people's request' are not demands
        $calm = Rx::sub(Rx::ar(Words::of('posts.hardship')), ' ', $said);
        $said = Rx::has(Rx::ar(Words::of('posts.asks')), $calm) ? $said : $calm;
        foreach (Words::list('say') as [$pattern, $with]) {
            $said = Rx::sub(Rx::ar($pattern), $with, $said);
        }
        // 'the school Mubarakiya in Homs': the name of the building is not a village of the same name
        $said = $this->respell(Rx::sub(Rx::ar(Words::of('posts.building')), '\1 ', $this->splitKafr($said)), $governorate);
        $last = Rx::find('(?<!\w)(في|ب)\s?([\w ]{3,20})$', $said);
        $towns = $last ? $this->towns->named(Arabic::words((string) $last->group(2)), [$governorate]) : [];
        if ($towns !== [] && ! $this->isOnlyAWord($towns[0], (string) $last->group(2)) && ! $this->towns->isGovernorate(Arabic::words((string) $last->group(2)))) {
            $said = substr($said, 0, $last->start).'في مدينة '.$last->group(2);
        }

        return $said;
    }

    /** What was done and where, without who, with whom and what for. */
    public static function short(string $title): string
    {
        $office = Rx::ar(Words::of('posts.office'));
        $works = Rx::ar(Words::of('posts.works'));
        $lead = Rx::ar(Words::of('posts.lead'));
        $s = Rx::sub(Rx::ar(Words::of('posts.by order')), '', $title);
        $parts = array_values(array_filter(Rx::split('\.{2,}|…', $s), fn (string $part): bool => Rx::strip($part) !== ''));
        // 'from the fields of Afrin.. the olive harvest begins'
        if (count($parts) > 1 && Rx::starts(Rx::ar(Words::of('posts.firm')), $parts[count($parts) - 1]) && ! Rx::has($works, $parts[0]) && ! Rx::has($office, $parts[0])) {
            $s = $parts[count($parts) - 1];
        }
        for ($i = 0; $i < 3; $i++) {
            $first = Rx::starts($lead, $s);
            // 'with the governorate's support opening of 20 schools, ..': the news is in this part
            if ($first && Rx::starts(Rx::ar(Words::of('posts.with the support of')), $first->text) && Rx::has($works, $first->text)) {
                break;
            }
            $rest = Rx::sub($lead, '', $s, 1);
            if ($rest === $s || count(Rx::words($rest)) < 4) {
                break;
            }
            $s = $rest;
        }
        $s = Rx::sub(Rx::ar(Words::of('posts.person')), ' ', Rx::sub(Rx::ar('(?:ال)?سيد (محافظ|المحافظ)'), '\1', $s));
        $s = Rx::sub(Rx::ar(Words::of('posts.together with')), ' ', $s);
        $why = Rx::sub(Rx::ar(Words::of('posts.purpose')), '', $s);
        $s = count(Rx::words($why)) >= 4 ? $why : $s;
        $s = self::asNoun(Rx::sub("[\"“”«»]\\s*{$office}[^\"“”«»،؛.]{0,60}[\"“”«»]", ' ', $s), $works);

        return Rx::strip(Rx::sub('\s+', ' ', $s), ' ،؛.');
    }

    /** 'the directorate carried out works of..' -> 'end of works of..' */
    private static function asNoun(string $s, string $works): string
    {
        foreach (self::VERBS as [$verb, $noun]) {
            $found = Rx::find('(?<!\w)و?'.Rx::ar('(?:'.Words::of($verb).')').'(?!\w)', $s);
            $before = $found ? substr($s, 0, $found->start) : '';
            if (! $found || mb_strlen($before) >= 90) {
                continue;
            }
            $tail = substr($s, $found->end);

            return match (true) {
                // 'five hundred trees were planted': what comes first is the thing itself
                in_array(Rx::strip($found->text), self::PASSIVE, true) && mb_strlen($before) > 3 => "{$before}{$noun} {$tail}",
                // 'the paving project goes on': the thing comes first
                $noun === 'استمرار' && mb_strlen($before) > 8 && Rx::has($works, $before) => "{$noun} {$before}{$tail}",
                count(Rx::words($tail)) >= 2 => "{$noun} {$tail}",
                default => $s,
            };
        }

        return $s;
    }

    private function isFirm(string $said): bool
    {
        return Rx::starts(Rx::ar(Words::of('posts.firm')), $said) !== null;
    }

    /** Town names are written with ة or ا at the end: the way the list writes them. */
    private function respell(string $s, string $governorate): string
    {
        return Rx::sub('(?<!\w)\w{4,}[اةه](?!\w)', function (Found $found) use ($governorate): string {
            $other = mb_substr($found->text, 0, -1).(mb_substr($found->text, -1) === 'ا' ? 'ة' : 'ا');
            $knows = fn (string $name): bool => $this->towns->named(Arabic::words($name), [$governorate]) !== [];

            return ! $knows($found->text) && $knows($other) ? $other : $found->text;
        }, $s);
    }

    /** كفرزيتا is written كفر زيتا when the list knows it so. */
    private function splitKafr(string $s): string
    {
        return Rx::sub('(?<!\w)(و|ب|ل)?كفر(\w{3,})', function (Found $found): string {
            $rest = (string) $found->group(2);

            return $this->towns->knows(implode(' ', ['كفر', ...Arabic::words($rest)])) && ! $this->towns->knows(implode(' ', Arabic::words('كفر'.$rest)))
                ? $found->group(1).'كفر '.$rest
                : $found->text;
        }, $s);
    }

    /**
     * @param  Reading  $reading
     * @return Reading
     */
    private function townsNamed(array $reading, string $title, string $body, string $said, string $governorate): array
    {
        if (in_array($reading['kind'], ['gov', 'city'], true) && ($reading['src'] ?? null) !== 'title') {
            $line = $this->splitKafr($title);
            $below = $this->named(mb_substr($body, 0, 200), $governorate);
            $towns = $this->named($line, $governorate) ?: $this->alone($line, $governorate) ?: (count($below) === 1 ? $below : []);
            if ($towns !== []) {
                $reading = [...$reading, 'kind' => 'town', 'places' => self::places($towns), 'src' => 'title'];
            }
        }
        $rural = Rx::ar(Words::of('posts.countryside'));
        // the text speaks of a village we do not know: not the city
        if ($reading['kind'] === 'city' && ($reading['src'] ?? null) !== 'title' && ! self::isInQuarter($title) && ($governorate === 'quneitra' || Rx::has($rural, mb_substr($body, 0, 250)))) {
            $reading['kind'] = 'gov';
        }
        // a quarter or a street with no town beside it is in the city itself
        if ($reading['kind'] === 'gov' && ! in_array($governorate, ['quneitra', 'rural-damascus'], true) && self::isInQuarter($said) && ! Rx::has($rural, $said)) {
            $reading = [...$reading, 'kind' => 'city', 'places' => [$this->towns->governorate($governorate)]];
        }

        return $reading;
    }

    private static function isInQuarter(string $text): bool
    {
        return Rx::has(Rx::ar(Words::of('posts.quarter')), $text);
    }

    /**
     * What it is about, where the main reader's first word misleads.
     *
     * @param  Reading  $reading
     * @return Reading
     */
    private function subject(array $reading, string $title, string $said): array
    {
        $has = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $title);
        $says = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $said);
        $is = function (string ...$things) use (&$reading): bool {
            return in_array($reading['thing'], $things, true);
        };
        $roadwork = $says(Words::of('posts.roadwork'));
        if ($is('road') && $says(Words::of('posts.plants'))) {
            $reading['thing'] = 'trees';   // 'sixty seedlings planted in Intilaq Street'
        }
        if ($roadwork && ! $is('rubble')) {
            $reading['thing'] = 'road';   // 'repairs of the road Mashquq - Bir al-Mukarrama' is not about a well
        }
        if ($is('light', 'water') && $has(Words::of('posts.water company'))) {
            $reading['thing'] = $this->pipes($reading['thing'], $title, $said);
        }
        if ($is('road', 'office') && $has('عباره|عبارات|تسليك') && $has(Words::of('posts.drains'))) {
            $reading['thing'] = 'river';   // a culvert that lets water through
        }
        if ($is('road') && $has(Words::of('posts.lights a road')) && ! $roadwork) {
            $reading['thing'] = 'light';
        }
        if ($is('road') && ! $roadwork && $has(Words::of('posts.sewer in a road'))) {
            $reading['thing'] = 'sewage';
        }
        if ($is('water') && Rx::has(Rx::ar(Words::of('posts.line that feeds the wells')), str_replace(['إ', 'أ'], 'ا', $title))) {
            $reading['thing'] = 'light';
        }
        if ($is('river') && $has('(?<!\w)(?:ال)?جسر(?!\w)') && $has('انقطاع|تهدم|انهيار')) {
            $reading = [...$reading, 'thing' => 'road', 'act' => 'stop'];
        }
        if ($is('water', 'farm') && $has(Words::of('posts.cleared channel'))) {
            $reading['thing'] = 'river';
        }
        if ($is('water') && $has('(?<!\w)(?:ال)?مجبل(?!\w)')) {
            $reading['thing'] = 'road';   // an asphalt mixer named after a spring
        }
        if ($is('light') && $has('(?<!\w)(?:ال)?ري(?!\w)') && $has('محطه (?:ال)?ضخ|مجموعات (?:ال)?ضخ')) {
            $reading['thing'] = 'water';
        }
        if ($is('water', 'light') && $has('فتح (?:ال)?(?:طريق|طرق|طرقات)')) {
            $reading['thing'] = 'road';
        }
        if ($is('light') && $has(Words::of('posts.water words')) && ! $has(Words::of('posts.electric grid'))) {
            $reading['thing'] = 'water';   // solar power for a well
        }
        if ($has('اعاده \d+ (?:موظف|عامل)')) {
            $reading = [...$reading, 'thing' => 'work', 'act' => 'open'];
        }
        if ($has(Words::of('posts.out of service'))) {
            $reading['act'] = 'stop';
        }

        return $reading;
    }

    /** The water company's own electrical works; a pumping station for sewage. */
    private function pipes(string $thing, string $title, string $said): string
    {
        $title = Rx::sub(Rx::ar('لمياه الشرب و(?:ال)?صرف الصحي'), ' ', $title);
        $title = Rx::sub(Rx::ar(Words::of('posts.water company')), fn (Found $found): string => str_contains($found->text, 'صرف') ? $found->text : ' ', $title);
        if (Rx::has(Rx::ar('صرف (?:ال)?صحي'), $title) && ! Rx::has(Rx::ar('مياه الشرب|بير|ابار'), Rx::sub(Rx::ar(Words::of('posts.company')), ' ', $said))) {
            return 'sewage';
        }

        return Rx::has(Rx::ar('شبكه (?:ال)?كهرب|محول'), $said) ? $thing : 'water';
    }

    /**
     * @param  Reading  $reading
     * @return Reading
     */
    private function state(array $reading, string $title, string $body, string $said): array
    {
        $has = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $title);
        // 'began the works, in answer to the need for..'
        if (($reading['act'] ?? null) === 'need' && Rx::starts(Rx::ar(Words::of('posts.began at last')), $title)) {
            $reading['act'] = 'begin';
        }
        if (isset($reading['thing'])) {
            $reading['act'] = self::stateToldBelow($reading['act'] ?? null, $title, $body);
        }
        // goes on, or a part of the work is done, or it opens soon
        if (($reading['act'] ?? null) === 'open' && (Rx::starts(Rx::ar(Words::of('posts.still going')), $said) || Rx::has(Words::of('posts.part done'), $title)
            || $has(Words::of('posts.not yet')) && ! str_starts_with($title, 'نجاح') || $has(Words::of('posts.soon')))) {
            $reading['act'] = 'begin';
        }

        return $reading;
    }

    /**
     * 'repair of the transformer in Deir Baalba': the headline does not say how
     * far it is, the first line does.
     */
    private static function stateToldBelow(?string $state, string $title, string $body): ?string
    {
        $working = Rx::starts(Rx::ar(Words::of('posts.is working')), $title) !== null;
        if (in_array($state, ['begin', 'open'], true) && Rx::starts(Rx::ar('^\W*نجاح (?!.*(?:بدء|انطلاق))'), $title)) {
            return 'open';
        }
        if ($state === 'open' && Rx::has(Rx::ar('(?:ت|ي)ستقبل اعمال|(?:ت|ي)خضع ل'), $title)) {
            return 'begin';
        }
        if (! in_array($state, ['begin', 'open'], true) || Rx::has(Rx::ar(Words::of('posts.says how far')), $title)) {
            return $state === 'open' && $working ? 'begin' : $state;
        }

        return match (true) {
            Rx::starts(Rx::ar(Words::of('posts.did')), $body) !== null => 'open',
            Rx::starts(Rx::ar(Words::of('posts.is doing')), $body) !== null,
            Rx::starts(Rx::ar('^\W*(?:\w+ ){0,5}?(?:ت|ي)نفذ(?!\w)'), $title) !== null => 'begin',
            default => $state,
        };
    }

    /**
     * The exact place, when the headline names a wider one beside it.
     *
     * @param  Reading  $reading
     * @return Reading
     */
    private function narrowed(array $reading, string $title, string $said, string $governorate): array
    {
        $whole = ['kind' => 'gov', 'places' => [$this->towns->governorate($governorate)]];
        if ($reading['kind'] === 'town' && count($reading['places']) > 1) {   // 'the village of A in the area of B': the village
            $words = implode(' ', Arabic::words($said));
            $near = array_values(array_filter($reading['places'], fn (array $place): bool => ! self::isWider($place['name'], $words)));
            $reading['places'] = $near ?: array_slice($reading['places'], 0, 1);
        }
        if ($reading['kind'] === 'town' && in_array('مدرسة', array_column($reading['places'], 'name'), true)) {   // a village has this name, the posts mean schools
            $rest = self::without($reading['places'], 'مدرسة') ?: self::places($this->named($title, $governorate));
            $reading = [...$reading, ...($rest ? ['places' => $rest] : $whole)];
        }
        foreach (self::NOT_THERE as [$longer, $piece]) {
            if ($reading['kind'] === 'town' && Rx::has(Rx::ar($longer), $title)) {
                $rest = self::without($reading['places'], $piece);
                $reading = [...$reading, ...($rest ? ['places' => $rest] : $whole)];
            }
        }
        if (($reading['thing'] ?? null) === 'home' && $reading['kind'] === 'gov' && $towns = $this->goingHome($title)) {
            $reading = [...$reading, 'kind' => 'town', 'places' => self::places($towns), 'src' => 'title'];
        }
        $reading = $this->inner($reading, $title);
        if ($reading['kind'] === 'town' && ($reading['src'] ?? null) === 'body' && Rx::has(Rx::ar(Words::of('posts.many places')), $title)) {
            $reading = [...$reading, ...$whole];
        }

        return $reading;
    }

    /**
     * 'The post office of Rajo in the area of Afrin': Rajo.
     *
     * @param  Reading  $reading
     * @return Reading
     */
    private function inner(array $reading, string $title): array
    {
        $words = Arabic::words($title);
        if ($reading['kind'] !== 'town' || count($reading['places']) !== 1 || ! self::isWider($reading['places'][0]['name'], implode(' ', $words))) {
            return $reading;
        }
        $place = $reading['places'][0];
        $district = implode(' ', Arabic::words($place['name']));
        foreach ([3, 2, 1] as $size) {
            for ($i = 0; $i <= count($words) - $size; $i++) {
                $name = array_slice($words, $i, $size);
                $towns = array_values(array_filter($this->towns->named($name, [$place['gov']]), fn (array $town): bool => $town['dist'] === $district && $town['id'] !== ($place['id'] ?? null)));
                if (count($towns) === 1 && mb_strlen(implode('', $name)) > 3) {
                    return [...$reading, 'places' => self::places($towns)];
                }
            }
        }

        return $reading;
    }

    private static function isWider(string $name, string $words): bool
    {
        return Rx::has(self::WIDER.preg_quote(implode(' ', Arabic::words($name)), '~').'(?!\w)', $words);
    }

    /**
     * Towns the sentence names outright: «بلدة ..», «قرية ..».
     *
     * @return list<array<string, mixed>>
     */
    private function named(string $title, string $governorate): array
    {
        $homes = $governorate === 'quneitra' ? [$governorate, 'rural-damascus'] : [$governorate];
        $out = [];
        foreach (Rx::all(Rx::ar(Words::of('posts.town of')), $title) as $found) {
            $words = Arabic::words(mb_substr(substr($title, $found->end), 0, 40));
            foreach ([3, 2, 1] as $size) {
                $towns = $this->towns->named(array_slice($words, 0, $size), $homes);
                if ($towns !== []) {
                    if (count($towns) === 1) {
                        $out[$towns[0]['id']] ??= $towns[0];
                    }
                    break;
                }
            }
        }

        return array_slice(array_values($out), 0, 3);
    }

    /**
     * Towns of the governorate whose name stands alone in the headline: only of
     * some size, and not a name that is also an everyday word.
     *
     * @return list<array<string, mixed>>
     */
    private function alone(string $title, string $governorate): array
    {
        $words = Arabic::words($title);
        $out = [];
        for ($i = 0; $i < count($words); $i++) {
            foreach ([3, 2, 1] as $size) {
                $name = array_slice($words, $i, $size);
                $towns = array_values(array_filter($this->towns->named($name, [$governorate]), fn (array $town): bool => $town['pop'] >= self::BIG));
                if (count($towns) === 1 && mb_strlen(implode('', $name)) > 3 && ! isset($this->everyday[implode(' ', $name)]) && ! $this->isOnlyAWord($towns[0], implode(' ', $name)) && ! self::isCountedOrMonth($words, $i) && ! $this->isTheCity($towns[0]['name'], $governorate)
                    && ! isset($out[$towns[0]['id']]) && ! Rx::has(Rx::ar(Words::of('posts.named after a town')), implode(' ', array_slice($words, 0, $i)).' ')) {
                    $out[$towns[0]['id']] = $towns[0];
                    $i += $size - 1;
                    break;
                }
            }
        }

        return array_slice(array_values($out), 0, 3);
    }

    /**
     * A town's second name that is also an everyday word: «في المعامل» is in the factories.
     *
     * @param  array<string, mixed>  $town
     */
    private function isOnlyAWord(array $town, string $name): bool
    {
        return isset($town['second']) && $this->towns->isEveryday(implode(' ', Arabic::words($name)));
    }

    /**
     * «50 ألف شجرة», «26 تشرين الأول»: villages have these names too. What is
     * counted has no article: in «خط حماة 2 - الرصافة» the number is the line's.
     *
     * @param  list<string>  $words
     */
    private static function isCountedOrMonth(array $words, int $i): bool
    {
        return $i && ! str_starts_with($words[$i], 'ال') && Rx::has('^(?:\d+|الف|الاف|مليون|ملايين)$', $words[$i - 1])
            || $words[$i] === 'تشرين' && in_array($words[$i + 1] ?? '', ['الاول', 'الثاني'], true);
    }

    private function isTheCity(string $name, string $governorate): bool
    {
        $words = Arabic::words($name);

        return $words === Arabic::words(Towns::GOVERNORATES[$governorate]) || $words === Arabic::words($this->towns->city($governorate)['name'] ?? Towns::GOVERNORATES[$governorate]);
    }

    /**
     * 'A convoy of 50 families returns.. to Kafr Zita': the town they go to.
     *
     * @return list<array<string, mixed>>
     */
    private function goingHome(string $title): array
    {
        $to = Rx::find(Rx::ar(Words::of('posts.return to')), $this->splitKafr($title));
        $words = Arabic::words((string) $to?->group(1));
        $out = [];
        foreach ([3, 2, 1] as $size) {
            for ($i = 0; $i <= count($words) - $size; $i++) {
                $part = implode(' ', array_slice($words, $i, $size));
                $towns = $this->bigTowns($part) ?: (str_starts_with($part, 'و') ? $this->bigTowns(mb_substr($part, 1)) : []);
                $name = Arabic::words($towns[0]['name'] ?? '');
                if (count($towns) === 1 && ! isset($out[$towns[0]['id']]) && ! isset($this->everyday[implode(' ', $name)]) && ! $this->towns->isGovernorate($name)) {
                    $out[$towns[0]['id']] = $towns[0];
                }
            }
        }

        return array_slice(array_values($out), 0, 3);
    }

    /** @return list<array<string, mixed>> */
    private function bigTowns(string $name): array
    {
        return array_values(array_filter($this->towns->named(Rx::words($name)), fn (array $town): bool => $town['pop'] >= self::BIG));
    }

    /** Violence, accusations and grief are never drawn, whatever else the post says. */
    private static function isGrave(string $title, string $body): bool
    {
        [$title, $body] = array_map(fn (string $text): string => Rx::sub(Rx::ar(Words::of('posts.named for the dead')), ' ', $text), [$title, $body]);
        $grave = Rx::ar(Words::of('posts.grave'));
        // 'destroyed in the war' says why it is repaired
        $now = fn (string $text): array => array_filter(Rx::all($grave, $text), fn (Found $found): bool => ! Rx::has(Rx::ar(Words::of('posts.war is over')), substr($text, 0, $found->start)));

        return Rx::has($grave, $title) ? $now($title) !== [] : count($now(mb_substr($body, 0, 600))) >= 2;
    }

    /**
     * @param  list<array<string, mixed>>  $places
     * @return list<array<string, mixed>>
     */
    private static function without(array $places, string $name): array
    {
        return array_values(array_filter($places, fn (array $place): bool => $place['name'] !== $name));
    }

    /**
     * @param  list<array<string, mixed>>  $towns
     * @return list<array{id: string, name: string, gov: string, at: list<float>}>
     */
    private static function places(array $towns): array
    {
        return array_map(fn (array $town): array => ['id' => $town['id'], 'name' => $town['name'], 'gov' => $town['gov'], 'at' => $town['at']], $towns);
    }
}
