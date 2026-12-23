export type GovWebCategory =
    | 'ministry'
    | 'governorate'
    | 'authority'
    | 'university'
    | 'govapp'
    | 'media'
    | 'embassy'
    | 'other';

export type GovWebHealthStatus =
    | 'up'
    | 'degraded'
    | 'down'
    | 'geo_blocked'
    | 'soft_404'
    | 'unchecked';

export type GovWebAxisKey =
    | 'identity_domain'
    | 'security_tls'
    | 'design_accessibility'
    | 'content_services';

export type GovWebRuleStatus = 'pass' | 'fail' | 'warn' | 'na' | 'unverified';

export interface GovWebGuide {
    title_ar: string;
    issuer_ar: string;
    version: string;
    total_clauses_in_official_guide: number;
    official_url: string;
    pdf_url: string;
}

export interface GovWebAxis {
    key: GovWebAxisKey;
    label_ar: string;
    weight: number;
}

export interface GovWebRule {
    id: string;
    clause: string;
    axis: GovWebAxisKey;
    check_mode: 'automated' | 'manual';
    weight: number;
    title_ar: string;
    description_ar: string;
    fix_hint_ar: string;
}

export interface GovWebAxisScores {
    identity_domain: number;
    security_tls: number;
    design_accessibility: number;
    content_services: number;
}

export interface GovWebAxisAverages {
    identity_domain: number | null;
    security_tls: number | null;
    design_accessibility: number | null;
    content_services: number | null;
}

export interface GovWebMinistrySuccessor {
    slug: string;
    name_ar: string;
    url: string;
}

export interface GovWebMinistryContext {
    slug: string;
    name_ar: string;
    status: 'current' | 'merged' | 'split' | 'abolished' | string;
    kind: 'ministry' | 'sovereign' | string;
    is_defunct: boolean;
    lineage_summary_ar: string | null;
    successors: GovWebMinistrySuccessor[];
}

export interface GovWebSiteSummary {
    id: string;
    slug: string;
    name_ar: string;
    name_en: string | null;
    url: string;
    canonical_host: string;
    category: GovWebCategory;
    official_entity_id: string | null;
    gov_app_id: string | null;
    ministry_slug: string | null;
    is_gov_sy: boolean;
    is_active: boolean;
    latest_audit_id: string | null;
    latest_score: number | null;
    latest_automated_score: number | null;
    latest_health_status: GovWebHealthStatus;
    latest_http_status: number | null;
    latest_response_time_ms: number | null;
    latest_checked_at: string | null;
    latest_axis_scores: GovWebAxisScores | null;
    manual_checks_count: number;
    notes_ar: string | null;
    ministry_context?: GovWebMinistryContext | null;
}

export interface GovWebSummaryMetrics {
    total_sites: number;
    gov_sy_total: number;
    audited_sites: number;
    up_count: number;
    degraded_count: number;
    geo_blocked_count: number;
    soft_404_count: number;
    down_count: number;
    unchecked_count: number;
    average_score: number | null;
    ministries_average_score: number | null;
    median_response_time_ms: number | null;
    last_checked_at: string | null;
}

export interface GovWebCategoryBreakdown {
    category: GovWebCategory;
    count: number;
    audited_count: number;
    average_score: number | null;
}

export interface GovWebAxeTopRule {
    id: string;
    impact: string;
    nodes: number;
    help: string;
}

export interface GovWebAxeSummary {
    critical: number;
    serious: number;
    moderate: number;
    minor: number;
    top_rules: GovWebAxeTopRule[];
}

export interface GovWebRuleResult {
    rule_id: string;
    status: GovWebRuleStatus;
    detail: string | null;
    value: string | number | boolean | null;
}

export interface GovWebAuditDetail {
    id: string;
    site_id: string;
    run_month: string;
    checked_at: string;
    vantage: string;
    health_status: GovWebHealthStatus;
    http_status: number | null;
    final_url: string | null;
    response_time_ms: number | null;
    tls_valid: boolean | null;
    tls_expires_at: string | null;
    overall_score: number | null;
    automated_score: number | null;
    axis_scores: GovWebAxisScores | null;
    rule_results: GovWebRuleResult[];
    axe_violations_count: number | null;
    axe_summary: GovWebAxeSummary | null;
    soft_404_flags: string[];
    scanner_version: string;
    notes_ar: string | null;
}

export interface GovWebRuleBreakdownItem extends GovWebRule {
    status: GovWebRuleStatus;
    source: 'automated' | 'manual' | 'manual_pending' | 'pending';
    detail: string | null;
    value: string | number | boolean | null;
    manual_note_ar: string | null;
    manual_verified_at: string | null;
}

export interface GovWebHistoryEntry {
    id: string;
    run_month: string;
    checked_at: string;
    vantage: string;
    health_status: GovWebHealthStatus;
    http_status: number | null;
    response_time_ms: number | null;
    overall_score: number | null;
    automated_score: number | null;
    axis_scores: GovWebAxisScores | null;
}

export interface GovWebRelatedLinks {
    ministry_url: string | null;
    syofficial_url: string | null;
    gov_app_url: string | null;
}

export interface GovWebIndexPayload {
    guide: GovWebGuide;
    axes: GovWebAxis[];
    summary: GovWebSummaryMetrics;
    axis_averages: GovWebAxisAverages;
    category_breakdown: GovWebCategoryBreakdown[];
    sites: GovWebSiteSummary[];
    rules: GovWebRule[];
}

export interface GovWebShowPayload {
    guide: GovWebGuide;
    axes: GovWebAxis[];
    site: GovWebSiteSummary;
    latest_audit: GovWebAuditDetail | null;
    rule_breakdown: GovWebRuleBreakdownItem[];
    history: GovWebHistoryEntry[];
    related_links: GovWebRelatedLinks;
}

export interface GovWebRulesPayload {
    guide: GovWebGuide;
    axes: GovWebAxis[];
    rules: GovWebRule[];
}
