import { normalizeArabic } from '@/Lib/arabic';
import type {
    CodexCategory,
    CodexDeveloper,
    CodexDeveloperProjectRef,
    CodexProject,
    CodexStatus,
} from './types';

export const CODEX_CATEGORIES: readonly CodexCategory[] = [
    'civic',
    'web-apps',
    'mobile-apps',
    'desktop-apps',
    'dev-tools',
    'libraries',
    'ai-data',
    'bots-extensions',
    'security-infra',
    'islamic',
    'education',
    'design-fonts',
    'games',
    'other',
] as const;

export const CODEX_CATEGORY_LABELS: Record<CodexCategory, string> = {
    civic: 'أدوات مدنية',
    'web-apps': 'تطبيقات ويب',
    'mobile-apps': 'تطبيقات هواتف',
    'desktop-apps': 'تطبيقات سطح المكتب',
    'dev-tools': 'أدوات مطوّرين',
    libraries: 'مكتبات وحزم',
    'ai-data': 'ذكاء اصطناعي وبيانات',
    'bots-extensions': 'بوتات وإضافات متصفح',
    'security-infra': 'أمن سيبراني وبنية تحتية',
    islamic: 'مشاريع إسلامية وقرآنية',
    education: 'تعليم وتوثيق',
    'design-fonts': 'تصميم ورسوميات وخطوط',
    games: 'ألعاب وتجارب تفاعلية',
    other: 'أخرى',
};

export const CODEX_STATUSES: readonly CodexStatus[] = [
    'active',
    'maintaining',
    'seeking_maintainers',
    'archived',
] as const;

export const CODEX_STATUS_LABELS: Record<CodexStatus, string> = {
    active: 'نشط',
    maintaining: 'صيانة مستمرة',
    seeking_maintainers: 'يبحث عن مشرفين',
    archived: 'مؤرشف',
};

export type CodexSortKey = 'featured' | 'stars' | 'recent' | 'name';

export const CODEX_SORT_LABELS: Record<CodexSortKey, string> = {
    featured: 'المميّزة أولاً',
    stars: 'الأكثر نجوماً',
    recent: 'الأحدث نشاطاً',
    name: 'أبجدياً',
};

export type DeveloperMetricKey =
    | 'total_contributions'
    | 'yearly_contributions'
    | 'monthly_contributions'
    | 'weekly_contributions';

export const DEVELOPER_METRIC_LABELS: Record<DeveloperMetricKey, string> = {
    total_contributions: 'الإجمالي',
    yearly_contributions: 'هذا العام',
    monthly_contributions: 'هذا الشهر',
    weekly_contributions: 'هذا الأسبوع',
};

export function sumProjectContributions(
    projects: readonly CodexDeveloperProjectRef[],
    metric: DeveloperMetricKey,
): number | null {
    let total = 0;
    for (const project of projects) {
        const count = metric === 'total_contributions' ? project.commits : project[metric];
        if (count == null) return null;
        total += count;
    }
    return total;
}

const numberFormatter = new Intl.NumberFormat('ar-SY-u-nu-latn');
const dateFormatter = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
    timeZone: 'Asia/Damascus',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
});

export function formatCodexNumber(value: number): string {
    return numberFormatter.format(value);
}

export function formatCodexDate(iso: string | null): string | null {
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return dateFormatter.format(date);
}

/** GitHub owner/organization avatar URL derived from `github_repo` or first maintainer. */
export function projectOwnerAvatarUrl(
    project: Pick<CodexProject, 'github_repo' | 'maintainers'>,
    size = 96,
): string | null {
    const owner =
        project.github_repo?.split('/')[0]?.trim() ||
        project.maintainers[0]?.github?.trim();
    if (!owner) return null;
    return `https://github.com/${encodeURIComponent(owner)}.png?size=${size}`;
}

export function projectInitials(
    project: Pick<CodexProject, 'name' | 'github_repo'>,
): string {
    const base = project.name.trim() || project.github_repo?.split('/')[0] || 'CX';
    const parts = base.split(/[\s\-_]+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return base.slice(0, 2).toUpperCase();
}

export function projectSearchKey(project: CodexProject): string {
    return normalizeArabic(
        [
            project.name,
            project.name_ar,
            project.tagline_ar,
            project.description_ar,
            project.github_repo ?? '',
            project.primary_language ?? '',
            project.license ?? '',
            CODEX_CATEGORY_LABELS[project.category] ?? '',
            ...project.languages,
            ...project.topics,
            ...project.maintainers.flatMap((m) => [m.name, m.github]),
        ].join(' '),
    );
}

export function matchesProjectFilters(
    project: CodexProject,
    filters: Record<string, string[]>,
    keys: Map<string, string>,
    normalizedQuery: string,
): boolean {
    if (normalizedQuery && !(keys.get(project.slug) ?? '').includes(normalizedQuery)) {
        return false;
    }
    if (filters.category?.length && !filters.category.includes(project.category)) {
        return false;
    }
    if (filters.language?.length) {
        const projectLangs = new Set(
            [project.primary_language, ...project.languages]
                .filter((l): l is string => Boolean(l))
                .map((l) => l.toLowerCase()),
        );
        if (!filters.language.some((lang) => projectLangs.has(lang.toLowerCase()))) {
            return false;
        }
    }
    if (filters.status?.length && !filters.status.includes(project.status)) {
        return false;
    }
    if (filters.license?.length) {
        if (!project.license || !filters.license.includes(project.license)) {
            return false;
        }
    }
    if (filters.help?.length) {
        const wantHelp = filters.help[0] === 'yes';
        if (project.looking_for_contributors !== wantHelp) {
            return false;
        }
    }
    return true;
}

export function sortProjects(projects: CodexProject[], sort: string): CodexProject[] {
    const copy = [...projects];
    switch (sort) {
        case 'stars':
            return copy.sort((a, b) => b.stars_count - a.stars_count || a.sort_order - b.sort_order);
        case 'recent':
            return copy.sort((a, b) =>
                (b.repo_pushed_at ?? '').localeCompare(a.repo_pushed_at ?? '') || b.stars_count - a.stars_count,
            );
        case 'name':
            return copy.sort((a, b) => a.name_ar.localeCompare(b.name_ar, 'ar'));
        default:
            return copy.sort(
                (a, b) =>
                    Number(b.is_featured) - Number(a.is_featured)
                    || a.sort_order - b.sort_order
                    || b.stars_count - a.stars_count,
            );
    }
}

export function filterAndSortDevelopers(
    developers: CodexDeveloper[],
    options: {
        query: string;
        metric: DeveloperMetricKey;
        maintainersOnly: boolean;
    },
): CodexDeveloper[] {
    const normalized = normalizeArabic(options.query);

    return developers
        .filter((dev) => {
            if (options.maintainersOnly && !dev.is_maintainer) {
                return false;
            }
            if (!normalized) return true;

            const haystack = normalizeArabic(
                [
                    dev.username,
                    dev.display_name ?? '',
                    ...dev.projects.map((p) => p.name_ar),
                ].join(' '),
            );
            return haystack.includes(normalized);
        })
        .sort((a, b) => {
            const diff = b[options.metric] - a[options.metric];
            if (diff !== 0) return diff;
            return b.total_contributions - a.total_contributions || a.username.localeCompare(b.username);
        });
}

export function parseCodexUrlState(search: string): {
    tab: 'projects' | 'community' | 'resources';
    query: string;
    category: string[];
    language: string[];
    help: string[];
    status: string[];
    license: string[];
    sort: CodexSortKey;
} {
    const params = new URLSearchParams(search);
    const rawTab = params.get('tab');
    const tab: 'projects' | 'community' | 'resources' =
        rawTab === 'community' || rawTab === 'resources' ? rawTab : 'projects';
    const rawSort = params.get('sort');
    const sort: CodexSortKey =
        rawSort === 'stars' || rawSort === 'recent' || rawSort === 'name' ? rawSort : 'featured';

    return {
        tab,
        query: params.get('q') ?? '',
        category: params.get('cat') ? params.get('cat')!.split(',').filter(Boolean) : [],
        language: params.get('lang') ? params.get('lang')!.split(',').filter(Boolean) : [],
        help: params.get('help') === '1' ? ['yes'] : [],
        status: params.get('status')?.split(',').filter(Boolean) ?? [],
        license: params.getAll('license').filter(Boolean),
        sort,
    };
}

export function buildCodexUrlSearch(state: {
    tab: 'projects' | 'community' | 'resources';
    query: string;
    category?: string[];
    language?: string[];
    help?: string[];
    status?: string[];
    license?: string[];
    sort: string;
}): string {
    const params = new URLSearchParams();
    if (state.tab !== 'projects') params.set('tab', state.tab);
    if (state.query.trim()) params.set('q', state.query.trim());
    if (state.category?.length) params.set('cat', state.category.join(','));
    if (state.language?.length) params.set('lang', state.language.join(','));
    if (state.help?.includes('yes')) params.set('help', '1');
    if (state.status?.length) params.set('status', state.status.join(','));
    for (const license of state.license ?? []) params.append('license', license);
    if (state.sort && state.sort !== 'featured') params.set('sort', state.sort);

    const serialized = params.toString();
    return serialized ? `?${serialized}` : '';
}
