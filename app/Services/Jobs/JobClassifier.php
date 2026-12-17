<?php

namespace App\Services\Jobs;

use App\Support\ArabicSearch;
use App\Support\Facts;

/**
 * Sorts what a source page says in its own words into the keys the section
 * filters by: a field and an employment type from the vocabulary, and a place
 * into a governorate, a country outside Syria, or remote work.
 */
final class JobClassifier
{
    public static function field(string $title, ?string $unit = null): string
    {
        // The title decides; a department is only asked when the title says nothing.
        return self::match('fields', $title)
            ?? ($unit === null ? null : self::match('fields', $unit))
            ?? 'other';
    }

    public static function employmentType(?string $text): ?string
    {
        return $text === null ? null : self::match('employment_types', $text);
    }

    /**
     * @return array{place: string|null, governorate: string|null, country: string|null, is_remote: bool}
     */
    public static function place(?string $text): array
    {
        // Pages decorate the place with a pin emoji or write "Damascus, Syria".
        $text = (string) preg_replace('/[\p{So}\p{Cs}\x{FE0F}]/u', '', (string) $text);
        $text = trim((string) preg_replace('/^\s*سوري[اة]\s+(?=\S)/u', '', $text));
        $none = ['place' => null, 'governorate' => null, 'country' => null, 'is_remote' => false];
        if ($text === '') {
            return $none;
        }

        if (self::containsAny($text, Facts::json('jobs-vocabulary')['remote'])) {
            return [...$none, 'is_remote' => true];
        }

        $parts = array_values(array_filter(array_map('trim', preg_split('/[،,]/u', $text) ?: [])));
        $syria = Facts::json('jobs-vocabulary')['syria'];
        $isSyria = fn (string $part): bool => in_array(ArabicSearch::fold($part), array_map(ArabicSearch::fold(...), $syria), true);
        $rest = array_values(array_filter($parts, fn (string $p): bool => ! $isSyria($p)));
        $namesSyria = count($rest) < count($parts);

        $governorate = self::governorate($text);
        if ($namesSyria || $governorate !== null || count($rest) < 2) {
            return [...$none, 'place' => $rest === [] ? null : self::placeName($rest, $governorate), 'governorate' => $governorate];
        }

        // "تركيا، أنقرة": the country first, then the city.
        return [...$none, 'place' => implode('، ', array_slice($rest, 1)), 'country' => $rest[0]];
    }

    public static function governorate(string $text): ?string
    {
        $folded = ArabicSearch::fold($text);

        foreach (Facts::json('jobs-vocabulary')['places'] as $place) {
            if (str_contains($folded, ArabicSearch::fold($place['match']))) {
                return $place['governorate'];
            }
        }

        $names = [];
        foreach (Facts::governorates() as $governorate) {
            $names[ArabicSearch::fold($governorate['name_ar'])] = $governorate['id'];
            $names[ArabicSearch::fold($governorate['name_en'])] = $governorate['id'];
        }
        // Longest first: "Rural Damascus" also contains "Damascus".
        uksort($names, fn (string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));

        foreach ($names as $name => $id) {
            if (str_contains($folded, $name)) {
                return $id;
            }
        }

        return null;
    }

    /**
     * The place as written, unless it only repeats the governorate's name.
     *
     * @param  list<string>  $parts
     */
    private static function placeName(array $parts, ?string $governorate): ?string
    {
        $name = implode('، ', $parts);
        $row = $governorate === null ? null : Facts::governorate($governorate);
        $folded = ArabicSearch::fold($name);

        foreach ($row === null ? [] : [$row['name_ar'], $row['name_en'], 'محافظة '.$row['name_ar']] as $same) {
            if ($folded === ArabicSearch::fold($same)) {
                return null;
            }
        }

        return $name;
    }

    private static function match(string $list, string $text): ?string
    {
        foreach (Facts::json('jobs-vocabulary')[$list] as $entry) {
            if (self::containsAny($text, $entry['match'])) {
                return $entry['key'];
            }
        }

        return null;
    }

    /** @param  list<string>  $words */
    private static function containsAny(string $text, array $words): bool
    {
        // The trailing space lets a word that must end ("فني ") match at the end.
        $folded = ArabicSearch::fold($text).' ';
        foreach ($words as $word) {
            $needle = ArabicSearch::fold($word).(str_ends_with($word, ' ') ? ' ' : '');
            if (str_contains($folded, $needle)) {
                return true;
            }
        }

        return false;
    }
}
