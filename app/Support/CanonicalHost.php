<?php

namespace App\Support;

/**
 * Canonical host extraction, HTTP(S) URL normalization, `.gov.sy` classification,
 * and deterministic projected integer IDs for cross-directory linking.
 */
final class CanonicalHost
{
    /**
     * Trim and validate an HTTP/HTTPS URL, returning the normalized string or null.
     */
    public static function normalizeHttpUrl(?string $raw): ?string
    {
        if ($raw === null) {
            return null;
        }

        $url = trim($raw);
        if ($url === '' || filter_var($url, FILTER_VALIDATE_URL) === false) {
            return null;
        }

        $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        $host = parse_url($url, PHP_URL_HOST);

        if (! in_array($scheme, ['http', 'https'], true) || ! is_string($host) || trim($host) === '') {
            return null;
        }

        return (string) preg_replace_callback(
            '/^https?:/i',
            static fn (array $matches): string => strtolower($matches[0]),
            $url,
        );
    }

    /**
     * Extract a canonical lowercased ASCII host (punycode for IDNs, without leading
     * `www.`, trailing dot, or port) from a full URL or bare host. Returns `''` if
     * invalid or empty.
     */
    public static function extract(?string $urlOrHost, bool $stripWww = true): string
    {
        if ($urlOrHost === null) {
            return '';
        }

        $trimmed = trim($urlOrHost);
        if ($trimmed === '') {
            return '';
        }

        if ((str_starts_with($trimmed, '/') && ! str_starts_with($trimmed, '//'))
            || str_starts_with($trimmed, '?')
            || str_starts_with($trimmed, '#')) {
            return '';
        }

        if (! str_contains($trimmed, '://') && ! str_starts_with($trimmed, '//')) {
            if (preg_match('/^[a-z][a-z0-9+.-]*:(?!\d+(?:[\/?#]|$))/i', $trimmed) === 1) {
                return '';
            }
            $candidate = 'https://'.$trimmed;
        } else {
            $candidate = $trimmed;
        }

        $scheme = parse_url($candidate, PHP_URL_SCHEME);
        if (is_string($scheme) && ! in_array(strtolower($scheme), ['http', 'https'], true)) {
            return '';
        }

        $host = parse_url($candidate, PHP_URL_HOST);
        if (! is_string($host) || $host === '' || preg_match('/\s/', $host) === 1) {
            return '';
        }

        $normalized = mb_strtolower(trim($host, " .\t\n\r\0\x0B"), 'UTF-8');
        $normalized = (string) preg_replace('/:\d+$/', '', $normalized);
        $normalized = rtrim($normalized, '.');
        if ($stripWww) {
            $normalized = (string) preg_replace('/^www\./', '', $normalized);
        }
        $normalized = rtrim($normalized, '.');

        if ($normalized === '' || ! str_contains($normalized, '.') || str_contains($normalized, '..')) {
            return '';
        }

        $ascii = function_exists('idn_to_ascii')
            ? (idn_to_ascii($normalized, IDNA_DEFAULT, INTL_IDNA_VARIANT_UTS46) ?: $normalized)
            : $normalized;
        $ascii = strtolower(rtrim($ascii, '.'));
        if ($stripWww) {
            $ascii = (string) preg_replace('/^www\./', '', $ascii);
        }

        if (
            $ascii === ''
            || ! str_contains($ascii, '.')
            || str_contains($ascii, '..')
            || (
                filter_var($ascii, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) === false
                && filter_var($ascii, FILTER_VALIDATE_IP) === false
            )
        ) {
            return '';
        }

        return $ascii;
    }

    /**
     * Determine whether a host belongs to the official `.gov.sy` namespace.
     */
    public static function isGovSyHost(string $host): bool
    {
        $normalized = strtolower(trim($host, " .\t\n\r\0\x0B"));

        return $normalized === 'gov.sy' || str_ends_with($normalized, '.gov.sy');
    }

    /**
     * Compute a stable, positive projected ID in `[1_000_000_000, 1_999_999_999]`
     * from a source type and identifier, consistent across 32-bit and 64-bit PHP.
     */
    public static function deterministicProjectedId(string $source, string $sourceId): int
    {
        $hash = crc32($source.':'.$sourceId) & 0x7FFFFFFF;

        return 1_000_000_000 + ($hash % 1_000_000_000);
    }
}
