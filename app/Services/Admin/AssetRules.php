<?php

namespace App\Services\Admin;

/**
 * Validation rules for the asset manager: listing the R2 bucket a page at a
 * time, uploading a file into an allowed folder, and deleting one.
 */
final class AssetRules
{
    /** @var list<string> */
    public const ALLOWED_EXTENSIONS = [
        'jpg', 'jpeg', 'png', 'webp', 'gif', 'avif',
        'pdf', 'txt', 'csv', 'json',
        'zip',
        'woff', 'woff2', 'ttf',
        'mp3', 'mp4', 'webm',
    ];

    /**
     * @return array<string, mixed>
     */
    public static function listing(): array
    {
        return [
            'cursor' => 'nullable|string|max:2048',
            'per_page' => 'nullable|integer|min:1|max:200',
            'refresh' => 'nullable|boolean',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function upload(): array
    {
        return [
            'file' => 'required|file|max:51200|mimes:'.implode(',', self::ALLOWED_EXTENSIONS),
            'folder' => 'nullable|string|max:50',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function destroy(): array
    {
        return [
            'path' => 'required|string|max:1024',
        ];
    }
}
