<?php

namespace App\Support;

/**
 * Writes contacts as a vCard 3.0 file (RFC 2426), the version phones import most reliably.
 */
final class VCard
{
    /** RFC 2426 §2.6: a line is at most 75 octets, without its line break. */
    private const LINE_OCTETS = 75;

    /**
     * @param  list<array{name: string, number: string, is_mobile: bool, note: string}>  $contacts
     */
    public static function file(array $contacts): string
    {
        return implode('', array_map(self::card(...), $contacts));
    }

    /** @param array{name: string, number: string, is_mobile: bool, note: string} $contact */
    private static function card(array $contact): string
    {
        $name = self::escape($contact['name']);

        return implode('', array_map(self::fold(...), [
            'BEGIN:VCARD',
            'VERSION:3.0',
            'N:'.$name.';;;;',
            'FN:'.$name,
            'TEL;TYPE='.($contact['is_mobile'] ? 'CELL' : 'VOICE').':'.self::escape($contact['number']),
            'NOTE:'.self::escape($contact['note']),
            'END:VCARD',
        ]));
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
