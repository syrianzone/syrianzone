<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Governorates\GovernorateDataService;
use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use Illuminate\Http\Request;

/** /governorates/{id}: overview, governor, prayer, transit, crossings, places and numbers for one Syrian governorate. */
final class GovernoratePreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    public static function cardType(): string
    {
        return 'governorate';
    }

    public static function fallbackCard(): string
    {
        return 'governorates';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/governorates/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $gov = Facts::governorate($m[1]);
        if ($gov === null) {
            return null;
        }

        $id = (string) $gov['id'];
        $nameAr = (string) $gov['name_ar'];
        $nameEn = (string) $gov['name_en'];
        $centreAr = GovernorateDataService::centreAr($id);
        $canonicalPath = '/governorates/'.$id;
        $base = rtrim((string) config('seo.base_url'), '/');
        $canonicalUrl = $base.$canonicalPath;

        $description = "دليل محافظة {$nameAr} في سوريا (مركزها {$centreAr}): السكان، والمحافظ الحالي، وأرقام الطوارئ والأمن العام والدفاع المدني، ومواقيت الصلاة، والمواصلات والمعابر.";

        $iconPath = GovernorateDataService::iconPath($id, true);

        $mainEntity = array_filter([
            '@type' => 'AdministrativeArea',
            'name' => 'محافظة '.$nameAr,
            'alternateName' => $nameEn.' Governorate',
            'url' => $canonicalUrl,
            'image' => $iconPath,
            'geo' => [
                '@type' => 'GeoCoordinates',
                'latitude' => (float) $gov['lat'],
                'longitude' => (float) $gov['lng'],
            ],
            'containedInPlace' => [
                '@type' => 'Country',
                'name' => 'الجمهورية العربية السورية',
                'alternateName' => 'Syria',
            ],
        ], fn (mixed $v): bool => $v !== null && $v !== '');

        $seoContext = [
            'governor' => null,
            'population' => null,
            'area_sqkm' => null,
            'national_emergency' => [],
            'phonebook' => [],
            'has_imsakiya' => false,
        ];

        try {
            $seoContext = app(GovernorateDataService::class)->seoContextFor($id);
        } catch (\Throwable) {
            // Never break metadata resolution if database lookups fail.
        }

        $extraGraph = [];
        $governor = $seoContext['governor'];
        if (is_array($governor)) {
            $sameAs = null;
            if (is_string($governor['source_url']) && str_starts_with($governor['source_url'], 'https://')) {
                $sameAs = $governor['source_url'];
            }

            $portrait = $governor['portrait_url'];
            if (is_string($portrait) && $portrait !== '' && str_starts_with($portrait, '/')) {
                $portrait = $base.$portrait;
            }

            $extraGraph[] = array_filter([
                '@type' => 'Person',
                '@id' => $canonicalUrl.'#governor',
                'name' => $governor['name_ar'],
                'jobTitle' => $governor['title_ar'],
                'url' => $governor['slug'] ? $base.'/govtcvs/'.$governor['slug'] : null,
                'image' => $portrait ?: null,
                'sameAs' => $sameAs,
                'worksFor' => [
                    '@type' => 'GovernmentOrganization',
                    '@id' => $canonicalUrl.'#organization',
                    'name' => 'محافظة '.$nameAr,
                ],
            ], fn (mixed $v): bool => $v !== null && $v !== '');
        }

        $contactPoints = $this->buildContactPoints(
            $nameAr,
            $seoContext['national_emergency'],
            $seoContext['phonebook'],
        );

        if ($contactPoints !== []) {
            $extraGraph[] = [
                '@type' => 'GovernmentOrganization',
                '@id' => $canonicalUrl.'#organization',
                'name' => 'محافظة '.$nameAr,
                'url' => $canonicalUrl,
                'areaServed' => [
                    '@type' => 'AdministrativeArea',
                    'name' => 'محافظة '.$nameAr,
                ],
                'contactPoint' => $contactPoints,
            ];
        }

        $extraGraph[] = $this->faqEntity(
            $canonicalUrl,
            $nameAr,
            $centreAr,
            $seoContext + [
                'national_id_prefix' => (string) ($gov['national_id_prefix'] ?? preg_replace('/^SY/i', '', (string) ($gov['pcode'] ?? ''))),
            ],
        );

        return new Preview(
            title: 'محافظة '.$nameAr.': السكان والمحافظ وأرقام الطوارئ ومواقيت الصلاة | محافظات سوريا',
            shareTitle: 'محافظة '.$nameAr,
            description: $description,
            canonicalPath: $canonicalPath,
            image: $this->describe($gov)->url(),
            parent: ['/governorates', 'محافظات سوريا'],
            mainEntity: $mainEntity,
            extraGraph: $extraGraph,
        );
    }

    /**
     * Build Schema.org ContactPoint entries for national emergency shortcodes and
     * top local governorate security/service numbers.
     *
     * @param  list<array{name_ar: string, number: string}>  $nationalEmergency
     * @param  list<array{name_ar: string, number: string}>  $localPhonebook
     * @return list<array<string, mixed>>
     */
    private function buildContactPoints(string $nameAr, array $nationalEmergency, array $localPhonebook): array
    {
        $points = [];

        foreach (array_slice($nationalEmergency, 0, 8) as $item) {
            $points[] = [
                '@type' => 'ContactPoint',
                'contactType' => 'emergency',
                'name' => $item['name_ar'],
                'telephone' => $item['number'],
                'areaServed' => 'محافظة '.$nameAr,
                'availableLanguage' => ['ar'],
            ];
        }

        foreach (array_slice($localPhonebook, 0, 5) as $item) {
            $points[] = [
                '@type' => 'ContactPoint',
                'contactType' => 'customer service',
                'name' => $item['name_ar'],
                'telephone' => $item['number'],
                'areaServed' => 'محافظة '.$nameAr,
                'availableLanguage' => ['ar'],
            ];
        }

        return $points;
    }

    /**
     * Build a Schema.org `FAQPage` node (`#faq`) with verified governorate-specific Q&As.
     *
     * @param  array{
     *     governor: ?array{name_ar: string, title_ar: string},
     *     population: ?array{value: int, year: ?string, period_ar?: ?string, source_ar?: ?string},
     *     area_sqkm: ?int,
     *     national_emergency: list<array{name_ar: string, number: string}>,
     *     phonebook: list<array{name_ar: string, number: string}>,
     *     has_imsakiya: bool
     * }  $context
     * @return array<string, mixed>
     */
    private function faqEntity(string $canonicalUrl, string $nameAr, string $centreAr, array $context): array
    {
        $items = [];

        // 1. Emergency, security, and local service numbers
        $localCount = count($context['phonebook']);
        $emergencyAnswer = "تعمل أرقام الطوارئ والشكاوى السريعة الموحّدة في محافظة {$nameAr} على مدار الساعة: 110 للإسعاف السريع، و112 لشرطة النجدة، و113 للإطفاء والدفاع المدني، و115 لشرطة المرور، و130 لعمليات الأمن الداخلي، و133 للهلال الأحمر العربي السوري، و188 لحرائق الغابات، و119 لشكاوى التموين وحماية المستهلك.";
        if ($localCount > 0) {
            $sampleParts = array_map(
                static fn (array $row): string => $row['name_ar'].' ('.$row['number'].')',
                array_slice($context['phonebook'], 0, 2),
            );
            $samplesText = implode('، و', $sampleParts);
            $countLabel = $this->formatLocalPhoneCount($localCount);
            $emergencyAnswer .= " كما تضم الصفحة {$countLabel} للجهات الأمنية والخدمية في المحافظة، منها: {$samplesText}، إضافة إلى رابط تطبيق استجابة الرسمي لبلاغات الطوارئ ودليل الهاتف السوري.";
        } else {
            $emergencyAnswer .= ' ويمكن تصفح أرقام الجهات الرسمية والخدمية عبر دليل الهاتف السوري أو تقديم البلاغات عبر تطبيق استجابة الرسمي.';
        }

        $items[] = [
            'q' => "ما أرقام الطوارئ والأمن العام والدفاع المدني في محافظة {$nameAr}؟",
            'a' => $emergencyAnswer,
        ];

        // 2. Administrative centre, population, and area
        $population = $context['population'];
        $areaSqKm = $context['area_sqkm'];
        $centreAnswer = "المركز الإداري لمحافظة {$nameAr} هو مدينة {$centreAr}.";
        if (is_array($population) && ($population['value'] ?? 0) > 0) {
            $formattedPop = number_format((int) $population['value']);
            $source = ! empty($population['source_ar']) ? ' وفق تقديرات '.$population['source_ar'] : ' وفق التقديرات';
            $period = $population['period_ar'] ?? null;
            $yearSuffix = $source.(! empty($period) ? " ({$period})" : (! empty($population['year']) ? " ({$population['year']})" : ''));
            $centreAnswer .= " ويُقدَّر عدد سكان المحافظة بنحو {$formattedPop} نسمة{$yearSuffix}.";
        }
        if ($areaSqKm !== null && $areaSqKm > 0) {
            $formattedArea = number_format($areaSqKm);
            $centreAnswer .= " وتبلغ مساحتها التقريبية {$formattedArea} كيلومتراً مربعاً.";
        }

        $items[] = [
            'q' => is_array($population)
                ? "ما المركز الإداري لمحافظة {$nameAr} وكم يبلغ عدد سكانها؟"
                : "ما المركز الإداري لمحافظة {$nameAr} وما مساحتها التقريبية؟",
            'a' => $centreAnswer,
        ];

        // 3. Current governor (when well-sourced)
        $governor = $context['governor'];
        if (is_array($governor)) {
            $items[] = [
                'q' => "من هو محافظ {$nameAr} الحالي؟",
                'a' => "محافظ {$nameAr} الحالي هو {$governor['name_ar']} ({$governor['title_ar']})، وتُحدَّث بيانات المحافظ والنواب والمعاونين استناداً إلى المصادر الرسمية وسجل السير الذاتية للمسؤولين.",
            ];
        }

        // 4. National ID civil-registry governorate prefix
        $nationalIdPrefix = trim((string) ($context['national_id_prefix'] ?? ''));
        if ($nationalIdPrefix !== '') {
            $items[] = [
                'q' => "ما هو رمز محافظة {$nameAr} في الرقم الوطني السوري؟",
                'a' => "رمز محافظة {$nameAr} في الرقم الوطني السوري هو {$nationalIdPrefix}، ويمثّل أول رقمين من الرقم الوطني للقيود المدنية المُنشأة في المحافظة قبل تطبيق نظام أمانة سورية الواحدة بموجب القانون رقم 13 لعام 2021، علماً بأن القيود المسجّلة لأول مرة بعد تطبيق النظام الموحّد قد لا تحمل رمز محافظة محدّداً.",
            ];
        }

        // 5. Prayer times, Ramadan imsakiya, and transit links
        $prayerClause = $context['has_imsakiya']
            ? 'مواقيت الصلاة اليومية والجدول الشهري واتجاه القبلة وإمساكية شهر رمضان المبارك'
            : 'مواقيت الصلاة اليومية والجدول الشهري واتجاه القبلة';
        $items[] = [
            'q' => "أين أجد مواقيت الصلاة والمواصلات في محافظة {$nameAr}؟",
            'a' => "توفر صفحة محافظة {$nameAr} {$prayerClause}، إضافة إلى خطوط المواصلات العامة والمعابر الحدودية والأماكن المسجّلة في المحافظة.",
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

    private function formatLocalPhoneCount(int $count): string
    {
        if ($count === 1) {
            return 'رقماً محلياً واحداً';
        }
        if ($count === 2) {
            return 'رقمين محليين';
        }
        $mod100 = $count % 100;
        if ($mod100 >= 3 && $mod100 <= 10) {
            return "{$count} أرقام محلية";
        }
        if ($mod100 === 0 || $mod100 === 1 || $mod100 === 2) {
            return "{$count} رقم محلي";
        }

        return "{$count} رقماً محلياً";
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
        $nameAr = (string) $gov['name_ar'];
        $centreAr = GovernorateDataService::centreAr($id);

        return new RecordCard(self::cardType(), $id, [
            'kind' => 'split',
            'url' => $this->address('/governorates/'.$id),
            'kicker' => ['icon' => 'governorates', 'label' => 'محافظات سوريا'],
            'pills' => [
                ['label' => 'مركزها '.$centreAr],
            ],
            'title' => 'محافظة '.$nameAr,
            'subtitle' => 'السكان · المحافظ · أرقام الطوارئ · مواقيت الصلاة والخدمات',
            // The governorate filled on the map of Syria.
            'art' => ['type' => 'map', 'highlight' => $id],
        ]);
    }
}
