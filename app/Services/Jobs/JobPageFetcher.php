<?php

namespace App\Services\Jobs;

use App\Support\Security\SafeRemoteImageFetcher;
use GuzzleHttp\Psr7\Uri;
use GuzzleHttp\Psr7\UriResolver;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Opens an official job page for jobs:sync. Every hop is resolved, checked and
 * pinned to public addresses, so neither a source nor a redirect can point the
 * server at an internal service.
 */
class JobPageFetcher
{
    private const USER_AGENT = 'Mozilla/5.0 (compatible; SyrianZoneJobs/1.0; +https://syrian.zone/jobs)';

    private const MAX_HOPS = 5;

    private const MAX_BYTES = 5 * 1024 * 1024;

    public function __construct(
        private readonly SafeRemoteImageFetcher $guard,
    ) {}

    /**
     * The body of a page that answered 200. Anything else throws: a source
     * that did not answer says nothing about its jobs. `$token` is the access
     * token of a source that asks for one.
     *
     * @throws JobSourceException
     */
    public function body(string $url, ?string $token = null): string
    {
        $response = $this->open($url, $token);
        if ($response->status() !== 200) {
            throw new JobSourceException("HTTP {$response->status()}");
        }

        $body = $response->body();
        if (trim($body) === '') {
            throw new JobSourceException('empty response');
        }
        // The transfer limit in open() counts compressed bytes.
        if (strlen($body) > self::MAX_BYTES) {
            throw new JobSourceException('response too large');
        }

        return $body;
    }

    /** True only when the server says the page no longer exists. */
    public function isGone(string $url): bool
    {
        try {
            return in_array($this->open($url)->status(), [404, 410], true);
        } catch (JobSourceException) {
            return false;
        }
    }

    /** @throws JobSourceException */
    private function open(string $url, ?string $token = null): Response
    {
        $site = self::site($url);

        for ($hop = 0; $hop <= self::MAX_HOPS; $hop++) {
            $target = $this->guard->resolvePublicHttpTarget($url);
            if ($target === null) {
                throw new JobSourceException('address not found or not public');
            }

            $options = [
                'progress' => static function ($total, $downloaded): void {
                    if ($total > self::MAX_BYTES || $downloaded > self::MAX_BYTES) {
                        throw new JobSourceException('response too large');
                    }
                },
            ];
            if ($target['resolve'] !== null) {
                $options['curl'] = [CURLOPT_RESOLVE => [$target['resolve']]];
            }

            $headers = ['User-Agent' => self::USER_AGENT, 'Accept-Language' => 'ar,en;q=0.8'];
            // The token belongs to the source's own site: a redirect to
            // another one, or to plain HTTP, goes without it.
            if ($token !== null && $site !== null && self::site($url) === $site) {
                $headers += ['Authorization' => 'Bearer '.$token, 'Accept' => 'application/json'];
            }

            try {
                $response = Http::withHeaders($headers)
                    ->connectTimeout(10)
                    ->timeout(30)
                    ->retry(2, 2000, throw: false)
                    ->withoutRedirecting()
                    ->withOptions($options)
                    ->get($target['url']);
            } catch (\Throwable $e) {
                throw new JobSourceException('no answer: '.class_basename($e), previous: $e);
            }

            $location = trim((string) $response->header('Location'));
            if (! $response->redirect() || $location === '') {
                return $response;
            }

            try {
                $url = (string) UriResolver::resolve(new Uri($target['url']), new Uri($location));
            } catch (\InvalidArgumentException $e) {
                throw new JobSourceException('a redirect to a broken address', previous: $e);
            }
        }

        throw new JobSourceException('too many redirects');
    }

    /** The HTTPS host of an address; null for anything else. */
    private static function site(string $url): ?string
    {
        $parts = parse_url($url);
        $isHttps = is_array($parts) && strtolower($parts['scheme'] ?? '') === 'https' && isset($parts['host']);

        return $isHttps ? strtolower($parts['host']) : null;
    }
}
