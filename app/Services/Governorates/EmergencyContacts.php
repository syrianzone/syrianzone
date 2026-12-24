<?php

namespace App\Services\Governorates;

use App\Support\ArabicSearch;
use App\Support\VCard;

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
     * The numbers as one vCard contact, because an iPhone offers only the first contact
     * of a file. Null for an unknown governorate.
     */
    public function vCard(string $id): ?string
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

        $entries = [...array_values($national), ...$numbers['local']];
        $labelled = array_map(fn (array $entry) => [
            'label' => self::label($numbers['name_ar'], $entry['name_ar']),
            'number' => self::dialable($entry['number']),
        ], $entries);

        return VCard::contact('طوارئ '.$numbers['name_ar'], $labelled, self::note($labelled, $entries));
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
     * Every number with its name, for phones that drop the labels, then the sources.
     *
     * @param  list<array{label: string, number: string}>  $labelled
     * @param  list<array{source_url: ?string}>  $entries
     */
    private static function note(array $labelled, array $entries): string
    {
        $sources = array_unique(array_filter(array_column($entries, 'source_url')));

        return implode("\n", [
            // U+200E keeps the «+» in front of the number, U+200F before it keeps the line right to left.
            ...array_map(fn (array $entry) => "\u{200F}\u{200E}{$entry['number']} : {$entry['label']}", $labelled),
            ...($sources === [] ? [] : ['', 'المصادر:', ...$sources]),
        ]);
    }

    /** The published name without what the contact's own name, «طوارئ حلب», already says. */
    private static function label(string $placeAr, string $nameAr): string
    {
        $place = preg_quote($placeAr, '/');

        return (string) preg_replace(
            ['/^طوارئ /u', '/ في (?:محافظة )?'.$place.'(?: وريفها)?(?=$| \()/u', '/\(طوارئ و/u'],
            ['', '', '('],
            $nameAr,
        );
    }

    /** A Syrian mobile as +963…, which WhatsApp recognises; landlines and short codes as published. */
    private static function dialable(string $number): string
    {
        return (string) preg_replace('/^(?:(?:\+|00)963|0)(9\d{8})$/', '+963$1', $number);
    }
}
