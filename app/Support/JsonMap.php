<?php

namespace App\Support;

use stdClass;

/**
 * A keyed map that is always a JSON object.
 *
 * PHP encodes an empty array as `[]` and a filled keyed one as `{}`, so a map
 * that can be empty (social links keyed by platform, download links keyed by
 * channel) would change type with its content. Wrapping it here sends `{}`
 * when it is empty, so a client reads one type. A list passed in (a map
 * stored by a client as `["a"]`) still goes out as an object, keyed by
 * position (`{"0": "a"}`), so the type never depends on the data. The contract documents the
 * map's own type (App\Support\ApiDocs\JsonMapTypeExtension).
 */
final class JsonMap
{
    /**
     * @template TValue
     *
     * @param  array<string, TValue>  $map
     * @return array<string, TValue>|stdClass
     */
    public static function of(array $map): array|stdClass
    {
        return $map === [] || array_is_list($map) ? (object) $map : $map;
    }
}
