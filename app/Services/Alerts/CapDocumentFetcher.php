<?php

namespace App\Services\Alerts;

use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Downloads CAP and RSS documents from public, allowlisted HTTPS endpoints. */
final class CapDocumentFetcher
{
    public function __construct(private readonly SafeRemoteImageFetcher $guard) {}

    /**
     * @param  array<string, string>  $headers
     */
    public function fetch(string $url, int $timeout, array $headers): Response
    {
        $url = EmergencyAlertRules::sourceUrl($url, maxLength: 500);
        $target = $url !== null ? $this->guard->resolvePublicHttpTarget($url) : null;
        if ($target === null || ! defined('CURLOPT_RESOLVE')) {
            throw new RuntimeException('The CAP document address is unavailable or outside the public allowlist.');
        }

        $curl = $target['resolve'] !== null ? [CURLOPT_RESOLVE => [$target['resolve']]] : [];
        $response = Http::connectTimeout(min($timeout, 5))
            ->timeout($timeout)
            ->withoutRedirecting()
            ->withHeaders($headers + [
                'User-Agent' => 'SyrianZone-AlertsSync/1.0 (+https://syrian.zone/alerts)',
                'Accept-Encoding' => 'identity',
            ])
            ->withOptions([
                'proxy' => '',
                'decode_content' => false,
                'curl' => $curl,
                'progress' => static function ($total, $downloaded): void {
                    if ($total > CapParser::MAX_DOCUMENT_BYTES || $downloaded > CapParser::MAX_DOCUMENT_BYTES) {
                        throw new RuntimeException('The CAP document exceeds the download size limit.');
                    }
                },
            ])
            ->get($target['url']);

        // Verify the stored body as well as the transfer counters.
        if (strlen($response->body()) > CapParser::MAX_DOCUMENT_BYTES) {
            throw new RuntimeException('The CAP document exceeds the download size limit.');
        }

        return $response;
    }
}
