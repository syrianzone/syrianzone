<?php

namespace App\Services\NewsMap\Reading;

/** The first sentences of a post, and its own spelling of them. */
final class Sentences
{
    /** Without vowel marks, tags and hidden signs. */
    public static function plain(string $text): string
    {
        $text = strtr(Arabic::digits(Rx::sub('[\x{064B}-\x{0652}\x{0640}\x{200b}-\x{200f}\x{202a}-\x{202e}\x{feff}]', '', $text)), ['#' => '', '_' => ' ', "\u{a0}" => ' ']);

        return Rx::sub('دير ?الزور', 'دير الزور', $text);
    }

    /** @return list<string> */
    public static function of(string $text): array
    {
        $lines = array_map(Rx::strip(...), explode("\n", mb_substr(self::plain($text), 0, 900)));
        $lines = array_filter($lines, fn (string $line): bool => mb_strlen($line) > 3 && ! ChannelPost::isTags($line) && ! ChannelPost::isFooter($line) && ! ChannelPost::isLabel($line));
        $sentences = [];
        foreach (array_slice(array_values($lines), 0, 5) as $line) {
            foreach (Rx::split('(?<=[^\d\W])\.(?=\s|$)|[📌🔌🔴؛]', $line) as $part) {
                $sentence = Rx::strip($part, " .،📌🔌🔴⚠\u{fe0f}•\"");
                if (mb_strlen($sentence) > 3) {
                    $sentences[] = $sentence;
                }
            }
        }

        return array_slice($sentences, 0, 6);
    }

    /** The same words with the vowel marks the post gave them. */
    public static function own(string $text, string $words): string
    {
        $text = strtr($text, ['#' => '', '_' => ' ', "\u{a0}" => ' ', 'ديرالزور' => 'دير الزور']);
        $marks = '[\x{064B}-\x{0652}\x{0640}]*';
        $parts = array_map(function (string $part) use ($text, $marks): string {
            $letters = array_map(fn (string $letter): string => preg_quote($letter, '~'), mb_str_split($part));

            return Rx::find(implode($marks, $letters).'[\x{064B}-\x{0652}]*', $text)->text ?? $part;
        }, explode(' … ', $words));

        return implode(' … ', $parts);
    }
}
