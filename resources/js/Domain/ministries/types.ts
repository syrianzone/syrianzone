import type { MinistryUniversitiesSummary } from '@/Domain/universities/types';

export type MinistryKind = 'ministry' | 'sovereign';

export type MinistryStatus = 'current' | 'merged' | 'split' | 'abolished';

export type MinistrySubordinateBodyKind =
    | 'directorate'
    | 'agency'
    | 'authority'
    | 'commission'
    | 'company'
    | 'committee'
    | 'institute'
    | 'other';

export interface MinistryHierarchyMember {
    name_ar: string;
    role_title_ar: string;
    tier: string;
    tier_label_ar: string;
    is_acting: boolean;
    started_at: string | null;
    first_seen_at: string | null;
    last_seen_at: string | null;
    mentions_count: number;
    decree: string | null;
    source_url: string | null;
    govtcvs_slug: string | null;
    govtcvs_url: string | null;
    portrait_url: string | null;
    institution_name_ar: string | null;
}

export interface MinistryHierarchyTier {
    tier: string;
    tier_label_ar: string;
    members: MinistryHierarchyMember[];
}

export interface MinistrySubordinateBody {
    id: string;
    slug: string;
    name_ar: string;
    name_en: string | null;
    kind: MinistrySubordinateBodyKind | string;
    description_ar: string | null;
    official_entity_id: string | null;
    syofficial_url: string | null;
    website: string | null;
    head_name_ar: string | null;
    head_title_ar: string | null;
    head_govtcvs_slug: string | null;
    head_govtcvs_url: string | null;
    head_portrait_url: string | null;
    source_url: string | null;
    first_seen_at: string | null;
    last_seen_at: string | null;
}

export interface MinistryHierarchy {
    leadership_tiers: MinistryHierarchyTier[];
    subordinate_bodies: MinistrySubordinateBody[];
    stats: {
        leadership_count: number;
        subordinate_bodies_count: number;
    };
}

export interface MinistryMeta {
    updated_at: string;
    source_name_ar: string;
    source_url: string;
    source_json_url: string;
}

export interface GovernmentEra {
    id: string;
    label_ar: string;
    short_label_ar: string;
    period_ar: string;
    start_date: string;
    end_date: string | null;
    summary_ar: string;
    source_url: string;
}

export interface MinistryRef {
    slug: string;
    name_ar: string;
    status: MinistryStatus;
    kind: MinistryKind;
}

export interface MinistryHolder {
    name: string;
    title: string;
    era: string;
    start_date: string | null;
    end_date: string | null;
    is_current: boolean;
    decree: string | null;
    notes: string | null;
    source_url: string;
    source_label: string;
    govtcvs_slug: string | null;
    govtcvs_url: string | null;
    portrait_url: string | null;
    bio_summary_ar: string | null;
    office_status: string | null;
    cv_completeness: string | null;
}

export interface MinistryLineageEvent {
    date: string;
    kind: string;
    label_ar: string;
    decree?: string | null;
    related_slugs?: string[];
    related_ministries?: MinistryRef[];
    source_url: string;
}

export interface MinistrySummary {
    slug: string;
    kind: MinistryKind;
    name_ar: string;
    name_en: string;
    status: MinistryStatus;
    sort_order: number;
    official_entity_id: string | null;
    entity_image: string | null;
    entity_description_ar: string | null;
    predecessors: MinistryRef[];
    successors: MinistryRef[];
    lineage_summary_ar: string | null;
    lineage_events?: MinistryLineageEvent[];
    jard_url: string;
    current_holder: MinistryHolder | null;
    holders: MinistryHolder[];
    deputies: MinistryHolder[];
}

export interface MinistryRestructuring {
    id: string;
    date: string;
    kind: string;
    title_ar: string;
    summary_ar: string;
    decree?: string | null;
    from_slugs: string[];
    to_slugs: string[];
    from_ministries: MinistryRef[];
    to_ministries: MinistryRef[];
    source_url: string;
}

export interface MinistryOfficialAccount {
    id: string;
    name_ar: string;
    name_en: string;
    description_ar: string | null;
    image: string | null;
    socials: Record<string, string>;
    syofficial_url: string;
}

export interface MinistryGovApp {
    id: string;
    name_ar: string;
    description_ar: string | null;
    icon: string | null;
    has_guide: boolean;
    url: string;
    website: string | null;
}

export interface MinistryPromise {
    id: string;
    number: number;
    title: string;
    status: string;
    display_state: string;
    statement_date: string | null;
    deadline_date: string | null;
    speaker_name: string;
    speaker_slug: string | null;
    is_current_minister: boolean;
    url: string;
}

export interface MinistrySource {
    label_ar: string;
    url: string;
}

export interface MinistriesIndexProps {
    meta: MinistryMeta;
    eras: GovernmentEra[];
    restructurings: MinistryRestructuring[];
    all_ministries: MinistrySummary[];
    stats: {
        current_ministries: number;
        historical_ministries: number;
        sovereign_bodies: number;
        eras_count: number;
    };
}

export interface MinistryGovWebSummary {
    slug: string;
    url: string;
    score: number | null;
    automated_score: number | null;
    health_status: string;
    checked_at: string | null;
    gov_web_url: string;
}

export interface MinistryShowProps {
    meta: MinistryMeta;
    eras: GovernmentEra[];
    ministry: MinistrySummary;
    hierarchy?: MinistryHierarchy;
    official_accounts: {
        primary: MinistryOfficialAccount | null;
        affiliated: MinistryOfficialAccount[];
    };
    gov_web?: MinistryGovWebSummary | null;
    gov_apps: MinistryGovApp[];
    promises: MinistryPromise[];
    sources: MinistrySource[];
    siblings: MinistryRef[];
    universities_summary?: MinistryUniversitiesSummary | null;
}

export const MINISTRY_STATUS_LABELS: Record<MinistryStatus, string> = {
    current: 'قائمة حالياً',
    merged: 'مُدمجة',
    split: 'مُقسّمة',
    abolished: 'مُلغاة',
};

export const MINISTRY_KIND_LABELS: Record<MinistryKind, string> = {
    ministry: 'وزارة سورية',
    sovereign: 'هيئة سيادية',
};

export const PROMISE_STATE_LABELS: Record<string, string> = {
    pending: 'قيد المتابعة',
    in_progress: 'قيد التنفيذ',
    fulfilled: 'تحقق',
    partially_fulfilled: 'تحقق جزئياً',
    broken: 'لم يتحقق',
    overdue: 'متأخر',
    postponed: 'مؤجّل',
    retracted: 'مسحوب',
};

export const RESTRUCTURING_KIND_LABELS: Record<string, string> = {
    merge: 'دمج وزاري',
    split: 'فصل وإعادة هيكلة',
    established: 'استحداث وزارة',
    abolished: 'إلغاء منصب',
    reshuffle: 'تعديل حكومي',
    transition: 'تحوّل دستوري',
};

export const SUBORDINATE_BODY_KIND_LABELS: Record<string, string> = {
    directorate: 'مديرية',
    agency: 'مؤسسة',
    authority: 'هيئة',
    commission: 'هيئة عامة',
    company: 'شركة عامة',
    committee: 'لجنة',
    institute: 'معهد',
    other: 'جهة تابعة',
};

/**
 * Determine whether a holder tenure was active during a given government era.
 * Uses strict boundary comparison so a handover on the exact boundary day
 * (e.g., 2025-03-29 or 2026-05-09) attributes the outgoing holder to the
 * previous era and the incoming holder to the new era.
 */
export function holderActiveInEra(holder: MinistryHolder, era: GovernmentEra): boolean {
    if (holder.era === era.id) return true;
    const hStart = holder.start_date;
    if (!hStart) return false;
    const hEnd = holder.is_current ? '9999-12-31' : (holder.end_date ?? hStart);
    const eStart = era.start_date;
    const eEnd = era.end_date ?? '9999-12-31';

    return hStart < eEnd && hEnd > eStart;
}

export function eraLabelById(eras: GovernmentEra[], eraId: string): string {
    return eras.find((e) => e.id === eraId)?.short_label_ar ?? eraId;
}
