<?php

namespace App\Support\Audit;

use Illuminate\Support\Arr;

/**
 * Masks credential-looking keys before a payload is written to an audit trail.
 *
 * Audit rows store what the caller sent, verbatim otherwise, so a token or a
 * password in a payload would be persisted in plaintext. Matching is
 * case-insensitive and recursive. The key list is config('mcp.audit.redact'),
 * shared by the agent trail and the admin trail.
 */
final class Redactor
{
    public const MASK = '[redacted]';

    /**
     * @param  array<mixed>  $data
     * @return array<mixed>
     */
    public static function redact(array $data): array
    {
        $keys = array_map('mb_strtolower', (array) config('mcp.audit.redact', []));

        $walk = function (array $carry) use (&$walk, $keys): array {
            foreach ($carry as $key => $value) {
                if (is_string($key) && in_array(mb_strtolower($key), $keys, true)) {
                    $carry[$key] = self::MASK;

                    continue;
                }

                $carry[$key] = is_array($value) ? $walk($value) : $value;
            }

            return $carry;
        };

        return $walk(Arr::from($data));
    }
}
