<?php

namespace App\Services\GovWeb;

use App\Models\GovWebAudit;
use App\Models\GovWebSite;
use App\Support\Facts;
use Illuminate\Support\Collection;

/**
 * Canonical array representations for tracked government websites, audit
 * snapshots, history rows, and merged rule compliance breakdowns.
 */
final class GovWebPresenter
{
    /** @var array<string, array<string, mixed>>|null */
    private ?array $ministriesBySlug = null;

    /**
     * @return array{
     *     id: string,
     *     slug: string,
     *     name_ar: string,
     *     name_en: string|null,
     *     url: string,
     *     canonical_host: string,
     *     category: string,
     *     official_entity_id: string|null,
     *     gov_app_id: string|null,
     *     syrian_site_id: int|null,
     *     source_type: 'official_entity'|'gov_app'|'syrian_site'|'manual',
     *     ministry_slug: string|null,
     *     is_gov_sy: bool,
     *     is_active: bool,
     *     latest_audit_id: string|null,
     *     latest_score: int|null,
     *     latest_automated_score: int|null,
     *     latest_health_status: string,
     *     latest_http_status: int|null,
     *     latest_response_time_ms: int|null,
     *     latest_checked_at: string|null,
     *     latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *     manual_checks_count: int,
     *     notes_ar: string|null,
     *     ministry_context: array{
     *         slug: string,
     *         name_ar: string,
     *         status: string,
     *         kind: string,
     *         is_defunct: bool,
     *         lineage_summary_ar: string|null,
     *         successors: list<array{slug: string, name_ar: string, url: string}>
     *     }|null
     * }
     */
    public function site(GovWebSite $site): array
    {
        $latestAudit = $site->relationLoaded('latestAudit') ? $site->latestAudit : null;
        $axisScores = $latestAudit !== null ? $this->axisScores($latestAudit) : null;
        $manualChecks = GovWebService::activeManualChecks($site);

        return [
            'id' => (string) $site->id,
            'slug' => (string) $site->slug,
            'name_ar' => (string) $site->name_ar,
            'name_en' => $site->name_en !== null ? (string) $site->name_en : null,
            'url' => (string) $site->url,
            'canonical_host' => (string) $site->canonical_host,
            'category' => (string) $site->category,
            'official_entity_id' => $site->official_entity_id !== null ? (string) $site->official_entity_id : null,
            'gov_app_id' => $site->gov_app_id !== null ? (string) $site->gov_app_id : null,
            'syrian_site_id' => $site->syrian_site_id !== null ? (int) $site->syrian_site_id : null,
            'source_type' => self::sourceType($site),
            'ministry_slug' => $site->ministry_slug !== null ? (string) $site->ministry_slug : null,
            'is_gov_sy' => (bool) $site->is_gov_sy,
            'is_active' => (bool) $site->is_active,
            'latest_audit_id' => $site->latest_audit_id !== null ? (string) $site->latest_audit_id : null,
            'latest_score' => $site->latest_score !== null ? (int) $site->latest_score : null,
            'latest_automated_score' => $site->latest_automated_score !== null ? (int) $site->latest_automated_score : null,
            'latest_health_status' => (string) ($site->latest_health_status ?: 'unchecked'),
            'latest_http_status' => $site->latest_http_status !== null ? (int) $site->latest_http_status : null,
            'latest_response_time_ms' => $site->latest_response_time_ms !== null ? (int) $site->latest_response_time_ms : null,
            'latest_checked_at' => $site->latest_checked_at?->toIso8601String(),
            'latest_axis_scores' => $axisScores,
            'manual_checks_count' => count($manualChecks),
            'notes_ar' => $site->notes_ar !== null ? (string) $site->notes_ar : null,
            'ministry_context' => $this->ministryContext($site->ministry_slug),
        ];
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return list<array{
     *     id: string,
     *     slug: string,
     *     name_ar: string,
     *     name_en: string|null,
     *     url: string,
     *     canonical_host: string,
     *     category: string,
     *     official_entity_id: string|null,
     *     gov_app_id: string|null,
     *     syrian_site_id: int|null,
     *     source_type: 'official_entity'|'gov_app'|'syrian_site'|'manual',
     *     ministry_slug: string|null,
     *     is_gov_sy: bool,
     *     is_active: bool,
     *     latest_audit_id: string|null,
     *     latest_score: int|null,
     *     latest_automated_score: int|null,
     *     latest_health_status: string,
     *     latest_http_status: int|null,
     *     latest_response_time_ms: int|null,
     *     latest_checked_at: string|null,
     *     latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *     manual_checks_count: int,
     *     notes_ar: string|null,
     *     ministry_context: array{
     *         slug: string,
     *         name_ar: string,
     *         status: string,
     *         kind: string,
     *         is_defunct: bool,
     *         lineage_summary_ar: string|null,
     *         successors: list<array{slug: string, name_ar: string, url: string}>
     *     }|null
     * }>
     */
    public function sites(Collection $sites): array
    {
        return $sites->map(fn (GovWebSite $site): array => $this->site($site))->values()->all();
    }

    /**
     * Resolve the authoritative upstream directory owning this tracked website.
     *
     * @return 'official_entity'|'gov_app'|'syrian_site'|'manual'
     */
    public static function sourceType(GovWebSite $site): string
    {
        if ($site->syrian_site_id !== null) {
            return 'syrian_site';
        }

        if ($site->gov_app_id !== null && ($site->official_entity_id === null || $site->category === 'govapp')) {
            return 'gov_app';
        }

        if ($site->official_entity_id !== null && $site->official_entity_id !== '') {
            return 'official_entity';
        }

        return 'manual';
    }

    /**
     * Resolve current vs. defunct (merged/split/abolished) ministry context
     * from `resources/data/government/ministries.json`.
     *
     * @return array{
     *     slug: string,
     *     name_ar: string,
     *     status: string,
     *     kind: string,
     *     is_defunct: bool,
     *     lineage_summary_ar: string|null,
     *     successors: list<array{slug: string, name_ar: string, url: string}>
     * }|null
     */
    private function ministryContext(?string $ministrySlug): ?array
    {
        if (! is_string($ministrySlug) || $ministrySlug === '') {
            return null;
        }

        $bySlug = $this->ministriesBySlug();
        $ministry = $bySlug[$ministrySlug] ?? null;
        if (! is_array($ministry)) {
            return null;
        }

        $status = (string) ($ministry['status'] ?? 'current');
        $successors = $this->resolveCurrentSuccessors($ministrySlug, $bySlug);

        return [
            'slug' => $ministrySlug,
            'name_ar' => (string) ($ministry['name_ar'] ?? $ministrySlug),
            'status' => $status,
            'kind' => (string) ($ministry['kind'] ?? 'ministry'),
            'is_defunct' => $status !== 'current',
            'lineage_summary_ar' => isset($ministry['lineage_summary_ar']) && is_string($ministry['lineage_summary_ar'])
                ? $ministry['lineage_summary_ar']
                : null,
            'successors' => $successors,
        ];
    }

    /**
     * Follow successor links from a historical ministry until reaching active
     * (`status === 'current'`) replacement ministries, guarding against cycles.
     *
     * @param  array<string, array<string, mixed>>  $bySlug
     * @return list<array{slug: string, name_ar: string, url: string}>
     */
    private function resolveCurrentSuccessors(string $startSlug, array $bySlug): array
    {
        $start = $bySlug[$startSlug] ?? null;
        if (! is_array($start)) {
            return [];
        }

        $queue = is_array($start['successors'] ?? null) ? array_values($start['successors']) : [];
        $visited = [$startSlug => true];
        $resolved = [];
        $seenResolved = [];

        while ($queue !== []) {
            $slug = array_shift($queue);
            if (! is_string($slug) || $slug === '' || isset($visited[$slug])) {
                continue;
            }
            $visited[$slug] = true;

            $node = $bySlug[$slug] ?? null;
            if (! is_array($node)) {
                continue;
            }

            if ((string) ($node['status'] ?? 'current') === 'current') {
                if (! isset($seenResolved[$slug])) {
                    $seenResolved[$slug] = true;
                    $resolved[] = [
                        'slug' => $slug,
                        'name_ar' => (string) ($node['name_ar'] ?? $slug),
                        'url' => '/ministries/'.$slug,
                    ];
                }

                continue;
            }

            foreach (is_array($node['successors'] ?? null) ? $node['successors'] : [] as $next) {
                if (is_string($next) && $next !== '' && ! isset($visited[$next])) {
                    $queue[] = $next;
                }
            }
        }

        return $resolved;
    }

    /** @return array<string, array<string, mixed>> */
    private function ministriesBySlug(): array
    {
        if ($this->ministriesBySlug !== null) {
            return $this->ministriesBySlug;
        }

        $map = [];
        foreach (Facts::ministries()['ministries'] ?? [] as $ministry) {
            if (is_array($ministry) && is_string($ministry['slug'] ?? null) && $ministry['slug'] !== '') {
                $map[$ministry['slug']] = $ministry;
            }
        }

        return $this->ministriesBySlug = $map;
    }

    /**
     * @return array{
     *     id: string,
     *     site_id: string,
     *     run_month: string,
     *     checked_at: string,
     *     vantage: string,
     *     health_status: string,
     *     http_status: int|null,
     *     final_url: string|null,
     *     response_time_ms: int|null,
     *     tls_valid: bool|null,
     *     tls_expires_at: string|null,
     *     overall_score: int|null,
     *     automated_score: int|null,
     *     axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *     rule_results: list<array{rule_id: string, status: string, detail: string|null, value: string|int|float|bool|null}>,
     *     axe_violations_count: int|null,
     *     axe_summary: array{critical: int, serious: int, moderate: int, minor: int, top_rules: list<array{id: string, impact: string, nodes: int, help: string}>}|null,
     *     soft_404_flags: list<string>,
     *     scanner_version: string,
     *     notes_ar: string|null
     * }
     */
    public function audit(GovWebAudit $audit): array
    {
        $ruleResults = [];
        foreach (is_array($audit->rule_results) ? $audit->rule_results : [] as $item) {
            if (! is_array($item) || ! isset($item['rule_id'], $item['status'])) {
                continue;
            }
            $rawVal = $item['value'] ?? null;
            $val = (is_string($rawVal) || is_int($rawVal) || is_float($rawVal) || is_bool($rawVal)) ? $rawVal : null;
            $ruleResults[] = [
                'rule_id' => (string) $item['rule_id'],
                'status' => (string) $item['status'],
                'detail' => isset($item['detail']) && is_string($item['detail']) ? $item['detail'] : null,
                'value' => $val,
            ];
        }

        $axeSummary = null;
        if (is_array($audit->axe_summary)) {
            $topRules = [];
            foreach (is_array($audit->axe_summary['top_rules'] ?? null) ? $audit->axe_summary['top_rules'] : [] as $r) {
                if (! is_array($r) || ! isset($r['id'])) {
                    continue;
                }
                $topRules[] = [
                    'id' => (string) $r['id'],
                    'impact' => (string) ($r['impact'] ?? 'moderate'),
                    'nodes' => (int) ($r['nodes'] ?? 0),
                    'help' => (string) ($r['help'] ?? ''),
                ];
            }
            $axeSummary = [
                'critical' => (int) ($audit->axe_summary['critical'] ?? 0),
                'serious' => (int) ($audit->axe_summary['serious'] ?? 0),
                'moderate' => (int) ($audit->axe_summary['moderate'] ?? 0),
                'minor' => (int) ($audit->axe_summary['minor'] ?? 0),
                'top_rules' => $topRules,
            ];
        }

        return [
            'id' => (string) $audit->id,
            'site_id' => (string) $audit->site_id,
            'run_month' => (string) $audit->run_month,
            'checked_at' => $audit->checked_at->toIso8601String(),
            'vantage' => (string) $audit->vantage,
            'health_status' => (string) $audit->health_status,
            'http_status' => $audit->http_status !== null ? (int) $audit->http_status : null,
            'final_url' => $audit->final_url !== null ? (string) $audit->final_url : null,
            'response_time_ms' => $audit->response_time_ms !== null ? (int) $audit->response_time_ms : null,
            'tls_valid' => $audit->tls_valid !== null ? (bool) $audit->tls_valid : null,
            'tls_expires_at' => $audit->tls_expires_at?->toDateString(),
            'overall_score' => $audit->openedSite() ? (int) $audit->overall_score : null,
            'automated_score' => $audit->openedSite() ? (int) $audit->automated_score : null,
            'axis_scores' => $this->axisScores($audit),
            'rule_results' => $ruleResults,
            'axe_violations_count' => $audit->axe_violations_count !== null ? (int) $audit->axe_violations_count : null,
            'axe_summary' => $axeSummary,
            'soft_404_flags' => array_values(array_map('strval', is_array($audit->soft_404_flags) ? $audit->soft_404_flags : [])),
            'scanner_version' => (string) $audit->scanner_version,
            'notes_ar' => $audit->notes_ar !== null ? (string) $audit->notes_ar : null,
        ];
    }

    /**
     * @return array{
     *     id: string,
     *     run_month: string,
     *     checked_at: string,
     *     vantage: string,
     *     health_status: string,
     *     http_status: int|null,
     *     response_time_ms: int|null,
     *     overall_score: int|null,
     *     automated_score: int|null,
     *     axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null
     * }
     */
    public function historyEntry(GovWebAudit $audit): array
    {
        return [
            'id' => (string) $audit->id,
            'run_month' => (string) $audit->run_month,
            'checked_at' => $audit->checked_at->toIso8601String(),
            'vantage' => (string) $audit->vantage,
            'health_status' => (string) $audit->health_status,
            'http_status' => $audit->http_status !== null ? (int) $audit->http_status : null,
            'response_time_ms' => $audit->response_time_ms !== null ? (int) $audit->response_time_ms : null,
            'overall_score' => $audit->openedSite() ? (int) $audit->overall_score : null,
            'automated_score' => $audit->openedSite() ? (int) $audit->automated_score : null,
            'axis_scores' => $this->axisScores($audit),
        ];
    }

    /**
     * Merge catalog rules with latest automated results and human-verified manual checks.
     *
     * @return list<array{
     *     id: string,
     *     clause: string,
     *     axis: string,
     *     check_mode: string,
     *     weight: int,
     *     title_ar: string,
     *     description_ar: string,
     *     fix_hint_ar: string,
     *     status: string,
     *     source: string,
     *     detail: string|null,
     *     value: string|int|float|bool|null,
     *     manual_note_ar: string|null,
     *     manual_verified_at: string|null
     * }>
     */
    public function ruleBreakdown(GovWebSite $site, ?GovWebAudit $audit, GovWebCatalog $catalog): array
    {
        $autoByRule = [];
        if ($audit !== null && is_array($audit->rule_results)) {
            foreach ($audit->rule_results as $item) {
                if (is_array($item) && isset($item['rule_id'])) {
                    $autoByRule[(string) $item['rule_id']] = $item;
                }
            }
        }

        $manualChecks = GovWebService::activeManualChecks($site);
        $breakdown = [];

        foreach ($catalog->rules() as $rule) {
            $ruleId = $rule['id'];
            $auto = $autoByRule[$ruleId] ?? null;
            $manual = is_array($manualChecks[$ruleId] ?? null) ? $manualChecks[$ruleId] : null;

            $status = 'unverified';
            $source = $rule['check_mode'] === 'manual' ? 'manual_pending' : 'pending';
            $detail = null;
            $value = null;

            if ($auto !== null && isset($auto['status'])) {
                $status = (string) $auto['status'];
                $source = 'automated';
                $detail = isset($auto['detail']) && is_string($auto['detail']) ? $auto['detail'] : null;
                $rawVal = $auto['value'] ?? null;
                $value = (is_string($rawVal) || is_int($rawVal) || is_float($rawVal) || is_bool($rawVal)) ? $rawVal : null;
            }

            $manualNote = null;
            $manualVerifiedAt = null;
            if ($manual !== null && isset($manual['status'])) {
                $status = (string) $manual['status'];
                $source = 'manual';
                $manualNote = isset($manual['note_ar']) && is_string($manual['note_ar']) ? $manual['note_ar'] : null;
                $manualVerifiedAt = isset($manual['verified_at']) && is_string($manual['verified_at']) ? $manual['verified_at'] : null;
            }

            $breakdown[] = [
                'id' => $rule['id'],
                'clause' => $rule['clause'],
                'axis' => $rule['axis'],
                'check_mode' => $rule['check_mode'],
                'weight' => (int) $rule['weight'],
                'title_ar' => $rule['title_ar'],
                'description_ar' => $rule['description_ar'],
                'fix_hint_ar' => $rule['fix_hint_ar'],
                'status' => $status,
                'source' => $source,
                'detail' => $detail,
                'value' => $value,
                'manual_note_ar' => $manualNote,
                'manual_verified_at' => $manualVerifiedAt,
            ];
        }

        return $breakdown;
    }

    /**
     * @return array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null
     */
    private function axisScores(GovWebAudit $audit): ?array
    {
        if (! $audit->openedSite()) {
            return null;
        }

        $map = is_array($audit->axis_scores) ? $audit->axis_scores : [];

        return [
            'identity_domain' => max(0, min(100, (int) ($map['identity_domain'] ?? 0))),
            'security_tls' => max(0, min(100, (int) ($map['security_tls'] ?? 0))),
            'design_accessibility' => max(0, min(100, (int) ($map['design_accessibility'] ?? 0))),
            'content_services' => max(0, min(100, (int) ($map['content_services'] ?? 0))),
        ];
    }
}
