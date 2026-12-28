<?php

namespace App\Services\NewsMap\Reading;

/** One spelling for every way a word is written. */
final class Arabic
{
    private const LETTERS = ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ى' => 'ي', 'ة' => 'ه', 'ؤ' => 'و', 'ئ' => 'ي'];

    private const DIGITS = ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9'];

    /** One letter for each family of letters, no vowel marks; signs stay. */
    public static function letters(string $text): string
    {
        return strtr(Rx::sub('[\x{064B}-\x{0652}\x{0640}\x{200e}\x{200f}]', '', $text), self::LETTERS);
    }

    /** Letters, digits, «%» and the point of a number; every other sign is a space. */
    public static function norm(string $text): string
    {
        $text = Rx::sub('[\x{064B}-\x{0652}\x{0640}\x{200e}\x{200f}\x{202a}-\x{202e}]', '', $text);
        $text = Rx::sub('[أإآ]', 'ا', $text);
        $text = strtr(str_replace('ديرالزور', 'دير الزور', $text), self::LETTERS);

        return Rx::sub('(?<!\d)\.|\.(?!\d)|[^\w\s%.]', ' ', Rx::sub('(?<=\d),(?=\d)', '', $text));
    }

    /** @return list<string> */
    public static function words(string $text): array
    {
        return Rx::words(self::norm($text));
    }

    /** ٣٠ is 30. */
    public static function digits(string $text): string
    {
        return strtr($text, self::DIGITS);
    }

    /** The root of a word, near enough to compare two headlines. */
    public static function stem(string $word): string
    {
        foreach (['وال', 'بال', 'لل', 'ال', 'و', 'ب', 'ل'] as $before) {
            if (str_starts_with($word, $before) && mb_strlen($word) - mb_strlen($before) >= 3) {
                $word = substr($word, strlen($before));
                break;
            }
        }

        return mb_substr($word, 0, 5);
    }
}
