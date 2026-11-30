<?php

namespace App\Support\Security;

use Illuminate\Support\Facades\Http;

/**
 * SSRF-hardened remote image fetcher for server-side logo/avatar/portrait ingestion.
 *
 * Enforces HTTPS-only URLs, resolves DNS and rejects every non-public IPv4 and
 * IPv6 address, pins the request to the addresses that passed the check (so a
 * second DNS answer cannot point the connection somewhere else), disables HTTP
 * redirects, bounds timeouts and body size, and validates the downloaded
 * payload's raster image header and pixel count.
 */
class SafeRemoteImageFetcher
{
    public const MAX_BYTES = 8 * 1024 * 1024;

    public const MAX_PIXELS = 24_000_000;

    /**
     * Special-purpose ranges that PHP's FILTER_FLAG_NO_PRIV_RANGE and
     * FILTER_FLAG_NO_RES_RANGE let through, and that are not safe to fetch:
     * shared/CGNAT space (also used by overlay networks such as Tailscale),
     * benchmarking, documentation, multicast, and the IPv6 forms that embed
     * or translate an IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo).
     *
     * @var list<string>
     */
    private const BLOCKED_CIDRS = [
        '100.64.0.0/10',
        '192.0.0.0/24',
        '192.0.2.0/24',
        '198.18.0.0/15',
        '198.51.100.0/24',
        '203.0.113.0/24',
        '224.0.0.0/4',
        '::/96',
        '64:ff9b::/96',
        '64:ff9b:1::/48',
        '100::/64',
        '2001::/32',
        '2001:db8::/32',
        '2002::/16',
        'ff00::/8',
    ];

    /** @var list<int> */
    private const ALLOWED_TYPES = [
        IMAGETYPE_JPEG,
        IMAGETYPE_PNG,
        IMAGETYPE_WEBP,
        IMAGETYPE_GIF,
    ];

    /**
     * Fetch a remote HTTPS image and return its validated raw bytes, or null if
     * the URL is disallowed, unreachable, too large, or not a supported raster image.
     */
    public function fetch(string $url): ?string
    {
        $target = $this->safeTarget(trim($url));
        if ($target === null || ! function_exists('curl_init')) {
            return null;
        }

        try {
            $response = Http::connectTimeout(3)
                ->timeout(8)
                ->withoutRedirecting()
                ->withUserAgent('Mozilla/5.0 (compatible; SyrianZoneBot/1.0)')
                ->withOptions([
                    'progress' => static function ($total, $downloaded): void {
                        if ($total > self::MAX_BYTES || $downloaded > self::MAX_BYTES) {
                            throw new \RuntimeException('Remote image exceeds the maximum allowed size.');
                        }
                    },
                    // Connect only to the addresses validated above. Without
                    // this, curl resolves the host again and a rebinding DNS
                    // server can answer with an internal address the second
                    // time. The Host header and TLS SNI still use the name.
                    // An IP-literal URL involves no DNS, so it needs no pin.
                    'curl' => $this->isIpLiteral($target['host'])
                        ? []
                        : [CURLOPT_RESOLVE => [$this->resolveEntry($target)]],
                ])
                ->get($target['url']);
        } catch (\Throwable) {
            return null;
        }

        if (! $response->successful()) {
            return null;
        }

        $bytes = $response->body();
        if ($bytes === '' || strlen($bytes) > self::MAX_BYTES) {
            return null;
        }

        return $this->isValidImageBytes($bytes) ? $bytes : null;
    }

    public function isSafeUrl(string $url): bool
    {
        return $this->safeTarget(trim($url)) !== null;
    }

    /**
     * Resolve an HTTP or HTTPS URL on standard ports (80/443) for server-side
     * link checking, rejecting credentials, non-standard ports, and any
     * non-public IPv4/IPv6 address.
     *
     * @return array{url: string, host: string, port: int, ips: list<string>, resolve: string|null}|null
     */
    public function resolvePublicHttpTarget(string $url): ?array
    {
        $url = trim($url);
        if ($url === '') {
            return null;
        }

        $parts = parse_url($url);
        if (! is_array($parts)) {
            return null;
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = (string) ($parts['host'] ?? '');
        if (! in_array($scheme, ['http', 'https'], true) || $host === '') {
            return null;
        }

        if (isset($parts['user']) || isset($parts['pass'])) {
            return null;
        }

        $defaultPort = $scheme === 'https' ? 443 : 80;
        $port = isset($parts['port']) ? (int) $parts['port'] : $defaultPort;
        if ($port !== $defaultPort) {
            return null;
        }

        $ips = $this->resolveHostIps($host);
        if ($ips === []) {
            return null;
        }

        foreach ($ips as $ip) {
            if (! $this->isPublicIp($ip)) {
                return null;
            }
        }

        $cleanHost = trim($host, '[]');
        $resolve = null;
        if (! $this->isIpLiteral($cleanHost)) {
            $formatted = array_map(
                static fn (string $ip): string => str_contains($ip, ':') ? "[{$ip}]" : $ip,
                $ips,
            );
            $resolve = "{$cleanHost}:{$port}:".implode(',', $formatted);
        }

        return [
            'url' => $url,
            'host' => $cleanHost,
            'port' => $port,
            'ips' => $ips,
            'resolve' => $resolve,
        ];
    }

    /**
     * The URL, its host and every address it resolves to, or null when the URL
     * is not HTTPS on 443, carries credentials, or any address is not public.
     *
     * @return array{url: string, host: string, ips: list<string>}|null
     */
    private function safeTarget(string $url): ?array
    {
        if ($url === '') {
            return null;
        }

        $parts = parse_url($url);
        if (! is_array($parts)) {
            return null;
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = (string) ($parts['host'] ?? '');
        if ($scheme !== 'https' || $host === '') {
            return null;
        }

        if (isset($parts['user']) || isset($parts['pass'])) {
            return null;
        }

        if (isset($parts['port']) && (int) $parts['port'] !== 443) {
            return null;
        }

        $ips = $this->resolveHostIps($host);
        if ($ips === []) {
            return null;
        }

        foreach ($ips as $ip) {
            if (! $this->isPublicIp($ip)) {
                return null;
            }
        }

        return ['url' => $url, 'host' => trim($host, '[]'), 'ips' => $ips];
    }

    private function isIpLiteral(string $host): bool
    {
        return filter_var($host, FILTER_VALIDATE_IP) !== false;
    }

    /**
     * A CURLOPT_RESOLVE entry ("host:443:addr[,addr]") pinning the host to its
     * validated addresses, with IPv6 addresses in brackets.
     *
     * @param  array{url: string, host: string, ips: list<string>}  $target
     */
    private function resolveEntry(array $target): string
    {
        $addresses = array_map(
            static fn (string $ip): string => str_contains($ip, ':') ? "[{$ip}]" : $ip,
            $target['ips'],
        );

        return $target['host'].':443:'.implode(',', $addresses);
    }

    public function isValidImageBytes(string $bytes): bool
    {
        $info = @getimagesizefromstring($bytes);
        if (
            $info === false
            || ! isset($info[0], $info[1], $info[2])
            || ! in_array($info[2], self::ALLOWED_TYPES, true)
        ) {
            return false;
        }

        $width = (int) $info[0];
        $height = (int) $info[1];

        return $width > 0 && $height > 0 && ($width * $height) <= self::MAX_PIXELS;
    }

    /**
     * @return list<string>
     */
    protected function resolveHostIps(string $host): array
    {
        $cleanHost = trim($host, '[]');

        if (filter_var($cleanHost, FILTER_VALIDATE_IP) !== false) {
            return [$cleanHost];
        }

        $ips = [];

        if (function_exists('dns_get_record')) {
            $records = @dns_get_record($cleanHost, DNS_A | DNS_AAAA);
            if (is_array($records)) {
                foreach ($records as $record) {
                    if (isset($record['ip']) && is_string($record['ip'])) {
                        $ips[] = $record['ip'];
                    } elseif (isset($record['ipv6']) && is_string($record['ipv6'])) {
                        $ips[] = $record['ipv6'];
                    }
                }
            }
        }

        if ($ips === []) {
            $fallback = @gethostbynamel($cleanHost);
            if (is_array($fallback)) {
                $ips = $fallback;
            }
        }

        return array_values(array_unique($ips));
    }

    protected function isPublicIp(string $ip): bool
    {
        if (filter_var(
            $ip,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
        ) === false) {
            return false;
        }

        foreach (self::BLOCKED_CIDRS as $cidr) {
            if (self::inCidr($ip, $cidr)) {
                return false;
            }
        }

        return true;
    }

    private static function inCidr(string $ip, string $cidr): bool
    {
        [$network, $prefix] = explode('/', $cidr);

        $address = inet_pton($ip);
        $range = inet_pton($network);
        if ($address === false || $range === false || strlen($address) !== strlen($range)) {
            return false;
        }

        $bits = (int) $prefix;
        $wholeBytes = intdiv($bits, 8);
        if (strncmp($address, $range, $wholeBytes) !== 0) {
            return false;
        }

        $remainder = $bits % 8;
        if ($remainder === 0) {
            return true;
        }

        $mask = (0xFF << (8 - $remainder)) & 0xFF;

        return (ord($address[$wholeBytes]) & $mask) === (ord($range[$wholeBytes]) & $mask);
    }
}
