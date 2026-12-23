<?php

namespace App\Services\Governorates;

use App\Support\ArabicSearch;

/**
 * The numbers of a governorate worth saving to a phone before an emergency:
 * the national short codes, civil defence, ambulance, security operations,
 * and electricity and water emergencies. Everything else stays in the phonebook.
 */
final class EmergencyContacts
{
    private const NATIONAL = 'three_digit_emergency';

    /**
     * Which entries of a phonebook category are emergencies: the published name
     * says one of `any` (when it lists any) and none of `none`. A category missing here has none.
     *
     * @var array<string, array{any: list<string>, none: list<string>}>
     */
    private const RULES = [
        self::NATIONAL => ['any' => [], 'none' => ['شكاوى', 'المستهلك']],
        'ministry_of_emergency_disaster_management' => ['any' => ['الدفاع المدني'], 'none' => []],
        'ministry_of_interior' => [
            'any' => ['عمليات', 'طوارئ', 'بلاغات'],
            'none' => ['شكاوى', 'المخدرات', 'المفقودين', 'التعديات'],
        ],
        'ministry_of_health' => ['any' => ['الإسعاف'], 'none' => ['شكاوى']],
        'ministry_of_energy' => ['any' => ['طوارئ'], 'none' => []],
        '*_governorate' => ['any' => ['طوارئ'], 'none' => []],
    ];

    public function __construct(
        private readonly GovernorateDataService $data,
    ) {}

    /**
     * One contact per number, or null for an unknown governorate.
     *
     * @return list<array{name: string, number: string, is_mobile: bool, note: string}>|null
     */
    public function forGovernorate(string $id): ?array
    {
        $numbers = $this->data->phoneNumbersFor($id, self::isEmergency(...));
        if ($numbers === null) {
            return null;
        }

        // The built-in national list, used when the table has none, was not filtered by category.
        $national = array_filter(
            $numbers['national'],
            fn (array $entry) => self::isEmergency(self::NATIONAL, $entry['name_ar']),
        );

        return [
            ...array_map(fn (array $entry) => self::contact('سوريا', $entry), array_values($national)),
            ...array_map(fn (array $entry) => self::contact($numbers['name_ar'], $entry), $numbers['local']),
        ];
    }

    private static function isEmergency(string $categoryId, string $nameAr): bool
    {
        $rule = self::RULES[str_ends_with($categoryId, '_governorate') ? '*_governorate' : $categoryId] ?? null;

        return $rule !== null
            && ($rule['any'] === [] || self::saysOneOf($nameAr, $rule['any']))
            && ! self::saysOneOf($nameAr, $rule['none']);
    }

    /** @param list<string> $words */
    private static function saysOneOf(string $nameAr, array $words): bool
    {
        $name = ArabicSearch::fold($nameAr);

        return array_any($words, fn (string $word) => str_contains($name, ArabicSearch::fold($word)));
    }

    /**
     * @param  array{name_ar: string, number: string, source_url: ?string}  $entry
     * @return array{name: string, number: string, is_mobile: bool, note: string}
     */
    private static function contact(string $placeAr, array $entry): array
    {
        $mobile = self::mobile($entry['number']);

        return [
            'name' => 'طوارئ '.$placeAr.': '.self::officeName($placeAr, $entry['name_ar']),
            'number' => $mobile ?? $entry['number'],
            'is_mobile' => $mobile !== null,
            'note' => $entry['name_ar'].($entry['source_url'] === null ? '' : "\nالمصدر: ".$entry['source_url']),
        ];
    }

    /** Drop only what the «طوارئ حلب:» in front already says; the note keeps the name as published. */
    private static function officeName(string $placeAr, string $nameAr): string
    {
        $place = preg_quote($placeAr, '/');

        return (string) preg_replace(
            ['/^طوارئ /u', '/ في (?:محافظة )?'.$place.'(?: وريفها)?(?=$| \()/u', '/\(طوارئ و/u'],
            ['', '', '('],
            $nameAr,
        );
    }

    /** A Syrian mobile as +963…, which WhatsApp recognises; null for landlines and short codes. */
    private static function mobile(string $number): ?string
    {
        return preg_match('/^(?:(?:\+|00)963|0)(9\d{8})$/', $number, $match) === 1 ? '+963'.$match[1] : null;
    }
}
