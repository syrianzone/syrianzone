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
     * One contact with a label of its own on each number. `itemN.X-ABLabel` is Apple's
     * extension; a phone that ignores it still has the note.
     *
     * @param  list<array{label: string, number: string}>  $numbers
     */
    public static function contact(string $name, array $numbers, string $note): string
    {
        $lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:'.self::escape($name).';;;;', 'FN:'.self::escape($name)];
        foreach ($numbers as $i => $entry) {
            $item = 'item'.($i + 1);
            $lines[] = $item.'.TEL:'.self::escape($entry['number']);
            $lines[] = $item.'.X-ABLabel:'.self::escape($entry['label']);
        }

        return implode('', array_map(self::fold(...), [...$lines, 'NOTE:'.self::escape($note), 'END:VCARD']));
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
