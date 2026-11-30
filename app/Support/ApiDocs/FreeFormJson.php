<?php

namespace App\Support\ApiDocs;

/**
 * Documentation marker for a JSON object whose keys belong to its author, not
 * to the API: a board widget's own settings, a GeoJSON feature's `properties`,
 * an editor-managed settings blob. Never instantiated.
 *
 * Use it in a complete `@return` shape (`c: \App\Support\ApiDocs\FreeFormJson`)
 * where the value is free-form by design. FreeFormJsonToSchema documents it as
 * an open object marked `x-free-form`, which the untyped-responses ratchet
 * accepts as a deliberate choice. Everything around it must still be typed.
 */
final class FreeFormJson
{
    private function __construct() {}
}
