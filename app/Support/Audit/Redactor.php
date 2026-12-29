<?php

namespace App\Support\Audit;

use Illuminate\Support\Arr;

/**
 * Masks credential-looking keys before a payload is written to an audit trail.
 *
 * Audit rows store what the caller sent, verbatim otherwise, so a token or a
 * password in a payload would be persisted in plaintext. Matching is recursive
 * and by pattern, not by exact key: a key is masked when it contains any
 * pattern, ignoring case and the `_`, `-` and space that separate its words, so
 * `access_token`, `newPassword` and `X-Api-Key` are caught without being
 * listed. Masking a harmless key that merely contains "token" costs a value in
 * a log; missing a credential stores it.
 *
 * The patterns are PATTERNS plus config('mcp.audit.redact'), shared by the
 * agent trail and the admin trail.
 */
final class Redactor
{
    public const MASK = '[redacted]';

    /** @var list<string> */
    private const PATTERNS = [
        'token',
        'secret',
        'password',
        'passwd',
        'passphrase',
        'authorization',
        'apikey',
        'privatekey',
        'credential',
        'linkurl',
        'reportnote',
        'reviewreference',
    ];

    /**
     * @param  array<mixed>  $data
     * @return array<mixed>
     */
    public static function redact(array $data): array
    {
        $patterns = array_values(array_unique(array_filter(array_map(
            self::normalise(...),
            [...self::PATTERNS, ...array_filter((array) config('mcp.audit.redact', []), 'is_string')],
        ))));

        $walk = function (array $carry) use (&$walk, $patterns): array {
            foreach ($carry as $key => $value) {
                if (is_string($key) && self::looksSecret($key, $patterns)) {
                    $carry[$key] = self::MASK;

                    continue;
                }

                $carry[$key] = is_array($value) ? $walk($value) : $value;
            }

            return $carry;
        };

        return $walk(Arr::from($data));
    }

    /**
     * @param  list<string>  $patterns
     */
    private static function looksSecret(string $key, array $patterns): bool
    {
        $key = self::normalise($key);

        foreach ($patterns as $pattern) {
            if (str_contains($key, $pattern)) {
                return true;
            }
        }

        return false;
    }

    private static function normalise(string $key): string
    {
        return str_replace(['_', '-', ' '], '', mb_strtolower($key));
    }
}
