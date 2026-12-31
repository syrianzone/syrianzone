<?php

namespace App\Support\Images;

use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Validation\ValidationException;

/**
 * Decodes and validates image payloads submitted to MCP upload tools.
 *
 * Accepts either a base64-encoded image string (raw or data URI) or an HTTPS
 * URL fetched through SafeRemoteImageFetcher (SSRF-hardened, DNS-pinned,
 * non-redirecting). Returned bytes are always intended to pass through
 * ImageSanitizer before storage.
 */
final class McpImagePayload
{
    public const MAX_BYTES = 5 * 1024 * 1024;

    public const MAX_EDGE = 8000;

    public const MAX_PIXELS = 24_000_000;

    /** @var list<int> */
    private const ALLOWED_TYPES = [
        IMAGETYPE_JPEG,
        IMAGETYPE_PNG,
        IMAGETYPE_WEBP,
    ];

    /**
     * Validation rules for MCP tools accepting either `image_base64` or `image_url`.
     *
     * @return array<string, mixed>
     */
    public static function rules(): array
    {
        return [
            'image_base64' => ['nullable', 'string', 'required_without:image_url', 'prohibits:image_url'],
            'image_url' => ['nullable', 'string', 'max:2048', 'url:https', 'required_without:image_base64', 'prohibits:image_base64'],
        ];
    }

    /**
     * Resolve raw image bytes from either `image_base64` or `image_url`.
     *
     * @throws ValidationException
     */
    public function resolve(?string $imageBase64, ?string $imageUrl, int $maxBytes = self::MAX_BYTES): string
    {
        $hasBase64 = $imageBase64 !== null && trim($imageBase64) !== '';
        $hasUrl = $imageUrl !== null && trim($imageUrl) !== '';

        if ($hasBase64 === $hasUrl) {
            throw ValidationException::withMessages([
                'image_base64' => ['Provide exactly one of image_base64 or image_url.'],
            ]);
        }

        if ($hasBase64) {
            $binary = $this->decodeBase64($imageBase64, $maxBytes);
            $this->assertValidImage($binary, 'image_base64');

            return $binary;
        }

        $bytes = app(SafeRemoteImageFetcher::class)->fetch((string) $imageUrl);

        if ($bytes === null || $bytes === '') {
            throw ValidationException::withMessages([
                'image_url' => ['Could not fetch a valid HTTPS raster image from image_url.'],
            ]);
        }

        if (strlen($bytes) > $maxBytes) {
            throw ValidationException::withMessages([
                'image_url' => ['The remote image exceeds the maximum allowed size.'],
            ]);
        }

        $this->assertValidImage($bytes, 'image_url');

        return $bytes;
    }

    /**
     * Enforce supported raster type and dimension/pixel caps before GD decodes the bitmap.
     *
     * @throws ValidationException
     */
    private function assertValidImage(string $binary, string $field): void
    {
        $info = @getimagesizefromstring($binary);

        if (
            $info === false
            || ! isset($info[0], $info[1], $info[2])
            || ! in_array($info[2], self::ALLOWED_TYPES, true)
            || $info[0] < 1
            || $info[1] < 1
        ) {
            throw ValidationException::withMessages([
                $field => ['The image must be a valid JPEG, PNG, or WebP file.'],
            ]);
        }

        $width = (int) $info[0];
        $height = (int) $info[1];

        if ($width > self::MAX_EDGE || $height > self::MAX_EDGE || ($width * $height) > self::MAX_PIXELS) {
            throw ValidationException::withMessages([
                $field => [sprintf(
                    'The image dimensions (%dx%d) exceed the maximum allowed bounds (%dx%d or %d pixels).',
                    $width,
                    $height,
                    self::MAX_EDGE,
                    self::MAX_EDGE,
                    self::MAX_PIXELS,
                )],
            ]);
        }
    }

    /**
     * Decode a raw base64 string or `data:image/...;base64,...` URI into bytes.
     *
     * @throws ValidationException
     */
    public function decodeBase64(string $input, int $maxBytes = self::MAX_BYTES): string
    {
        $trimmed = trim($input);

        if (str_starts_with($trimmed, 'data:')) {
            if (! preg_match('/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/s', $trimmed, $matches)) {
                throw ValidationException::withMessages([
                    'image_base64' => ['The image_base64 data URI must be a base64-encoded image.'],
                ]);
            }

            $trimmed = $matches[1];
        }

        $compact = preg_replace('/\s+/', '', $trimmed) ?? '';
        $maxEncoded = ((int) ceil($maxBytes / 3)) * 4 + 4;

        if ($compact === '' || strlen($compact) > $maxEncoded) {
            throw ValidationException::withMessages([
                'image_base64' => ['The image_base64 payload is empty or exceeds the maximum allowed size.'],
            ]);
        }

        $binary = base64_decode($compact, strict: true);

        if ($binary === false || $binary === '' || strlen($binary) > $maxBytes) {
            throw ValidationException::withMessages([
                'image_base64' => ['The image_base64 value is not valid base64 image data.'],
            ]);
        }

        return $binary;
    }
}
