<?php

namespace App\Http\Controllers;

use Prometheus\CollectorRegistry;
use Prometheus\RenderTextFormat;

class MetricsController extends Controller
{
    public function index()
    {
        // Scrape-token guard: when METRICS_TOKEN is set, the scraper must send
        // it as a bearer token. In production, fail closed when unset so the
        // metrics endpoint is never accidentally exposed publicly.
        $token = config('services.metrics.token');
        if (! is_string($token) || $token === '') {
            if (app()->isProduction()) {
                return response()->json(['message' => 'Forbidden'], 403);
            }
        } elseif (! hash_equals($token, (string) request()->bearerToken())) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        // Shared storage via the app's database connection (bound in
        // AppServiceProvider): an InMemory registry constructed per request
        // would always render empty metrics.
        try {
            $registry = app(CollectorRegistry::class);
        } catch (\Throwable $e) {
            report($e);
            return response("metrics storage unavailable\n", 503, ['Content-Type' => 'text/plain']);
        }

        $renderer = new RenderTextFormat();
        $result = $renderer->render($registry->getMetricFamilySamples());

        return response($result, 200, ['Content-Type' => RenderTextFormat::MIME_TYPE]);
    }
}
