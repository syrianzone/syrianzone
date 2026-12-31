<?php

namespace App\Services\Jobs;

/**
 * Reads the data a Next.js (App Router) page sends along with its HTML. The
 * page splits it over `self.__next_f.push([1,"…"])` calls, each a JSON string.
 */
final class NextPageData
{
    /**
     * The list stored under `$key` as `{"data": […], "meta": {…}}`. The same
     * key may also hold interface texts; null when no list is among them.
     *
     * @return array<string, mixed>|null
     */
    public static function list(string $html, string $key): ?array
    {
        preg_match_all('/self\.__next_f\.push\(\[1,("(?:[^"\\\\]|\\\\.)*+")\]\)/s', $html, $chunks);
        $data = implode('', array_map(fn (string $chunk): string => (string) json_decode($chunk), $chunks[1]));

        $name = json_encode($key).':';
        for ($at = strpos($data, $name.'{'); $at !== false; $at = strpos($data, $name.'{', $at + 1)) {
            $json = self::balanced($data, $at + strlen($name));
            // Decoded as objects first: as arrays, `{}` would pass for an empty list.
            if (is_array(json_decode($json)->data ?? null)) {
                return self::plain(json_decode($json, true));
            }
        }

        return null;
    }

    /** The text from the brace at `$start` to the one that closes it. */
    private static function balanced(string $text, int $start): string
    {
        $depth = 0;
        $length = strlen($text);
        for ($i = $start; $i < $length; $i++) {
            if ($text[$i] === '"') {
                // Skip the string, so a brace inside it does not count.
                for ($i++; $i < $length && $text[$i] !== '"'; $i++) {
                    $i += $text[$i] === '\\' ? 1 : 0;
                }
            } elseif ($text[$i] === '{') {
                $depth++;
            } elseif ($text[$i] === '}' && --$depth === 0) {
                return substr($text, $start, $i - $start + 1);
            }
        }

        return '';
    }

    /**
     * Next.js marks special values with a dollar sign: `$D2026-12-19T…` is a
     * date, `$undefined` is nothing, and `$$` is a real dollar sign.
     *
     * @param  array<array-key, mixed>  $values
     * @return array<array-key, mixed>
     */
    private static function plain(array $values): array
    {
        return array_map(fn (mixed $value): mixed => match (true) {
            is_array($value) => self::plain($value),
            ! is_string($value) || ! str_starts_with($value, '$') => $value,
            str_starts_with($value, '$D') => substr($value, 2),
            str_starts_with($value, '$$') => substr($value, 1),
            default => null,
        }, $values);
    }
}
