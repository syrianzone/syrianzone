<?php

namespace App\Mcp\Tools\Polls;

use App\Mcp\Tools\AuditedTool;
use App\Services\Directories\SquareWebpImageService;
use App\Services\Polls\PollRules;
use App\Support\Security\SafeRemoteImageFetcher;

/**
 * Shared helpers for Polls / Tierlist MCP tools.
 */
abstract class PollTool extends AuditedTool
{
    public const IMAGE_DIR = 'tierlist/candidates';

    protected function messages(): array
    {
        return app(PollRules::class)->agentMessages();
    }

    /**
     * Ingest an external HTTP(S) image URL as a 200x200 square WebP on R2.
     * Existing R2 or relative site asset URLs are preserved as-is.
     */
    protected function resolveImageUrl(?string $imageUrl, string $basename): ?string
    {
        if ($imageUrl === null) {
            return null;
        }

        $trimmed = trim($imageUrl);
        if ($trimmed === '') {
            return null;
        }

        if (! str_starts_with($trimmed, 'http://') && ! str_starts_with($trimmed, 'https://')) {
            return $trimmed;
        }

        // Keep URLs already hosted on our R2 bucket without re-downloading.
        $r2Url = (string) config('filesystems.disks.r2.url', '');
        if (($r2Url !== '' && str_starts_with($trimmed, rtrim($r2Url, '/')))
            || str_contains($trimmed, '.r2.dev/')) {
            return $trimmed;
        }

        $bytes = app(SafeRemoteImageFetcher::class)->fetch($trimmed);

        if ($bytes !== null) {
            $stored = app(SquareWebpImageService::class)->storeSquareWebpFromBytes(
                $bytes,
                self::IMAGE_DIR,
                $basename,
            );

            if ($stored !== null) {
                return $stored;
            }
        }

        return $trimmed;
    }
}
