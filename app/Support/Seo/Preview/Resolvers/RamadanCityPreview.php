<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/** /muslim/ramadan and /muslim/ramadan/{city}: Ramadan 1448 / 2027 imsakiya for Syria and each governorate. */
final class RamadanCityPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const SYRIAN_MONTHS_AR = [
        1 => 'كانون الثاني',
        2 => 'شباط',
        3 => 'آذار',
        4 => 'نيسان',
        5 => 'أيار',
        6 => 'حزيران',
        7 => 'تموز',
        8 => 'آب',
        9 => 'أيلول',
        10 => 'تشرين الأول',
        11 => 'تشرين الثاني',
        12 => 'كانون الأول',
    ];

    public static function cardType(): string
    {
        return 'ramadan';
    }

    public static function fallbackCard(): string
    {
        return 'ramadan';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        $base = rtrim((string) config('seo.base_url'), '/');

        if ($path === '/muslim/ramadan') {
            $fixed = SeoMeta::fixedPage('/muslim/ramadan');
            if ($fixed === null) {
                return null;
            }

            $imsakiya = $this->imsakiyaData();
            $meta = is_array($imsakiya['meta'] ?? null) ? $imsakiya['meta'] : [];
            $startLabel = self::formatSyrianDate($meta['expected_start_date'] ?? null, '8 شباط 2027');
            $endLabel = self::formatSyrianDate($meta['expected_end_date'] ?? null, '8 آذار 2027');
            $daysCount = is_int($meta['days_count'] ?? null) ? $meta['days_count'] : 29;

            return new Preview(
                title: $fixed->title,
                description: $fixed->description,
                canonicalPath: $fixed->canonicalPath,
                image: $fixed->image,
                type: $fixed->type,
                noindex: $fixed->noindex,
                schema: $fixed->schema,
                parent: $fixed->parent,
                sharePath: $fixed->sharePath,
                shareTitle: $fixed->shareTitle,
                published: $fixed->published,
                modified: $fixed->modified,
                mainEntity: $fixed->mainEntity,
                extraGraph: [$this->faqEntity($base.'/muslim/ramadan', null, $startLabel, $endLabel, $daysCount, null, null)],
                breadcrumbLabel: $fixed->breadcrumbLabel,
                parents: $fixed->parents,
            );
        }

        if (! preg_match('#^/muslim/ramadan/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $gov = Facts::governorate($m[1]);
        if ($gov === null) {
            return null;
        }

        $cityId = (string) $gov['id'];
        $cityName = (string) $gov['name_ar'];

        $imsakiya = $this->imsakiyaData();
        $meta = is_array($imsakiya['meta'] ?? null) ? $imsakiya['meta'] : [];
        $startLabel = self::formatSyrianDate($meta['expected_start_date'] ?? null, '8 شباط 2027');
        $endLabel = self::formatSyrianDate($meta['expected_end_date'] ?? null, '8 آذار 2027');
        $daysCount = is_int($meta['days_count'] ?? null) ? $meta['days_count'] : 29;

        $day1 = $imsakiya['governorates'][$cityId][0] ?? null;
        $day1Fajr = is_array($day1) && is_string($day1['fajr'] ?? null) && $day1['fajr'] !== '' ? $day1['fajr'] : null;
        $day1Maghrib = is_array($day1) && is_string($day1['maghrib'] ?? null) && $day1['maghrib'] !== '' ? $day1['maghrib'] : null;

        $description = $day1Fajr !== null && $day1Maghrib !== null
            ? 'إمساكية رمضان 1448 هـ / 2027 م في '.$cityName.' بتوقيت سوريا (غرة الشهر المتوقعة '.$startLabel.'، فجر اليوم الأول '.$day1Fajr.' والإفطار '.$day1Maghrib.'): جدول الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء يومياً مع عدّاد حي ونسخة للطباعة.'
            : 'إمساكية شهر رمضان المبارك 1448 هـ / 2027 م في '.$cityName.' بتوقيت سوريا: جدول الإمساك والفجر والشروق والظهر والعصر والمغرب (الإفطار) والعشاء يومياً مع عدّاد حي ونسخة للطباعة.';

        return new Preview(
            title: 'إمساكية رمضان 1448 / 2027 في '.$cityName.': مواعيد الإمساك والإفطار والفجر والمغرب',
            shareTitle: 'إمساكية رمضان 2027 في '.$cityName,
            description: $description,
            canonicalPath: '/muslim/ramadan/'.$cityId,
            image: $this->describe($gov)->url(),
            parent: ['/muslim/ramadan', 'إمساكية رمضان 1448 هـ / 2027 م'],
            extraGraph: [$this->faqEntity($base.'/muslim/ramadan/'.$cityId, $cityName, $startLabel, $endLabel, $daysCount, $day1Fajr, $day1Maghrib)],
        );
    }

    /**
     * Build a Schema.org `FAQPage` node matching the verified Arabic FAQ section
     * rendered on `/muslim/ramadan` and `/muslim/ramadan/{city}`.
     *
     * @return array<string, mixed>
     */
    private function faqEntity(
        string $canonicalUrl,
        ?string $cityNameAr,
        string $startLabel,
        string $endLabel,
        int $daysCount,
        ?string $day1Fajr,
        ?string $day1Maghrib,
    ): array {
        $isCity = $cityNameAr !== null && $cityNameAr !== '';

        $calcQuestion = $isCity
            ? 'كيف تُحسب مواعيد الفجر والمغرب (الإفطار) في إمساكية '.$cityNameAr.'؟'
            : 'كيف تُحسب مواعيد الفجر والمغرب (الإفطار) في إمساكية سوريا؟';

        if ($isCity && $day1Fajr !== null && $day1Maghrib !== null) {
            $calcAnswer = 'تُحسب مواعيد الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء لإحداثيات مركز '.$cityNameAr.' وفق طريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق. وفي اليوم الأول المتوقع يبدأ الفجر الساعة '.$day1Fajr.' ويحين الإفطار (المغرب) الساعة '.$day1Maghrib.'.';
        } elseif ($isCity) {
            $calcAnswer = 'تُحسب مواعيد الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء لإحداثيات مركز '.$cityNameAr.' وفق طريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق (Asia/Damascus).';
        } else {
            $calcAnswer = 'تُحسب مواعيد الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء لكل محافظة وفق إحداثيات مركزها وطريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق (Asia/Damascus).';
        }

        $printQuestion = $isCity
            ? 'كيف أطبع إمساكية رمضان 1448 هـ / 2027 م في '.$cityNameAr.'؟'
            : 'هل تتوفر نسخة قابلة للطباعة من إمساكية كل محافظة؟';

        $printAnswer = $isCity
            ? 'اضغط زر «طباعة الإمساكية» أعلى الجدول للحصول على نسخة منسّقة للطباعة أو الحفظ بصيغة PDF، كما يمكنك متابعة أوقات الأذان اليومية والعدّاد الحي في صفحة مواقيت الصلاة في '.$cityNameAr.'.'
            : 'نعم، اختر محافظتك من القائمة أعلاه لفتح جدول الشهر الكامل، ثم اضغط زر «طباعة الإمساكية» للحصول على نسخة منسّقة للطباعة أو الحفظ بصيغة PDF.';

        $items = [
            [
                'q' => 'متى يبدأ شهر رمضان 1448 هـ / 2027 م في سوريا؟',
                'a' => 'تشير الحسابات الفلكية إلى أن غرة شهر رمضان 1448 هـ توافق يوم الاثنين '.$startLabel.'، ويستمر الشهر '.$daysCount.' يوماً حتى '.$endLabel.'. وتبقى بداية الصيام ونهايته خاضعتين لإعلان تحرّي الهلال الرسمي في سوريا، فقد يتقدم اليوم الأول أو يتأخر يوماً واحداً.',
            ],
            [
                'q' => 'ما الفرق بين وقت الإمساك ووقت صلاة الفجر في الإمساكية؟',
                'a' => 'وقت الإمساك تنبيه احتياطي يسبق أذان الفجر بعشر دقائق لتذكير الصائم بقرب انتهاء وقت السحور، أما بداية الصيام شرعياً فتكون عند طلوع الفجر الصادق (وقت أذان الفجر).',
            ],
            [
                'q' => $calcQuestion,
                'a' => $calcAnswer,
            ],
            [
                'q' => $printQuestion,
                'a' => $printAnswer,
            ],
        ];

        $questions = array_map(
            static fn (array $item): array => [
                '@type' => 'Question',
                'name' => $item['q'],
                'acceptedAnswer' => [
                    '@type' => 'Answer',
                    'text' => $item['a'],
                ],
            ],
            $items,
        );

        return [
            '@type' => 'FAQPage',
            '@id' => $canonicalUrl.'#faq',
            'mainEntity' => $questions,
        ];
    }

    /** @return array<string, mixed> */
    private function imsakiyaData(): array
    {
        try {
            return Facts::imsakiya(1448);
        } catch (\Throwable) {
            return [];
        }
    }

    private static function formatSyrianDate(mixed $isoDate, string $fallback): string
    {
        if (! is_string($isoDate) || ! preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $isoDate, $m)) {
            return $fallback;
        }

        $month = self::SYRIAN_MONTHS_AR[(int) $m[2]] ?? null;
        if ($month === null) {
            return $fallback;
        }

        return ((int) $m[3]).' '.$month.' '.$m[1];
    }

    public function card(string $key): ?RecordCard
    {
        if ($key === '' || ! preg_match('/^[a-z0-9-]+$/', $key)) {
            return null;
        }

        $gov = Facts::governorate($key);

        return $gov === null ? null : $this->describe($gov);
    }

    /** @param  array<string, mixed>  $gov */
    private function describe(array $gov): RecordCard
    {
        $id = (string) $gov['id'];
        $image = $this->photoFor($id);

        $model = [
            'kind' => 'photo',
            'url' => $this->address('/muslim/ramadan/'.$id),
            'kicker' => ['icon' => 'muslim', 'label' => 'الركن الإسلامي'],
            'pills' => [
                ['label' => 'رمضان 1448 هـ / 2027 م', 'glyph' => 'Calendar'],
                ['label' => (string) $gov['name_ar'], 'glyph' => 'MapPin'],
            ],
            'title' => 'إمساكية رمضان 2027 في '.$gov['name_ar'],
            'art' => ['type' => 'icon', 'icon' => 'muslim'],
        ];

        if ($image !== null) {
            $model['photo'] = $image;
        }

        return new RecordCard(self::cardType(), $id, $model, $image !== null ? 'jpg' : 'png');
    }

    private function photoFor(string $governorateId): ?string
    {
        try {
            $images = Facts::ramadanImages();
        } catch (\Throwable) {
            return null;
        }

        $file = $images[$governorateId]['file'] ?? null;
        if (! is_string($file) || $file === '') {
            return null;
        }

        return is_file(public_path(ltrim($file, '/'))) ? $file : null;
    }
}
