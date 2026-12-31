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
        .'|وجبات|دوره تدريبيه|ورشه عمل|محاضره|مذكره تفاهم|فرص عمل|ارساء|(?<!\w)(?:و)?(?:مول|فندق|فنادق)(?!\w)|سياحي|استعدادات|خطه توسيع|الاداره المتكامله|مسح طبوغرافي|دراسات فنيه|(?<!\w)اراء(?!\w)|الاسبوع (?:المقبل|القادم)|الالكتروني|منصه|تطبيق|عمليه ساد|عمليات|امتحان|حمله طبيه|رصد ملوثات|اهميته|لقاح|تلقيح|الكشف المبكر|جراحي|استيصال|تعبيه|مفصول|موظف|(?<!\w)كلمه|مشاركه|مجانا|(?<!\w)دراسه';

    private const USUAL_TRAFFIC = 'حركه (?:المسافرين|السفر|الطيران|الملاحه|السفن)|نشاط|مرحله تعافي|حلتها|المعبر المايي|اصلاح السفن';

    private const GATE_CHANGED = 'افتتاح|تاهيل|توسع|صيانه|استيناف|وصول|اول|انطلاق|اطلاق|بدء|تطوير|عوده|انشاء|تدشين|تشغيل|اغلاق|هبوط';

    /** Not finished, whatever else the sentence says. */
    private const NOT_YET = '(?<!\w)(?:قرب|قريبا|وشيك|نحو العوده|شارفت?|استمرار|(?:ي|ت)?تواصل|متابعه|بدء|انطلاق (?:ال)?اعمال|نصف|صب)(?!\w)';

    /** A roundabout that is planted, not paved. */
    private const PLANTED = 'زراعي|زراعه|الحدائق|خضرا|شجيرات|غراس';

    /** Lines that judge a government or name an armed group; the map tells what changed, not whose fault it was. */
    private const JUDGES = 'البايد|المخلوع|الساقط|(?<!\w)قسد|استعاده السيطره';

    /** A line that only says what for, or under which campaign. */
    private const SAYS_NOTHING = '^\W*(?:بهدف|ضمن|في اطار|برعايه|بتوجيه)\W.{0,45}$';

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
            return $this->nearer($own, $hint);
        }
        $clear = $this->plain($channel, $hint['headline']."\n".$text);
        foreach ([$clear, $own] as $reading) {
            $sure = GovernorateReader::isDrawn($reading);
            $decided = ! $sure && ($reading['why'] ?? null) === GovernorateReader::DISAGREE && $hint['works'] && ! in_array($reading['act'], self::NEEDS_BOTH, true);
            if ($sure || $decided) {
                $reading = $this->nearer([...$reading, 'kind' => $reading['was'] ?? $reading['kind']], $hint);
                if ($reading['thing'] === 'road' && Rx::has(Rx::ar(self::PLANTED), $hint['headline']) && ! Rx::has(Rx::ar('طريق|شارع|تعبيد|تزفيت'), $hint['headline'])) {
                    $reading['thing'] = 'garden';
                }
                if ($reading['act'] === 'open' && Rx::has(Rx::ar(self::NOT_YET), $hint['headline'])) {
                    $reading['act'] = 'begin';
                }

                $title = $this->isThere($reading, $hint) && ! $this->isElsewhere($channel, $reading, $hint) && ! $this->isAnother($reading, $hint) ? self::ownWords($text, $hint['headline']) : null;

                return $title === null || Rx::has(Rx::ar(self::SAYS_NOTHING), $title) ? null : [...$reading, 'title' => $title];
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
