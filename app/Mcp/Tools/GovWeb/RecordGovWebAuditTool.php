<?php

namespace App\Mcp\Tools\GovWeb;

use App\Services\GovWeb\GovWebPresenter;
use App\Services\GovWeb\GovWebRules;
use App\Services\GovWeb\GovWebService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('record-gov-web-audit')]
#[Title('Record Government Website Audit Snapshot')]
#[Description(
    'Record a monthly or ad-hoc scan snapshot for a tracked website. Automatically computes overall_score, '
    .'automated_score, and axis_scores from rule_results + existing manual_checks and updates latest_* fields.'
)]
#[IsDestructive]
class RecordGovWebAuditTool extends GovWebTool
{
    protected array $permissions = [PermissionCatalogue::GOVWEB_SCAN];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Tracked website slug.')
                ->required(),
            'target_url' => $schema->string()
                ->description('Optional original site URL that was scanned. When provided, the audit is rejected if the tracked site URL changed while the scan was in flight.')
                ->nullable(),
            'run_month' => $schema->string()
                ->description('Scan run month in YYYY-MM format (defaults to current month).')
                ->nullable(),
            'checked_at' => $schema->string()
                ->description('Optional ISO-8601 scan timestamp (defaults to now).')
                ->nullable(),
            'vantage' => $schema->string()
                ->enum(GovWebRules::VANTAGES)
                ->description('Scan vantage point: external, syria, or combined (default external).')
                ->nullable(),
            'health_status' => $schema->string()
                ->enum(GovWebRules::AUDIT_HEALTH_STATUSES)
                ->description('Observed health status: up, degraded, down, geo_blocked, or soft_404.')
                ->required(),
            'http_status' => $schema->integer()
                ->description('Final HTTP status code (e.g. 200, 404, 503).')
                ->nullable(),
            'final_url' => $schema->string()
                ->description('Final URL after following redirects.')
                ->nullable(),
            'response_time_ms' => $schema->integer()
                ->min(0)
                ->description('Measured TTFB in milliseconds.')
                ->nullable(),
            'tls_valid' => $schema->boolean()
                ->description('Whether the TLS certificate chain is valid and trusted.')
                ->nullable(),
            'tls_expires_at' => $schema->string()
                ->description('TLS certificate expiry date (YYYY-MM-DD).')
                ->nullable(),
            'overall_score' => $schema->integer()
                ->min(0)
                ->max(100)
                ->description('Optional precomputed overall score (0-100); computed automatically when rule_results is supplied.')
                ->nullable(),
            'automated_score' => $schema->integer()
                ->min(0)
                ->max(100)
                ->description('Optional precomputed automated score (0-100); computed automatically when rule_results is supplied.')
                ->nullable(),
            'axis_scores' => $schema->object([
                'identity_domain' => $schema->integer()->min(0)->max(100)->nullable(),
                'security_tls' => $schema->integer()->min(0)->max(100)->nullable(),
                'design_accessibility' => $schema->integer()->min(0)->max(100)->nullable(),
                'content_services' => $schema->integer()->min(0)->max(100)->nullable(),
            ])->description('Optional per-axis compliance scores (0-100); computed automatically when rule_results is supplied.')->nullable(),
            'rule_results' => $schema->array()
                ->items($schema->object([
                    'rule_id' => $schema->string()->required(),
                    'status' => $schema->string()->enum(GovWebRules::RULE_STATUSES)->required(),
                    'detail' => $schema->string()->nullable(),
                    'value' => $schema->string()->nullable(),
                ]))
                ->description('Evaluated rule results keyed by rule_id from resources/data/gov_web_rules.json.'),
            'axe_violations_count' => $schema->integer()
                ->min(0)
                ->description('Total axe-core WCAG violation groups detected.')
                ->nullable(),
            'axe_summary' => $schema->object([
                'critical' => $schema->integer(),
                'serious' => $schema->integer(),
                'moderate' => $schema->integer(),
                'minor' => $schema->integer(),
            ])->description('Optional axe-core violation impact summary.')->nullable(),
            'soft_404_flags' => $schema->array()
                ->items($schema->string())
                ->description('Detected soft-404, default-page, or cross-host redirect flags.'),
            'scanner_version' => $schema->string()
                ->description('Optional scanner version identifier (defaults to 1.0.0).')
                ->nullable(),
            'notes_ar' => $schema->string()
                ->description('Optional Arabic notes about this scan.')
                ->nullable(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovWebRules::recordAudit();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $service = app(GovWebService::class);
        $site = $service->findBySlugOrId((string) $data['slug']);

        if ($site === null) {
            return Response::error("No GovWebSite exists with slug \"{$data['slug']}\". Call list-gov-web-sites to see valid slugs.");
        }

        return $this->attempt(function () use ($service, $site, $data, $context) {
            $actor = Actor::fromAgent($context);
            $targetUrl = isset($data['target_url']) && trim((string) $data['target_url']) !== ''
                ? trim((string) $data['target_url'])
                : null;

            if ($targetUrl !== null) {
                $audit = $service->recordAuditIfUrlMatches($actor, $site, $data, $targetUrl);
                if ($audit === null) {
                    return Response::error(sprintf(
                        'Skipped audit for "%s": the tracked site URL changed while the scan was in flight (expected "%s"). Re-fetch the site via get-gov-web-site and rescan.',
                        (string) $data['slug'],
                        $targetUrl,
                    ));
                }
            } else {
                $audit = $service->recordAudit($actor, $site, $data);
            }

            $presenter = app(GovWebPresenter::class);

            return Response::structured([
                'recorded' => true,
                'audit' => $presenter->audit($audit),
                'site' => $presenter->site($site->fresh(['latestAudit']) ?? $site),
            ]);
        });
    }
}
