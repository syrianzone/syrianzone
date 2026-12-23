<?php

namespace App\Support;

/**
 * Writes a contact as a vCard 3.0 file (RFC 2426), the version phones import most reliably.
 */
final class VCard
{
    /** RFC 2426 §2.6: a line is at most 75 octets, without its line break. */
    private const LINE_OCTETS = 75;

    /**
     * One contact with a label of its own on each number, written twice: Android reads
     * the number's type, an iPhone reads `X-ABLabel`.
     *
     * @param  list<array{label: string, number: string}>  $numbers
     */
    public static function contact(string $name, array $numbers, string $note): string
    {
        $file = "BEGIN:VCARD\r\nVERSION:3.0\r\n"
            .self::fold('N:'.self::escape($name).';;;;')
            .self::fold('FN:'.self::escape($name));

        foreach ($numbers as $i => $entry) {
            $item = 'item'.($i + 1);
            // Never folded: Android loses a number whose line is folded before its colon.
            $file .= $item.'.TEL;TYPE="X-'.self::quotable($entry['label']).'":'.self::escape($entry['number'])."\r\n"
                .self::fold($item.'.X-ABLabel:'.self::escape($entry['label']));
        }

        return $file.self::fold('NOTE:'.self::escape($note))."END:VCARD\r\n";
    }

    /** A quoted parameter has no escapes, so what would end it is taken out. */
    private static function quotable(string $text): string
    {
        return (string) preg_replace(['/"/', '/[\r\n]+/'], ['', ' '], $text);
    }

    private static function escape(string $text): string
    {
        return str_replace(['\\', "\r\n", "\n", ';', ','], ['\\\\', '\n', '\n', '\;', '\,'], $text);
    }

    /** Break a long line into octet-limited pieces without cutting a UTF-8 letter in half. */
    private static function fold(string $line): string
    {
        $folded = '';
        while (strlen($line) > self::LINE_OCTETS) {
            $piece = mb_strcut($line, 0, self::LINE_OCTETS, 'UTF-8');
            $folded .= $piece."\r\n";
            $line = ' '.substr($line, strlen($piece));
        }

        return $folded.$line."\r\n";
    }
}
