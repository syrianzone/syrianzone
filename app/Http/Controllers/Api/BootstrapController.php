<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Bootstrap\BootstrapPayload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class BootstrapController extends Controller
{
    public function show(Request $request, BootstrapPayload $bootstrap): JsonResponse|Response
    {
        $payload = $bootstrap->build();

        $etag = '"'.substr(sha1((string) json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)), 0, 16).'"';
        $cacheControl = 'public, max-age=300, stale-while-revalidate=3600';

        if ($this->matchesIfNoneMatch($request, $etag)) {
            return response('', 304)
                ->header('ETag', $etag)
                ->header('Cache-Control', $cacheControl);
        }

        return Envelope::make($payload)
            ->header('ETag', $etag)
            ->header('Cache-Control', $cacheControl);
    }

    private function matchesIfNoneMatch(Request $request, string $etag): bool
    {
        $header = $request->header('If-None-Match');
        if (! is_string($header) || trim($header) === '') {
            return false;
        }

        $target = trim($etag, '"');
        foreach (explode(',', $header) as $candidate) {
            $clean = trim($candidate);
            if ($clean === '*') {
                return true;
            }
            if (str_starts_with($clean, 'W/')) {
                $clean = substr($clean, 2);
            }
            if (trim($clean, '"') === $target) {
                return true;
            }
        }

        return false;
    }
}
