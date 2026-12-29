<?php

namespace App\Services\Aman;

use App\Support\CanonicalHost;

final readonly class AmanLink
{
    public const MAX_LENGTH = 32768;

    private function __construct(
        public string $host,
        public string $url,
        public string $withoutFragment,
        public bool $isHomepage,
    ) {}

    public static function parse(string $input): ?self
    {
        $input = trim($input);
        if ($input === '' || strlen($input) > self::MAX_LENGTH
            || str_contains($input, '\\') || preg_match('/[\p{C}\p{Z}]/u', $input) !== 0) {
            return null;
        }

        $candidate = preg_match('#^https?://#i', $input) ? $input : 'https://'.$input;
        $parts = parse_url($candidate);
        $rawHost = $parts['host'] ?? '';
        $scheme = strtolower($parts['scheme'] ?? '');
        if ($rawHost === '' || str_starts_with($rawHost, '.') || str_contains($rawHost, '..')
            || isset($parts['user']) || isset($parts['pass'])
            || (isset($parts['port']) && $parts['port'] !== ($scheme === 'https' ? 443 : 80))) {
            return null;
        }

        $host = CanonicalHost::extract($candidate, stripWww: false);
        if ($host === '' || filter_var($host, FILTER_VALIDATE_IP) || ! preg_match('/\.[a-z][a-z\d-]*$/D', $host)) {
            return null;
        }

        // Keep case, path, query and fragment significant. A published account
        // or page must never vouch for another destination on a shared host.
        $path = ($parts['path'] ?? '') !== '' ? $parts['path'] : '/';
        $path = preg_replace_callback('/%[a-f\d]{2}/i', fn ($match) => strtoupper($match[0]), $path);
        $path = preg_replace_callback('/[^\x00-\x7F]/', fn ($match) => rawurlencode($match[0]), $path);
        $base = $scheme.'://'.$host.$path.(isset($parts['query']) ? '?'.$parts['query'] : '');
        $url = $base.(isset($parts['fragment']) ? '#'.$parts['fragment'] : '');
        if (strlen($url) > self::MAX_LENGTH) {
            return null;
        }

        return new self($host, $url, $base, $path === '/' && ! isset($parts['query']) && ! isset($parts['fragment']));
    }

    public function digest(string $scope = 'url'): string
    {
        return hash('sha256', $scope === 'host' ? $this->host : $this->url);
    }

    /** Ignore ordinary anchors, while retaining hash-routed pages as separate destinations. */
    public function urlWarningTarget(): string
    {
        $fragment = substr($this->url, strlen($this->withoutFragment));

        return str_starts_with($fragment, '#/') || str_starts_with($fragment, '#!')
            ? $this->url
            : $this->withoutFragment;
    }

    public function urlWarningKey(): string
    {
        return self::keyIgnoringScheme($this->urlWarningTarget());
    }

    /** @return list<string> */
    public function urlWarningKeys(): array
    {
        return array_values(array_unique([$this->urlWarningKey(), self::keyIgnoringScheme($this->withoutFragment)]));
    }

    private static function keyIgnoringScheme(string $url): string
    {
        return hash('sha256', substr($url, strpos($url, '://') + 3));
    }

    /**
     * Digests for host-scoped warnings: includes the exact host and its `www.`
     * apex counterpart without matching arbitrary subdomains.
     *
     * @return list<string>
     */
    public function hostWarningDigests(): array
    {
        $counterpart = str_starts_with($this->host, 'www.')
            ? substr($this->host, 4)
            : 'www.'.$this->host;

        $canonical = CanonicalHost::extract($this->host, stripWww: true);
        $hosts = [$this->host, $counterpart];
        if ($canonical !== '') {
            // Same normalization as publication, e.g. `www.www.example.com`.
            $hosts[] = $canonical;
            $hosts[] = 'www.'.$canonical;
        }

        return array_values(array_unique(array_map(
            static fn (string $host): string => hash('sha256', $host),
            $hosts,
        )));
    }

    /**
     * Digests for URL-scoped warnings: covers both `http://` and `https://` as
     * well as with/without URL fragments so a scheme switch or bare-domain
     * lookup never misses an active threat.
     *
     * @return list<string>
     */
    public function urlWarningDigests(): array
    {
        $swapScheme = static fn (string $value): string => str_starts_with($value, 'https://')
            ? 'http://'.substr($value, 8)
            : 'https://'.substr($value, 7);

        return array_values(array_unique([
            hash('sha256', $this->url),
            hash('sha256', $this->withoutFragment),
            hash('sha256', $swapScheme($this->url)),
            hash('sha256', $swapScheme($this->withoutFragment)),
        ]));
    }
}
