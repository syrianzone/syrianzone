<?php

namespace App\Services\NewsMap\Reading;

/**
 * Reads an official post again with what another collector (Jard) says about
 * it: a plain headline, the places it names, and that it is about works. The
 * words shown stay the channel's own; the hint only helps to understand them.
 *
 * A post is taken when our rules find the news under the plain headline, or
 * when the hint decides between our two readers.
 *
 * @phpstan-type Hint array{headline: string, places: list<string>, governorates: list<string>, works: bool}
 * @phpstan-type Reading array<string, mixed>
 */
final class HintedReader
{
    /** The collector's names of governorates => ours. */
    private const GOVERNORATES = ['rif_damascus' => 'rural-damascus', 'deir_ez_zor' => 'deir-ez-zor', 'suwayda' => 'sweida'];

    /** States that need the channel's own clear words. */
    private const NEEDS_BOTH = ['stop', 'warn', 'move', 'need'];

    private const NOTHING_CHANGED = 'متجر|معرض|مهرجان|احتفال|مسابقه|بطوله|زياره|جوله|تفقدي|(?:ي|ت)تفقد|خدمات متكامله|تبرع|بلسم|كرت|بسطات|بازار|اسواق الخير|تسريع|حمله نظافه|حمله تنظيف|سلل|سله غذائيه'
        .'|وجبات|دوره تدريبيه|ورشه عمل|محاضره|مذكره تفاهم|فرص عمل|ارساء|(?<!\w)(?:و)?(?:مول|فندق|فنادق)(?!\w)|سياحي|استعدادات|خطه توسيع|الاداره المتكامله|(?:رفع|مسح) (?:ال)?(?:مساحي|طبوغرافي)|دراسات فنيه|(?<!\w)اراء(?!\w)|الاسبوع (?:المقبل|القادم)|الالكتروني|منصه|تطبيق|عمليه ساد|عمليات|امتحان|حمله طبيه|رصد ملوثات|اهميته|لقاح|تلقيح|الكشف المبكر|جراحي|استيصال|تعبيه|مفصول|موظف|(?<!\w)كلمه|مشاركه|مجانا|(?<!\w)دراسه';

    private const USUAL_TRAFFIC = 'حركه (?:المسافرين|السفر|الطيران|الملاحه|السفن)|نشاط|مرحله تعافي|حلتها|المعبر المايي|اصلاح السفن';

    private const GATE_CHANGED = 'افتتاح|تاهيل|توسع|صيانه|استيناف|وصول|اول|انطلاق|اطلاق|بدء|تطوير|عوده|انشاء|تدشين|تشغيل|اغلاق|هبوط';

    /** Not finished, whatever else the sentence says. */
    private const NOT_YET = '(?<!\w)(?:قرب|قريبا|وشيك|نحو العوده|شارفت?|استمرار|(?:ي|ت)?تواصل|متابعه|بدء|انطلاق (?:ال)?اعمال|نصف|صب)(?!\w)';

    /** Done, in words that alone say it only here: «after the repair», «the first flight landed». */
    private const DONE = 'اكتملت?|انته(?:ت|ي)|(?:ت|ي)?دخلت?|دخول|(?:ت|ي)?فعلت?|تفعيل|حفر بئر|اول (?:رحله|قطار)|(?:ت|ي)?هبطت?|(?:ت|ي)?رفدت?|رفد|بعد (?:اصلاح|تاهيل|(?:ال)?انتهاء)|نجاح (?:تجربه )?(?:حفر|تشغيل|ضخ)|بدات? (?:\w+ ){0,4}ب?استقبال';

    /** Families who set off for home are on the map from that day, as in the main reader; works on their houses are not. */
    private const GOING_HOME = '(?<!\w)(?:قافله|وصلت|انطلقت) +(?:(?!(?:ال)?(?:اعمال|مواد|ترميم|تاهيل|بناء))\w+ +){0,8}(?:عايله|عايلات|اسره|الاسر)(?!\w)';

    /** Before the word of an opening: it is planned, hoped for or only begun. «لإعادة التشغيل» says the same with one letter. */
    private const TO_COME = '(?<!\w)[وف]?(?:(?:[تي]بدا|بدات?|ل?بدء|[تي]جهز|[تي]ستعد|اعمال|علي|(?:[تي]|ال)هدف(?:ه)? الي|بهدف|قبل|حتي|حين|خطه|امكانيه|ل?(?:ضمان|دعم|تسهيل|تيسير|تعزيز)|[تي]ضمن|استمراريه) '
        .'|(?:س[يت](?:تم|جري|عاد)|المتوقع|المقرر|تمهيدا) (?:\w+ ){0,5})(?:اعاده )?$|(?<!\w)لاعاده $';

    /** What works leave behind and can be counted. People who met, or whom it serves, are no work at that place. */
    private const WORKS = 'متر|امتار|كم |كيلومتر|م3|م³|طن|محول|جهاز|اجهزه|عمود|اعمده|مصباح|شجره|غرسه|مدرسه|مدارس|منزل|منازل|شقه|بير|ابار|شارع|شوارع|مركز|مراكز';

    /** A roundabout that is planted, not paved. */
    private const PLANTED = 'زراعي|زراعه|الحدائق|خضرا|شجيرات|غراس';

    /** Lines that judge a government or name an armed group; the map tells what changed, not whose fault it was. */
    private const JUDGES = 'البايد|المخلوع|الساقط|(?<!\w)قسد|استعاده السيطره';

    /** A line that only says what for, under which campaign, or what the thing is not: «the opening is no separate project». */
    private const SAYS_NOTHING = '^\W*(?:بهدف|ضمن|في اطار|برعايه|بتوجيه)\W.{0,45}$|(?<!\w)ليست?(?!\w)';

    /** So much of the plain headline must stand in a line of the post, for that line to be shown. */
    private const SAME_WORDS = 0.4;

    /** With less than this no line of the post says it, and nothing is shown. */
    private const FEWEST_WORDS = 0.25;

    public function __construct(private readonly Towns $towns, private readonly GovernorateReader $governorates, private readonly MinistryReader $ministries) {}

    /**
     * Whether the hint brings out news that our reader leaves out by itself.
     *
     * @param  Hint  $hint
     */
    public function adds(string $channel, string $text, array $hint): bool
    {
        return ! GovernorateReader::isDrawn($this->plain($channel, $text)) && $this->read($channel, $text, $hint) !== null;
    }

    /**
     * @param  Hint  $hint
     * @return Reading|null
     */
    public function read(string $channel, string $text, array $hint): ?array
    {
        $own = $this->plain($channel, $text);
        if (GovernorateReader::isDrawn($own)) {
            return $this->withTheCity($this->nearer($own, $hint), $text, $hint);
        }
        $clear = $this->plain($channel, $hint['headline']."\n".$text);
        foreach ([$clear, $own] as $reading) {
            $sure = GovernorateReader::isDrawn($reading);
            $decided = ! $sure && ($reading['why'] ?? null) === GovernorateReader::DISAGREE && $hint['works'] && ! in_array($reading['act'], self::NEEDS_BOTH, true);
            if ($sure || $decided) {
                $reading = $this->nearer([...$reading, 'kind' => $reading['was'] ?? $reading['kind']], $hint);
                $title = self::ownWords($text, $hint['headline']);
                if ($title === null || Rx::has(Rx::ar(self::SAYS_NOTHING), $title)) {
                    return null;
                }
                // «life returns to the streets..» and below it the rubble: the line that is shown says what it is about
                if ($decided && $title !== ($own['title'] ?? null)) {
                    $reading['thing'] = $this->plain($channel, $title)['thing'] ?? $reading['thing'];
                }
                if ($reading['thing'] === 'road' && Rx::has(Rx::ar(self::PLANTED), $hint['headline']) && ! Rx::has(Rx::ar('طريق|شارع|تعبيد|تزفيت'), $hint['headline'])) {
                    $reading['thing'] = 'garden';
                }
                if (! $this->isThere($reading, $hint) || $this->isElsewhere($channel, $reading, $hint) || $this->isAnother($reading, $hint)) {
                    return null;
                }
                if ($reading['act'] === 'open' && (Rx::has(Rx::ar(self::NOT_YET), $hint['headline']) || ($own['act'] ?? null) !== 'open' && ! self::saysOpen($text, $reading['thing']))) {
                    $reading['act'] = 'begin';
                }

                return $this->withTheCity([...$reading, 'title' => $title, 'num' => self::isTold($text, $reading['num']) ? $reading['num'] : null], $text, $hint);
            }
        }

        return null;
    }

    /** @return Reading */
    private function plain(string $channel, string $text): array
    {
        $governorate = Channels::GOVERNORATES[$channel] ?? null;

        return $governorate ? $this->governorates->read($text, $governorate) : $this->ministries->read($text);
    }

    /**
     * The hint names our place too.
     *
     * @param  Reading  $reading
     * @param  Hint  $hint
     */
    private function isThere(array $reading, array $hint): bool
    {
        $named = array_map(self::plainName(...), $hint['places']);
        $governorates = array_map(fn (string $id): string => self::GOVERNORATES[$id] ?? $id, $hint['governorates']);

        return array_any($reading['places'] ?? [], fn (array $place): bool => $reading['kind'] !== 'town' && in_array($place['gov'], $governorates, true)
            || array_any($named, fn (string $name): bool => $name !== '' && (str_contains($name, self::plainName($place['name'])) || str_contains(self::plainName($place['name']), $name))));
    }

    /**
     * A ministry's post is often signed by a branch: when every place the hint
     * names is a town of other governorates, ours is only the signature.
     *
     * @param  Reading  $reading
     * @param  Hint  $hint
     */
    private function isElsewhere(string $channel, array $reading, array $hint): bool
    {
        if ($reading['kind'] === 'town' || isset(Channels::GOVERNORATES[$channel]) || $hint['places'] === []) {
            return false;
        }
        $ours = array_column($reading['places'] ?? [], 'gov');

        return array_all($hint['places'], function (string $name) use ($ours): bool {
            $words = Arabic::words($name);

            return ! $this->towns->isGovernorate($words) && $this->towns->named($words, $ours) === [] && $this->towns->named($words) !== [];
        });
    }

    /**
     * What our word lists have no subject for and would call by another name,
     * and what changes nothing at a place.
     *
     * @param  Reading  $reading
     * @param  Hint  $hint
     */
    private function isAnother(array $reading, array $hint): bool
    {
        $says = fn (string $pattern): bool => Rx::has(Rx::ar($pattern), $hint['headline']);

        return $reading['thing'] === 'river' && $says('نهر عيشه')   // a quarter of Damascus
            || $reading['thing'] === 'school' && $says('نظافه|تنظيف|حقائب|قرطاسيه')
            || $reading['thing'] === 'gate' && ($says(self::USUAL_TRAFFIC) || ! $says(self::GATE_CHANGED))
            || $says(self::NOTHING_CHANGED);
    }

    /**
     * A governorate or its city, when the headline and the hint name one town
     * of it: the town.
     *
     * @param  Reading  $reading
     * @param  Hint  $hint
     * @return Reading
     */
    private function nearer(array $reading, array $hint): array
    {
        if (! in_array($reading['kind'], ['gov', 'city'], true) || count($reading['places'] ?? []) !== 1) {
            return $reading;
        }
        $governorate = $reading['places'][0]['gov'];
        $headline = ' '.implode(' ', Arabic::words($hint['headline'])).' ';
        $towns = [];
        foreach ($hint['places'] as $name) {
            $words = Arabic::words(Rx::sub('^(?:قرية|بلدة|مدينة|ناحية) ', '', $name));
            $found = $this->towns->named($words, [$governorate]);
            if (count($found) === 1 && ! $this->towns->isGovernorate($words) && $found[0]['id'] !== ($this->towns->city($governorate)['id'] ?? null) && Rx::has('(?<!\w)[بلو]?'.preg_quote(implode(' ', $words), '~').'(?!\w)', $headline)) {
                $towns[$found[0]['id']] = ['id' => $found[0]['id'], 'name' => $found[0]['name'], 'gov' => $governorate, 'at' => $found[0]['at']];
            }
        }

        return $towns && count($towns) <= 3 ? [...$reading, 'kind' => 'town', 'places' => array_values($towns)] : $reading;
    }

    /** The channel itself speaks of something finished, opened or back. */
    private static function saysOpen(string $text, string $thing): bool
    {
        $text = Arabic::norm($text);
        if ($thing === 'home' && Rx::has(self::GOING_HOME, $text)) {
            return true;
        }
        $text = Rx::sub('(?<!\w)(?:[تي]بدا|بدات?|بدء) (?=ب?(?:ال)?(?:تشغيل|عوده)(?!\w| (?:ال)?تجريبي))', '', $text);   // buses that begin to run, run
        $finished = implode('|', array_map(Words::of(...), ['posts.carried out', 'posts.opened', 'posts.built', 'posts.installed']));
        $words = [...Rx::all(Rx::word(Words::of('states.open')), $text), ...Rx::all("(?<!\\w)و?(?:{$finished}|".self::DONE.')(?!\w)', $text)];

        return array_any($words, fn (Found $word): bool => ! str_starts_with($word->text, 'ل') && ! Rx::has(self::TO_COME, substr($text, 0, $word->start)));
    }

    /**
     * The hint may add up or round what the channel counts for each town.
     *
     * @param  array{0: int|float, 1: string}|null  $number
     */
    private static function isTold(string $text, ?array $number): bool
    {
        return $number === null || in_array($number, SanaReader::numbers(Arabic::norm($text)), true);
    }

    /**
     * «108 في مدينة القصير، و25 في مدينة حمص»: a governorate's city has the name
     * of the governorate, so the reader finds the other town only. A count of
     * works stands before it: a meeting «في مدينة حمص» is no work there.
     *
     * @param  Reading  $reading
     * @param  Hint  $hint
     * @return Reading
     */
    private function withTheCity(array $reading, string $text, array $hint): array
    {
        $governorates = array_unique(array_column($reading['places'] ?? [], 'gov'));
        $city = $reading['kind'] === 'town' && count($governorates) === 1 ? $this->towns->city($governorates[0]) : null;
        if ($city === null || in_array($city['id'], array_column($reading['places'], 'id'), true)) {
            return $reading;
        }
        $name = implode(' ', $this->towns->governorateWords($governorates[0]));
        $told = Rx::has('\d (?=(?:\w+ ){0,2}(?:'.self::WORKS.'))(?:\w+ ){1,3}في مدينه '.$name.'(?!\w)', Arabic::norm($text)) && in_array(self::plainName($name), array_map(self::plainName(...), $hint['places']), true);

        return $told ? [...$reading, 'places' => [...$reading['places'], ['id' => $city['id'], 'name' => $city['name'], 'gov' => $city['gov'], 'at' => $city['at']]]] : $reading;
    }

    /** The channel's own line that says what the plain headline says; null when none does. */
    private static function ownWords(string $text, string $headline): ?string
    {
        $stems = fn (string $line): array => array_unique(array_map(Arabic::stem(...), Arabic::words($line)));
        $wanted = $stems($headline);
        $best = ChannelPost::headline($text)[0];
        $most = $best === '' || Rx::has(Rx::ar(self::JUDGES), $best) ? 0.0 : count(array_intersect($wanted, $stems($best))) / max(1, count($wanted));
        if ($most >= self::SAME_WORDS) {
            return $best;
        }
        foreach (ChannelPost::lines($text) as $line) {
            foreach (Rx::split('(?<=[^\d])\.\s+', $line) as $part) {
                $same = count(array_intersect($wanted, $stems($part))) / max(1, count($wanted));
                if ($same > $most && ! Rx::has(Rx::ar(self::JUDGES), $part)) {
                    [$most, $best] = [$same, Rx::sub('^\W+|[.\s]+$', '', $part)];
                }
            }
        }

        return $most >= self::FEWEST_WORDS && $best !== '' ? $best : null;
    }

    private static function plainName(string $name): string
    {
        return implode('', Arabic::words($name));
    }
}
