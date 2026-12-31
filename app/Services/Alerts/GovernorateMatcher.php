<?php

namespace App\Services\Alerts;

use App\Support\ArabicSearch;
use App\Support\Facts;

/**
 * Infers affected Syrian governorates and nationwide coverage from CAP alert
 * area descriptions, headlines, descriptions, and bounding boxes.
 */
final class GovernorateMatcher
{
    /**
     * Phrases indicating nationwide coverage.
     *
     * @var list<string>
     */
    private const NATIONWIDE_PATTERNS = [
        'عموم المناطق السورية',
        'عموم سوريا',
        'جميع المحافظات',
        'كافة المحافظات',
        'جميع أنحاء البلاد',
        'جميع أنحاء سوريا',
        'عموم البلاد',
    ];

    /**
     * Governorate-level spelling/phrase aliases safe to search in headlines,
     * audiences, and free-text descriptions alongside canonical governorate names.
     *
     * @var array<string, list<string>>
     */
    private const GOVERNORATE_ALIASES = [
        'rural-damascus' => ['ريف دمشق', 'غوطة دمشق'],
        'damascus' => ['مدينة دمشق', 'العاصمة دمشق', 'محافظة دمشق'],
        'aleppo' => ['حلب', 'ريف حلب'],
        'idlib' => ['ادلب', 'ريف ادلب'],
        'hama' => ['حماة', 'حماه', 'ريف حماة'],
        'homs' => ['حمص', 'ريف حمص'],
        'latakia' => ['اللاذقية', 'اللاذقيه', 'ساحل اللاذقية'],
        'tartus' => ['طرطوس', 'ساحل طرطوس'],
        'raqqa' => ['الرقة', 'الرقه'],
        'deir-ez-zor' => ['دير الزور', 'ديرالزور'],
        'hasakah' => ['الحسكة', 'الحسكه'],
        'daraa' => ['درعا'],
        'sweida' => ['السويداء', 'السويدا'],
        'quneitra' => ['القنيطرة', 'القنيطره'],
    ];

    /**
     * Sub-governorate town, district, and landmark aliases matched ONLY against
     * CAP `<areaDesc>` fields so ordinary Arabic prose words (e.g. قصير، دوماً،
     * طبقة، باب، الميادين، تدمر) do not trigger false governorate matches.
     *
     * @var array<string, list<string>>
     */
    private const AREA_ALIASES = [
        'rural-damascus' => ['القلمون', 'الزبداني', 'دوما', 'يبرود', 'النبك'],
        'aleppo' => ['سبخة الجبول', 'منبج', 'اعزاز', 'الباب', 'عفرين', 'جرابلس', 'الكاستيلو'],
        'idlib' => ['جسر الشغور', 'معرة النعمان', 'اريحا', 'سراقب'],
        'hama' => ['سهل الغاب', 'سلمية', 'السلمية', 'مصياف'],
        'homs' => ['تدمر', 'القصير', 'تلكلخ'],
        'latakia' => ['جبلة', 'القرداحة', 'الحفة'],
        'tartus' => ['بانياس', 'صافيتا', 'الدريكيش'],
        'raqqa' => ['الطبقة', 'سد الفرات'],
        'deir-ez-zor' => ['البوكمال', 'الميادين'],
        'hasakah' => ['القامشلي', 'المالكية', 'رأس العين', 'الشدادي'],
        'daraa' => ['حوران', 'ازرع', 'الصنمين', 'بصرى'],
        'sweida' => ['شهبا', 'صلخد'],
        'quneitra' => ['الجولان', 'خان ارنبة'],
    ];

    /**
     * Match governorate ids and nationwide flag for a parsed CAP alert.
     *
     * @param  list<string>  $areaDescs
     * @param  array{0: float, 1: float, 2: float, 3: float}|null  $bbox
     * @return array{governorates: list<string>, is_nationwide: bool}
     */
    public static function match(
        array $areaDescs,
        string $headline,
        ?string $audience,
        ?string $description,
        ?array $bbox = null,
    ): array {
        $areaText = ArabicSearch::fold(implode(' ', array_filter($areaDescs)));
        $primaryText = ArabicSearch::fold(implode(' ', array_filter([...$areaDescs, $headline, $audience])));
        $fullText = ArabicSearch::fold(implode(' ', array_filter([...$areaDescs, $headline, $audience, $description])));

        $isNationwide = false;
        foreach (self::NATIONWIDE_PATTERNS as $pattern) {
            if (str_contains($primaryText, ArabicSearch::fold($pattern))) {
                $isNationwide = true;
                break;
            }
        }

        // Special regional phrase: coastal strip ("الساحل السوري" / "الشريط الساحلي")
        $matched = [];
        if (! $isNationwide && (str_contains($primaryText, ArabicSearch::fold('الشريط الساحلي')) || str_contains($primaryText, ArabicSearch::fold('الساحل السوري')))) {
            $matched['latakia'] = true;
            $matched['tartus'] = true;
        }

        $governorates = Facts::governorates();

        // Compound phrase "دمشق وريفها" explicitly refers to both Damascus and Rural Damascus.
        $damascusAndRural = '/(?<![\p{L}\p{N}])(?:[وف])?(?:[بلك])?دمشق\s+وريفها(?![\p{L}\p{N}])/u';
        if (preg_match($damascusAndRural, $fullText) === 1) {
            $matched['damascus'] = true;
            $matched['rural-damascus'] = true;
        }

        // Consume whole rural aliases before looking for an independent city mention.
        $textForDamascus = $fullText;
        foreach (self::governorateTerms('rural-damascus', $governorates) as $term) {
            $pattern = self::termPattern($term);
            if ($pattern !== null && preg_match($pattern, $fullText) === 1) {
                $matched['rural-damascus'] = true;
                $textForDamascus = preg_replace($pattern, ' ', $textForDamascus) ?? $textForDamascus;
            }
        }
        if (! isset($matched['rural-damascus']) && $areaText !== '' && self::matchesTerms($areaText, self::AREA_ALIASES['rural-damascus'])) {
            $matched['rural-damascus'] = true;
        }

        foreach ($governorates as $gov) {
            $id = (string) ($gov['id'] ?? '');
            if ($id === '' || $id === 'rural-damascus') {
                continue;
            }

            $haystack = $id === 'damascus' ? $textForDamascus : $fullText;
            if (self::matchesGovernorate($haystack, $areaText, $id, $governorates)) {
                $matched[$id] = true;
            }
        }

        // Spatial fallback: if no governorate matched by name and not nationwide,
        // check which governorate centroids fall inside the alert's bounding box.
        if ($matched === [] && ! $isNationwide && $bbox !== null) {
            [$west, $south, $east, $north] = $bbox;
            foreach ($governorates as $gov) {
                $id = (string) ($gov['id'] ?? '');
                $lat = isset($gov['lat']) ? (float) $gov['lat'] : null;
                $lng = isset($gov['lng']) ? (float) $gov['lng'] : null;
                if ($id === '' || $lat === null || $lng === null) {
                    continue;
                }
                // Add small padding (~0.25 deg) for shapes near the governorate capital.
                if ($lng >= $west - 0.25 && $lng <= $east + 0.25 && $lat >= $south - 0.25 && $lat <= $north + 0.25) {
                    $matched[$id] = true;
                }
            }
        }

        // Order deterministically by canonical governorates.json order.
        $ordered = [];
        foreach ($governorates as $gov) {
            $id = (string) ($gov['id'] ?? '');
            if ($id !== '' && isset($matched[$id])) {
                $ordered[] = $id;
            }
        }

        return [
            'governorates' => $ordered,
            'is_nationwide' => $isNationwide,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $governorates
     */
    private static function matchesGovernorate(string $foldedText, string $areaText, string $id, array $governorates): bool
    {
        if ($id === 'damascus') {
            $foldedText = str_replace(ArabicSearch::fold('بتوقيت دمشق'), ' ', $foldedText);
        }
        if (self::matchesTerms($foldedText, self::governorateTerms($id, $governorates))) {
            return true;
        }

        return $areaText !== '' && self::matchesTerms($areaText, self::AREA_ALIASES[$id] ?? []);
    }

    /**
     * @param  list<string>  $terms
     */
    private static function matchesTerms(string $foldedText, array $terms): bool
    {
        foreach ($terms as $term) {
            $pattern = self::termPattern($term);
            if ($pattern !== null && preg_match($pattern, $foldedText) === 1) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<array<string, mixed>>  $governorates
     * @return list<string>
     */
    private static function governorateTerms(string $id, array $governorates): array
    {
        $terms = self::GOVERNORATE_ALIASES[$id] ?? [];
        foreach ($governorates as $gov) {
            if (($gov['id'] ?? null) === $id) {
                if (is_string($gov['name_ar'] ?? null)) {
                    $terms[] = $gov['name_ar'];
                }
                if (is_array($gov['aliases'] ?? null)) {
                    foreach ($gov['aliases'] as $alias) {
                        if (is_string($alias)) {
                            $terms[] = $alias;
                        }
                    }
                }
                break;
            }
        }

        return array_values(array_unique($terms));
    }

    private static function termPattern(string $term): ?string
    {
        $folded = ArabicSearch::fold($term);
        if (mb_strlen($folded) < 3) {
            return null;
        }

        if (preg_match('/\p{Arabic}/u', $folded) !== 1) {
            return '/(?<![\p{L}\p{N}])'.preg_quote($folded, '/').'(?![\p{L}\p{N}])/u';
        }

        // Preserve required definite article ال on terms that include it (plus the
        // Arabic ل + ال contraction into لل, or ل before an initial ل as in للاذقية).
        if (str_starts_with($folded, 'ال')) {
            $stem = mb_substr($folded, 2);
            $lamPrefix = str_starts_with($stem, 'ل') ? 'ل' : 'لل';

            return '/(?<![\p{L}\p{N}])(?:[وف])?(?:(?:[بك])?ال|'.$lamPrefix.')'.preg_quote($stem, '/').'(?![\p{L}\p{N}])/u';
        }

        // Allow attached Arabic conjunctions and prepositions (و، ف، ب، ل، ك).
        return '/(?<![\p{L}\p{N}])(?:[وف])?(?:[بلك])?'.preg_quote($folded, '/').'(?![\p{L}\p{N}])/u';
    }
}
