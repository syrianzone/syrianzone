<?php

namespace App\Services\NewsMap\Reading;

use Closure;
use RuntimeException;

/**
 * Patterns for Arabic text. They are written without delimiters, and `\w` is a
 * letter, a digit or an underscore: PCRE also counts the vowel marks, which
 * would join a word to what follows it.
 */
final class Rx
{
    /** What may stand before a word of a list: «و», «ب», «ل», «ف», «ال». */
    private const BEFORE = '(?<!\w)(?:[وبلف]?ال|[وبلف]|لل)?(?:';

    private const KEPT = 3000;

    /** @var array<string, string> */
    private static array $ready = [];

    /** @var array<string, string> */
    private static array $spelled = [];

    /** One of these words, with or without its article. */
    public static function word(string $words): string
    {
        return self::BEFORE.$words.')';
    }

    /** Written in plain letters, read in every spelling: ا is also أ إ آ, ه is also ة. */
    public static function ar(string $pattern): string
    {
        return self::$spelled[$pattern] ??= strtr($pattern, ['ا' => '[اأإآ]', 'ه' => '[هة]', 'ي' => '[يىئ]', 'و' => '[وؤ]']);
    }

    public static function has(string $pattern, string $text): bool
    {
        return self::checked(preg_match(self::ready($pattern), $text)) === 1;
    }

    public static function find(string $pattern, string $text): ?Found
    {
        return self::first(self::ready($pattern), $text);
    }

    /** The same, but the text must begin with it. */
    public static function starts(string $pattern, string $text): ?Found
    {
        return self::first(self::ready($pattern).'A', $text);
    }

    /** @return list<Found> */
    public static function all(string $pattern, string $text): array
    {
        self::checked(preg_match_all(self::ready($pattern), $text, $found, PREG_SET_ORDER | PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL));

        return array_map(fn (array $groups): Found => new Found($groups), $found);
    }

    /** @param string|Closure(Found): string $with */
    public static function sub(string $pattern, string|Closure $with, string $text, int $times = -1): string
    {
        $new = is_string($with)
            ? preg_replace(self::ready($pattern), $with, $text, $times)
            : preg_replace_callback(self::ready($pattern), fn (array $groups): string => $with(new Found($groups)), $text, $times, flags: PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL);

        return self::checked($new);
    }

    /** @return list<string> */
    public static function split(string $pattern, string $text, int $parts = -1): array
    {
        return self::checked(preg_split(self::ready($pattern), $text, $parts));
    }

    /** @return list<string> The words between the spaces. */
    public static function words(string $text): array
    {
        return self::checked(preg_split('/\s+/u', $text, flags: PREG_SPLIT_NO_EMPTY));
    }

    /** Takes these characters, or the spaces, off both ends. */
    public static function strip(string $text, ?string $characters = null): string
    {
        $class = $characters === null ? '\s' : '['.preg_quote($characters, '~').']';

        return self::checked(preg_replace("~^{$class}+|{$class}+\\z~u", '', $text));
    }

    private static function first(string $pattern, string $text): ?Found
    {
        $hit = self::checked(preg_match($pattern, $text, $groups, PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL));

        return $hit === 1 ? new Found($groups) : null;
    }

    private static function ready(string $pattern): string
    {
        if (count(self::$ready) > self::KEPT) {   // a pattern made from a post's own words is used once
            self::$ready = [];
        }

        return self::$ready[$pattern] ??= '~'.self::letters($pattern).'~u';
    }

    private static function letters(string $pattern): string
    {
        $pattern = str_replace(['[^\d\W]', '[^\W\d_]', '[^\W\d]'], ['[\p{L}\p{Nl}\p{No}_]', '[\p{L}\p{Nl}\p{No}]', '[\p{L}\p{Nl}\p{No}_]'], $pattern);
        $made = '';
        $inside = false;
        for ($i = 0, $size = strlen($pattern); $i < $size; $i++) {
            $two = substr($pattern, $i, 2);
            if ($pattern[$i] !== '\\') {
                $inside = $inside ? $pattern[$i] !== ']' : $pattern[$i] === '[';
                $made .= $pattern[$i];

                continue;
            }
            if ($two === '\W' && $inside) {
                throw new RuntimeException("Not readable inside a class: {$pattern}");
            }
            $made .= match ($two) {
                '\w' => $inside ? '\p{L}\p{N}_' : '[\p{L}\p{N}_]',
                '\W' => '[^\p{L}\p{N}_]',
                default => $two,
            };
            $i++;
        }

        return $made;
    }

    /**
     * @template T
     *
     * @param  T  $result
     * @return T
     */
    private static function checked(mixed $result): mixed
    {
        if ($result === false || $result === null) {
            throw new RuntimeException('A pattern failed: '.preg_last_error_msg());
        }

        return $result;
    }
}
