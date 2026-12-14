<?php

namespace App\Services\Directories;

/**
 * Shared validation rules for cross-directory parity and host lookup endpoints / MCP tools.
 */
final class DirectoryParityRules
{
    /**
     * @return array<string, list<string>>
     */
    public static function hostLookup(): array
    {
        return [
            'url' => ['required', 'string', 'max:2048'],
        ];
    }
}
