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
     * Extra Syrian Arabic aliases / spellings frequently seen in MED alerts.
     *
     * @var array<string, list<string>>
     */
    private const EXTRA_ALIASES = [
        'rural-damascus' => ['ريف دمشق', 'غوطة دمشق', 'القلمون', 'الزبداني', 'دوما', 'يبرود', 'النبك'],
        'damascus' => ['مدينة دمشق', 'العاصمة دمشق', 'محافظة دمشق'],
        'aleppo' => ['حلب', 'ريف حلب', 'سبخة الجبول', 'منبج', 'اعزاز', 'الباب', 'عفرين', 'جرابلس', 'الكاستيلو'],
        'idlib' => ['ادلب', 'ريف ادلب', 'جسر الشغور', 'معرة النعمان', 'اريحا', 'سراقب'],
        'hama' => ['حماة', 'حماه', 'ريف حماة', 'سهل الغاب', 'سلمية', 'مصياف'],
        'homs' => ['حمص', 'ريف حمص', 'تدمر', 'القصير', 'تلكلخ'],
        'latakia' => ['اللاذقية', 'اللاذقيه', 'جبلة', 'القرداحة', 'الحفة', 'ساحل اللاذقية'],
        'tartus' => ['طرطوس', 'بانياس', 'صافيتا', 'الدريكيش', 'ساحل طرطوس'],
        'raqqa' => ['الرقة', 'الرقه', 'الطبقة', 'سد الفرات'],
        'deir-ez-zor' => ['دير الزور', 'ديرالزور', 'البوكمال', 'الميادين'],
        'hasakah' => ['الحسكة', 'الحسكه', 'القامشلي', 'المالكية', 'رأس العين', 'الشدادي'],
        'daraa' => ['درعا', 'حوران', 'ازرع', 'الصنمين', 'بصرى'],
        'sweida' => ['السويداء', 'السويدا', 'شهبا', 'صلخد'],
        'quneitra' => ['القنيطرة', 'القنيطره', 'الجولان', 'خان ارنبة'],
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

        // Consume whole rural aliases before looking for an independent city mention.
        $textForDamascus = $fullText;
        foreach (self::governorateTerms('rural-damascus', $governorates) as $term) {
            $pattern = self::termPattern($term);
            if ($pattern !== null && preg_match($pattern, $fullText) === 1) {
                $matched['rural-damascus'] = true;
                $textForDamascus = preg_replace($pattern, ' ', $textForDamascus) ?? $textForDamascus;
            }
        }

        foreach ($governorates as $gov) {
            $id = (string) ($gov['id'] ?? '');
            if ($id === '' || $id === 'rural-damascus') {
                continue;
            }

            $haystack = $id === 'damascus' ? $textForDamascus : $fullText;
            if (self::matchesGovernorate($haystack, $id, $governorates)) {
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
    private static function matchesGovernorate(string $foldedText, string $id, array $governorates): bool
    {
        if ($id === 'damascus') {
            $foldedText = str_replace(ArabicSearch::fold('بتوقيت دمشق'), ' ', $foldedText);
        }
        foreach (self::governorateTerms($id, $governorates) as $term) {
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
        $terms = self::EXTRA_ALIASES[$id] ?? [];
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
        // Allow the attached Arabic conjunctions, prepositions and definite article.
        $stem = str_starts_with($folded, 'ال') ? mb_substr($folded, 2) : $folded;

        return '/(?<![\p{L}\p{N}])(?:[وف])?(?:[بلك])?(?:ال)?'.preg_quote($stem, '/').'(?![\p{L}\p{N}])/u';
    }
}
