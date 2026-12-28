<?php

namespace App\Services\NewsMap\Reading;

/** A post of an official channel: its own lines, its headline and the rest. */
final class ChannelPost
{
    /** @return list<string> The post's own lines, without tags, addresses and the footer */
    public static function lines(string $text): array
    {
        $clean = str_replace("\u{a0}", ' ', Rx::sub('[\x{200b}-\x{200f}\x{202a}-\x{202e}\x{feff}\x{064B}-\x{0652}\x{0640}]', '', $text));
        $lines = [];
        foreach (explode("\n", $clean) as $raw) {
            $line = Rx::strip(Rx::sub('\s+', ' ', Rx::sub('https?://\S+', '', $raw)));
            if (! Rx::has('[^\W\d_]', $line) || self::isTags($line)) {
                continue;
            }
            if (self::isFooter($line)) {
                break;
            }
            $lines[] = Rx::sub('#(\S+)', fn (Found $tag): string => str_replace('_', ' ', (string) $tag->group(1)), $line);
        }

        return $lines;
    }

    /** @return array{0: string, 1: string} The line that tells the news, and what follows it */
    public static function headline(string $text): array
    {
        $lines = self::lines($text);
        while (count($lines) > 1 && (Rx::has('[:،]\s*\z', $lines[0]) && mb_strlen($lines[0]) < 70 || self::isLabel($lines[0]) || mb_strlen($lines[0]) < 12)) {
            array_shift($lines);
        }

        return [$lines ? Rx::sub('^\W+|[.\s]+$', '', $lines[0]) : '', implode(' ', array_slice($lines, 1))];
    }

    public static function isTags(string $line): bool
    {
        return Rx::starts('^(?:[#＃]\S+[\s،.|]*)+$|^[ـ_\-–—=•\s]+$', $line) !== null;
    }

    public static function isFooter(string $line): bool
    {
        return Rx::starts(Rx::ar(Words::of('posts.footer')), $line) !== null;
    }

    /** «تنويه», «إعلان»: says what kind of post it is, not what happened. */
    public static function isLabel(string $line): bool
    {
        return Rx::starts(Rx::ar(Words::of('posts.label')), $line) !== null;
    }
}
