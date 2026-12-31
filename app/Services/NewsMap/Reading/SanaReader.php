<?php

namespace App\Services\NewsMap\Reading;

/**
 * Reads one official headline: is it about life in Syria, what it is about,
 * what happened, how many, where, and how exact the place is. Rules only; what
 * they are not sure of is left out.
 *
 * @phpstan-type Reading array<string, mixed>
 */
final class SanaReader
{
    /** The states in the order they are looked for. */
    private const STATES = ['need', 'plan', 'stop', 'warn', 'move', 'open', 'begin'];

    private const SMALL = ['ثلا' => 3, 'ارب' => 4, 'خمس' => 5, 'ست' => 6, 'سته' => 6, 'سبع' => 7, 'ثما' => 8, 'تسع' => 9, 'عشر' => 10];

    private const FINISHED = 'اكتمال|انتهاء|انهاء|انجاز';

    public function __construct(private readonly Towns $towns) {}

    /**
     * @param  string|null  $own  The governorate whose own channel tells it
     * @return Reading
     */
    public function read(string $title, string $text = '', ?string $own = null): array
    {
        $said = self::speech($title);
        if ($said === null) {
            return ['kind' => 'skip', 'why' => 'speech'];
        }
        $t = Rx::sub(Words::of('sana.not the thing itself'), '', Arabic::norm($said));
        $body = Arabic::norm(mb_substr($text, 0, 520));
        if (Rx::has('[؟?]\s*$', Rx::strip($title)) || Rx::starts('\W*(?:كيف|هل|ماذا|لماذا)(?!\w)', Arabic::norm($title))) {
            return ['kind' => 'skip', 'why' => 'question'];
        }
        if (Rx::has(Rx::word(Words::of('sana.event')), $t)) {
            return ['kind' => 'skip', 'why' => 'event'];
        }
        $quiet = Rx::word(Words::of('sana.quiet'));
        if (Rx::has($quiet, $t)) {
            $t = self::civil($t);
            if (Rx::has($quiet, $t)) {
                return ['kind' => 'quiet'];
            }
        }
        $words = Rx::words($t);
        $governorates = $this->governoratesOf($words, $t, $text, $body, $own);
        $parts = array_map(Arabic::norm(...), Rx::split('\.{2,}|…'.(Rx::starts('\W*بعد ', $said) ? '|،' : ''), $said));
        // 'To help families return.. rubble removal goes on': the first part is the purpose, not what happened
        $purpose = count($parts) > 1 && Rx::starts(Words::of('sana.purpose first'), $parts[0]) !== null;
        $rest = implode(' ', array_slice($parts, 1));
        $head = self::newsOf($purpose && count(Rx::words($rest)) >= 4 ? $rest : $t);
        $thing = self::thingOf($t, $purpose ? $rest : '');
        $state = self::stateOf($head, $t, Arabic::norm($said), $thing);

        return $this->placed($title, $t, $words, $body, $own, $governorates, $thing, $state);
    }

    /**
     * Army engineers who build a bridge for people: the builder's name must not
     * hide the news of the road.
     */
    public static function civil(string $t): string
    {
        $army = Words::of('sana.army');
        if (! Rx::has($army, $t) || ! Rx::has(Words::of('sana.bridge'), $t) || Rx::has(Words::of('sana.mines'), $t)) {
            return $t;
        }
        $t = Rx::sub($army, ' مديريه الخدمات الفنيه ', Rx::sub(Words::of('sana.with the army'), ' ', $t));

        return Rx::strip(Rx::sub('\s+', ' ', Rx::sub(Words::of('sana.army bridge'), '\1', $t)));
    }

    /**
     * Words somebody said are not a change on the ground, unless what follows
     * the name is itself an action. The action, or null.
     */
    public static function speech(string $title): ?string
    {
        $role = Words::of('sana.role');
        $quote = Rx::starts('\s*["“«](.{12,}?)["”»]\s*(.*)', $title);
        if ($quote && Rx::has($role, Arabic::norm((string) $quote->group(2)))) {
            return null;
        }
        $talk = Rx::starts('([^:]{4,130}):\s*(.+)', $title);
        if ($talk && (Rx::has($role, Arabic::norm((string) $talk->group(1))) || count(Rx::words((string) $talk->group(1))) <= 3)) {
            $what = Arabic::norm((string) $talk->group(2));

            // «افتتاح الصالة ليس مشروعاً منفصلاً» speaks about an opening
            return Rx::starts(Words::of('sana.action first'), $what) && ! Rx::has('(?<!\w)ليست?(?!\w)', $what) ? $talk->group(2).' ، '.$talk->group(1) : null;
        }

        return $title;
    }

    /** @return array{0: int|float, 1: string}|null How many, and of what */
    public static function number(string $t): ?array
    {
        return self::numbers($t)[0] ?? null;
    }

    /** @return list<array{0: int|float, 1: string}> */
    public static function numbers(string $t): array
    {
        $out = [];
        foreach (Rx::all(Words::of('sana.number'), $t) as $found) {
            $told = (float) Arabic::digits((string) $found->group(1));
            if ($told >= 1000 && $found->group(2) !== null) {   // «50,000 ألف غرسة»: nobody can say which was meant
                continue;
            }
            $value = $told * match ($found->group(2)) {
                'الف', 'الاف' => 1e3,
                'مليون', 'ملايين' => 1e6,
                default => 1,
            };
            $words = Rx::words((string) $found->group(3));
            $near = ($words[0] ?? '') === 'في' ? 1 : 2;   // «محولة 400 في قرية» counts no villages
            for ($i = 0; $i < min($near, count($words)); $i++) {
                foreach (Words::list('units') as [$unit, $names]) {
                    if ($value >= 2 && Rx::starts("(?:{$names})ا?(?!\w)", implode(' ', array_slice($words, $i)))) {
                        $out[] = [$value === floor($value) ? (int) $value : $value, $unit];
                        break 2;
                    }
                }
            }
        }

        return $out;
    }

    /**
     * A name found through another spelling is shown as the post writes it.
     *
     * @param  array{name: string, said?: string}  $town
     */
    public static function asked(array $town, string $title): string
    {
        if (isset($town['said'])) {
            foreach (Rx::all('\w+', $title) as $word) {
                if (Arabic::norm($word->text) === $town['said']) {
                    return $word->text;
                }
            }
        }

        return $town['name'];
    }

    /**
     * «طريق س - ص» gives both ends. Many villages share a name, so the right
     * pair is in the post's governorate and close together.
     *
     * @param  list<string>  $governorates
     * @return list<array<string, mixed>>|null
     */
    public function road(string $title, array $governorates): ?array
    {
        $dash = Rx::find(Words::of('sana.road with a dash'), $title);
        if ($dash) {
            [$from, $to, $before] = [Arabic::words((string) $dash->group(1)), Arabic::words((string) $dash->group(2)), substr($title, 0, $dash->start)];
        } else {   // written without a dash: 'Homs Salamiyah road'
            $ends = $this->endsWithoutDash($title, $governorates);
            if ($ends === null) {
                return null;
            }
            $at = strpos($title, 'طريق');
            [$from, $to, $before] = [...$ends, $at === false ? mb_substr($title, 0, -1) : substr($title, 0, $at)];
        }
        if (Rx::has(Words::of('sana.beside a road'), $before)) {
            return null;   // a bridge ON the road is not the road
        }
        $pairs = [];
        foreach ($this->ends($from, $governorates) as $a) {
            foreach ($this->ends($to, $governorates) as $b) {
                if ($a['id'] !== $b['id']) {
                    $pairs[] = [hypot(($a['at'][0] - $b['at'][0]) * 91.3, ($a['at'][1] - $b['at'][1]) * 111.1), $a, $b];
                }
            }
        }
        usort($pairs, fn (array $a, array $b): int => $a[0] <=> $b[0]);
        [$far, $a, $b] = $pairs[0] ?? [0, null, null];
        $cities = $a && $b && $this->isCity($a) && $this->isCity($b);

        return $a === null || $b === null || $far < .6 || $far > 130 && ! $cities ? null : [$a, $b];
    }

    /**
     * @param  list<string>  $words
     * @return list<string>
     */
    private function governoratesOf(array $words, string $t, string $text, string $body, ?string $own): array
    {
        $found = $own ? [$own] : $this->towns->governoratesIn($words);
        if ($found === [] && Rx::has('(?:المحافظات|المنطقه) الشرقيه', $t)) {
            $found = ['deir-ez-zor', 'raqqa', 'hasakah'];
        }
        if ($found === []) {
            $from = Rx::starts('\W*([^\-–]{3,16}?)\s*[\-–]\s*سانا', $text);
            $found = $from ? array_values(array_diff($this->towns->governoratesIn(Arabic::words((string) $from->group(1))), ['damascus'])) : [];
            $found = $found ?: array_slice(array_values(array_diff($this->towns->governoratesIn(array_slice(Rx::words($body), 0, 45)), ['damascus'])), 0, 1);
        }
        if ($own === 'damascus' && in_array('rural-damascus', $this->towns->governoratesIn([...$words, ...Rx::words($body)]), true)) {
            return ['damascus', 'rural-damascus'];
        }

        return $found;
    }

    /** The headline up to «after», «in order to»…: what follows is why, not what. */
    private static function newsOf(string $head): string
    {
        $head = implode(' ', Rx::words($head));
        $short = Rx::strip(Rx::sub(Words::of('sana.why'), '', $head));

        return count(Rx::words($short)) >= 2 ? $short : $head;
    }

    private static function thingOf(string $t, string $rest): ?string
    {
        if (Rx::has('حمله (?:ال)?تشجير', $t)) {
            return 'trees';
        }

        $thing = self::firstThing($rest) ?? self::firstThing($t);

        // a warning to the farmers beside a river is about the river
        return $thing === 'farm' && Rx::has('منسوب|فيضان', $t) && Rx::has('(?<!\w)(?:[تي]حذر|تحذير|[تي]نبه|تنبيه|[تي]نوه|تنويه)(?!\w)', $t) ? 'river' : $thing;
    }

    private static function firstThing(string $text): ?string
    {
        $text = str_replace('جسر الشغور', 'الشغور', $text);
        $best = null;
        foreach (Words::list('things') as [$thing, $list]) {
            $found = Rx::find(Rx::word(Words::of($list)), $text);
            if ($found && ($best === null || [$found->start, $thing] < $best)) {
                $best = [$found->start, $thing];
            }
        }

        return $best[1] ?? null;
    }

    private static function state(string $state): string
    {
        return Rx::word(Words::of("states.{$state}"));
    }

    private static function stateOf(string $head, string $t, string $said, ?string $thing): ?string
    {
        $state = self::stateSaid($head, $t, $said, $thing);
        // 'money set aside to repair the road'
        if (! $state && Rx::has(Rx::word('تاهيل|ترميم|صيانه|ازاله|ازيل'), Rx::sub('(?<!\w)(?:بعد|تمهيدا|[تي]قيم) .*', '', $t))) {
            $state = 'begin';
        }
        // 'takes the wheat in again after its repair'
        if (! $state && Rx::has(Words::of('sana.after the repair'), $t)) {
            $state = 'open';
        }
        if ($state === 'begin' && Rx::has('(?<!\w)بعد (?:اعاده )?افتتاحه', $t)) {
            $state = 'open';
        }
        // 'will open within two weeks' is not open yet; 'in service after two months' means the work is over, the opening is not
        if ($state === 'open' && Rx::has(Words::of('sana.in service later'), $t)) {
            $state = 'begin';
        }
        if ($state === 'open' && ! Rx::has(Rx::word(Words::of('sana.finished')), $head) && Rx::has(Words::of('sana.soon'), $head) && ! Rx::has('(?<!\w)(?:بعد|منذ) (?:انقطاع|توقف)', $head)) {
            $state = 'begin';
        }
        // a convoy that sets off is families on their way home
        if ($thing === 'home' && $state === 'begin' && Rx::has(Words::of('sana.return'), $t) && Rx::has('عايل|اسر|نازح', $t)) {
            $state = 'open';
        }

        return $state;
    }

    private static function stateSaid(string $head, string $t, string $said, ?string $thing): ?string
    {
        $need = self::state('need');
        $asks = Rx::has($need, $head) && ! Rx::has(Words::of('sana.visits'), $head) && Rx::has(Words::of('sana.asks'), $head);
        $first = fn (string $pattern): int => Rx::find($pattern, $head)->start ?? PHP_INT_MAX;
        $percent = Rx::find(Words::of('sana.percent'), $head);
        $starts = Rx::word(Words::of('sana.launch'));

        return match (true) {
            ! $asks && Rx::has(Words::of('sana.almost'), $said) => 'begin',   // almost done is not done
            $thing === 'road' && Rx::has('(?<!\w)[تي]عزل(?!\w)', $t),
            Rx::starts(Words::of('sana.out of service'), $head) !== null => 'stop',
            $asks => 'need',
            Rx::has('(?<!\w)[تي]بحث(?:ان|ون)?(?!\w)', $head) => 'plan',
            Rx::starts(Words::of('sana.back or opened'), $head) !== null,
            Rx::has(Words::of('sana.closed road opened'), $head),
            Rx::starts(Words::of('sana.concluded'), $t) !== null => 'open',
            Rx::has(Words::of('sana.launches a project'), $head) => 'begin',
            Rx::has(Words::of('sana.gets ready'), $head) => 'plan',
            Rx::starts(Words::of('sana.collapsed'), $head) !== null => 'stop',
            $first($starts) < min($first(self::state('open')), $first(self::state('plan')), $first(self::state('stop')), $first(self::state('warn')))
                && ! Rx::has(Words::of('sana.launch that is the thing'), $head),
            $percent && (int) $percent->group(1) < 100 && Rx::has(Words::of('sana.done by'), $head),
            Rx::starts(Words::of('sana.goes on'), $head) !== null,
            // 'goes on installing' is not installed
            Rx::has(Words::of('sana.under way'), $head) && ! Rx::has(Rx::word(Words::of('sana.finished or opened')), $head) => 'begin',
            Rx::has(Rx::word(self::FINISHED), $head) && ! Rx::starts($need, $head) => 'open',
            ! Rx::starts('\W*(?:توقيع|توقع)', $head) && Rx::starts(Words::of('sana.project first'), $head) && ! Rx::has($need, $head) && ! Rx::has(Words::of('sana.opened'), $head) => 'begin',
            default => array_find(self::STATES, fn (string $state): bool => Rx::has(self::state($state), $head)),
        };
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $governorates
     * @return Reading
     */
    private function placed(string $title, string $t, array $words, string $body, ?string $own, array $governorates, ?string $thing, ?string $state): array
    {
        $road = $this->road($title, $governorates);
        $towns = $this->towns->in($words, $governorates);
        $from = 'title';
        $sites = $thing ? $this->towns->sitesIn(Rx::sub(Words::of('sana.after its opening'), '', $t)) : [];
        if ($sites !== []) {
            $towns = array_map(fn (array $site): array => ['town' => $site, 'same' => 1, 'strong' => true], $sites);
            $governorates = $governorates ?: [$sites[0]['gov']];
        }
        if ($thing === 'home') {
            $home = $this->homeOf($t, $towns, $governorates);
            if ($home === null) {
                return ['kind' => 'look', 'thing' => $thing, 'act' => $state, 'why' => 'home not named'];
            }
            [$towns, $governorates] = $home;
        }
        if ($towns === []) {
            $towns = $this->townsOfTheBody($words, $body, $governorates);
            $from = 'body';
        }
        if (Rx::has(Words::of('sana.leaves a camp'), $t)) {
            [$towns, $governorates] = $this->homeAfterTheCamp($t);
            $thing = 'home';
            $state = Rx::has(Words::of('sana.leaves'), $t) ? 'open' : $state;
            if ($governorates === [] && $towns === []) {
                return ['kind' => 'look', 'thing' => $thing, 'act' => $state, 'why' => 'left a camp, home not named'];
            }
        }
        if (! $own && Rx::has(Rx::word(Words::of('sana.abroad')), $t)) {
            return ['kind' => 'skip', 'why' => 'abroad'];
        }
        $out = ['thing' => $thing, 'act' => $state, 'gov' => $governorates, 'num' => self::number($t)];
        if ($thing === 'weather' && $state === 'warn' && $towns === []) {
            $warned = $this->towns->governoratesIn($words) ?: array_keys(Towns::GOVERNORATES);

            return [...$out, 'kind' => 'gov', 'places' => array_map($this->towns->governorate(...), $warned)];
        }
        if ($thing === 'weather' && ($state === 'begin' || $state === 'open')) {
            $out['thing'] = $thing = 'river';
        }
        if (! $thing || $governorates === [] && $towns === [] && ! $road) {
            return ['kind' => 'skip', 'why' => 'nothing on the map', 'thing' => $thing, 'act' => $state];
        }
        if (! $state || self::isCount($t, $thing, $state) || $thing === 'home' && $state === 'stop') {
            return [...$out, 'kind' => 'look'];
        }

        return $this->drawn($out, $title, $t, $words, $body, $own, $governorates, $towns, $from, $road);
    }

    /**
     * @param  Reading  $out
     * @param  list<string>  $words
     * @param  list<string>  $governorates
     * @param  list<array{town: array<string, mixed>, same: int, strong: bool}>  $towns
     * @param  list<array<string, mixed>>|null  $road
     * @return Reading
     */
    private function drawn(array $out, string $title, string $t, array $words, string $body, ?string $own, array $governorates, array $towns, string $from, ?array $road): array
    {
        if ($out['thing'] === 'school' && $out['act'] === 'open') {
            if (Rx::has('محروقات|مازوت|وقود|تدفيه', $t)) {
                $out = [...$out, 'thing' => 'fuel', 'act' => 'begin'];   // fuel for the schools, not schools that open
            } elseif (Rx::has(Words::of('sana.things for schools'), $t)) {
                $out['act'] = 'begin';
            }
        }
        if ($road) {
            $out['road'] = array_map(fn (array $town): array => ['name' => $town['name'], 'at' => $town['at']], $road);
        }
        $wide = $from === 'body' && $governorates !== [] && ! $road && $this->isManyPlaces($t, $words, count($towns));
        if ($wide) {
            $towns = [];
        }
        $seen = [];
        foreach ($towns as $i => $found) {
            if ($found['strong'] || $from === 'title' || $i === 0) {
                $seen[$found['town']['id']] ??= $found;
            }
        }
        $towns = array_slice(array_values($seen), 0, 8);
        if ($towns !== []) {
            $sure = array_values(array_filter($towns, fn (array $found): bool => $found['same'] === 1));

            return [...$out, 'kind' => $sure ? 'town' : 'ask', 'src' => $from, 'places' => array_map(fn (array $found): array => [
                'id' => $found['town']['id'], 'name' => self::asked($found['town'], $title), 'gov' => $found['town']['gov'], 'at' => $found['town']['at'],
            ], $sure ?: array_slice($towns, 0, 1))];
        }
        if ($governorates === []) {
            return [...$out, 'kind' => 'country'];
        }
        $cities = $wide ? [] : ($own === 'damascus' && $governorates === ['damascus'] ? ['damascus'] : $this->citiesSaid($words, $body, $governorates));

        return [...$out, 'kind' => $cities ? 'city' : 'gov', 'places' => array_map($this->towns->governorate(...), $cities ?: $governorates)];
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $governorates
     * @return list<string> The governorates whose city itself is meant
     */
    private function citiesSaid(array $words, string $body, array $governorates): array
    {
        $said = implode(' ', [...$words, ...array_slice(Rx::words($body), 0, 60)]);

        return array_values(array_filter($governorates, fn (string $id): bool => $this->towns->city($id) !== null
            && Rx::has(Words::of('sana.in the city').implode(' ', $this->towns->governorateWords($id)).'(?!\w)', $said)));
    }

    /** @param list<string> $words */
    private function isManyPlaces(string $t, array $words, int $found): bool
    {
        $many = Rx::find(Words::of('sana.many places'), $t);
        if (! $many) {
            return false;
        }
        $said = Arabic::digits((string) $many->group(1));
        $count = ctype_digit($said) ? (int) $said : self::SMALL[mb_substr($said, 0, 3)];

        return $found < $count && $this->towns->governoratesIn($words) !== [];
    }

    /** A count of a season, a hospital's operations: no change at one place. */
    private static function isCount(string $t, string $thing, string $state): bool
    {
        return $thing !== 'home' && ($state === 'open' || $state === 'begin') && Rx::has(Words::of('sana.count'), $t) && Rx::has('\d', mb_substr($t, 0, 60))
            || Rx::has('(?<!\w)(?:نجح|اجراء اول عمليه)', $t);
    }

    /**
     * Families on their way: only the end of the road counts, never the place
     * they left. Null when the headline does not name their home.
     *
     * @param  list<array{town: array<string, mixed>, same: int, strong: bool}>  $towns
     * @param  list<string>  $governorates
     * @return array{0: list<array{town: array<string, mixed>, same: int, strong: bool}>, 1: list<string>}|null
     */
    private function homeOf(string $t, array $towns, array $governorates): ?array
    {
        if (Rx::has('عايل|اسره|اسر ', $t) && Rx::has(Words::of('sana.from here to there'), $t)) {
            $end = array_slice(Rx::split(Words::of('sana.to'), $t), -1)[0];
            $names = Rx::sub(Words::of('sana.wide words first'), '', Rx::sub(Words::of('sana.wide words'), ' ', $end));
            $home = array_values(array_filter($this->towns->in(['مدينه', ...Rx::words($names)], null), self::isOne(...)));
            $wide = $this->towns->governoratesIn(Rx::words($end));
            // 'the displaced of Ras al-Ayn .. to their homes'
            if ($home === [] && $wide === [] && $own = Rx::find(Words::of('sana.displaced of'), $t)) {
                $home = $this->firstTown((string) $own->group(1));
            }
            $towns = array_slice($home, 0, 3);
            $governorates = self::governoratesOfTowns($towns) ?: $wide;

            return $towns === [] && $governorates === [] ? null : [$towns, $governorates];
        }
        // families go home 'to Ras al-Ayn'
        if ($towns === [] && $governorates === [] && $to = Rx::find(Words::of('sana.to a town'), $t)) {
            $towns = $this->firstTown((string) $to->group(1));
            $governorates = array_column(array_column($towns, 'town'), 'gov');
        }

        return [$towns, $governorates];
    }

    /** @return array{0: list<array{town: array<string, mixed>, same: int, strong: bool}>, 1: list<string>} */
    private function homeAfterTheCamp(string $t): array
    {
        $to = Rx::words((string) Rx::find(Words::of('sana.camp to'), $t)?->group(1));
        $towns = $to ? $this->towns->in($to, null) : [];
        if ($towns === []) {
            $names = Rx::sub(Words::of('sana.wide words of a home'), ' ', implode(' ', $to));
            $towns = array_slice(array_values(array_filter($this->towns->in(['مدينه', ...Rx::words($names)], null), self::isOne(...))), 0, 3);
        }

        return [$towns, $this->towns->governoratesIn($to)];
    }

    /**
     * The headline may name a village the list does not have; then the towns of
     * the text are only its neighbours.
     *
     * @param  list<string>  $words
     * @param  list<string>  $governorates
     * @return list<array{town: array<string, mixed>, same: int, strong: bool}>
     */
    private function townsOfTheBody(array $words, string $body, array $governorates): array
    {
        $cities = array_map(fn (string $id): string => $this->towns->governorateWords($id)[0], array_keys(Towns::GOVERNORATES));
        foreach (array_slice($words, 0, -1) as $i => $word) {
            if (Towns::isOneOf($word, [...Towns::STRONG, 'محطه', 'بير']) && ! Towns::isOneOf($words[$i + 1], $cities)) {
                if (! Rx::starts(Words::of('sana.not a village'), $words[$i + 1])) {
                    return [];
                }
                break;
            }
        }

        return array_values(array_filter($this->towns->in(Rx::words($body), $governorates), fn (array $found): bool => $found['strong']));
    }

    /** @return list<array{town: array<string, mixed>, same: int, strong: bool}> */
    private function firstTown(string $words): array
    {
        return array_values(array_filter(array_slice($this->towns->in(['مدينه', ...Rx::words($words)], null), 0, 1), self::isOne(...)));
    }

    /** @param array{same: int} $found */
    private static function isOne(array $found): bool
    {
        return $found['same'] === 1;
    }

    /**
     * @param  list<array{town: array<string, mixed>, same: int, strong: bool}>  $towns
     * @return list<string>
     */
    private static function governoratesOfTowns(array $towns): array
    {
        return array_values(array_unique(array_column(array_column($towns, 'town'), 'gov')));
    }

    /**
     * @param  list<string>  $governorates
     * @return array{0: list<string>, 1: list<string>}|null
     */
    private function endsWithoutDash(string $title, array $governorates): ?array
    {
        $found = Rx::find('(?<!\w)طريق ((?:\w+ ?){2,6})', Arabic::norm($title));
        $words = Rx::words((string) $found?->group(1));
        foreach ([3, 2, 1] as $a) {
            foreach ([3, 2, 1] as $b) {
                if (count($words) < $a + $b) {
                    continue;
                }
                [$from, $to] = [array_slice($words, 0, $a), array_slice($words, $a, $b)];
                $city = $this->towns->isGovernorate($from);
                if (($city || $this->size($from, $governorates) >= 1000)
                    && ($this->towns->isGovernorate($to) || $this->size($to, $governorates) >= 1000 || $city && $this->size($to, []) >= 20000)
                    && ($a > 1 || ! $this->towns->isEveryday($from[0])) && ($b > 1 || ! $this->towns->isEveryday($to[0]) || $city)) {
                    return [$from, $to];
                }
            }
        }

        return null;
    }

    /**
     * @param  list<string>  $name
     * @param  list<string>  $governorates
     */
    private function size(array $name, array $governorates): int|float
    {
        return max([0, ...array_column($this->towns->named($name, $governorates), 'pop')]);
    }

    /**
     * The towns one end of a road can be.
     *
     * @param  list<string>  $words
     * @param  list<string>  $governorates
     * @return list<array<string, mixed>>
     */
    private function ends(array $words, array $governorates): array
    {
        foreach ([3, 2, 1] as $size) {
            $name = array_slice($words, 0, $size);
            if (count($name) < $size) {
                continue;
            }
            foreach (array_keys(Towns::GOVERNORATES) as $id) {
                if ($this->towns->governorateWords($id) === $name) {
                    return array_values(array_filter([$this->towns->city($id)]));
                }
            }
            $towns = ($governorates ? $this->towns->named($name, $governorates) : []) ?: $this->towns->named($name);
            if ($towns !== []) {
                $least = max(array_column($towns, 'pop')) / 8;

                return array_values(array_filter($towns, fn (array $town): bool => $town['pop'] >= $least));
            }
        }

        return [];
    }

    /** @param array<string, mixed> $town */
    private function isCity(array $town): bool
    {
        return ($this->towns->city($town['gov'])['id'] ?? null) === $town['id'];
    }
}
