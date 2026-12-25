import { describe, expect, it } from 'vitest';
import {
    buildCodexUrlSearch,
    CODEX_CATEGORIES,
    CODEX_CATEGORY_LABELS,
    CODEX_STATUSES,
    CODEX_STATUS_LABELS,
    matchesProjectFilters,
    parseCodexUrlState,
    projectSearchKey,
    sortProjects,
    sumProjectContributions,
} from './data';
import type { CodexProject } from './types';

function makeProject(overrides: Partial<CodexProject> = {}): CodexProject {
    return {
        id: 1,
        slug: 'syrian-zone',
        name: 'Syrian Zone',
        name_ar: 'المساحة السورية',
        tagline_ar: 'بوابة مدنية سورية مفتوحة المصدر',
        description_ar: 'وصف كامل للمشروع',
        category: 'civic',
        status: 'active',
        github_repo: 'syrianzone/syrianzone',
        github_url: 'https://github.com/syrianzone/syrianzone',
        homepage_url: 'https://syrian.zone',
        docs_url: null,
        license: 'MIT',
        primary_language: 'TypeScript',
        languages: ['TypeScript', 'PHP'],
        topics: ['syria', 'laravel'],
        maintainers: [{ github: 'hadealahmad', name: 'هادي الأحمد', role_ar: 'مؤسس' }],
        stars_count: 103,
        forks_count: 30,
        open_issues_count: 16,
        repo_pushed_at: '2026-12-24T22:19:24Z',
        github_synced_at: '2026-12-25T08:15:00Z',
        looking_for_contributors: true,
        contribution_guide_ar: 'اقرأ التوثيق',
        is_featured: true,
        is_own_repo: true,
        is_hidden: false,
        sort_order: 1,
        version: 1,
        updated_at: null,
        ...overrides,
    };
}

describe('Domain/codex', () => {
    it('provides Arabic labels for every category and status', () => {
        for (const cat of CODEX_CATEGORIES) {
            expect(CODEX_CATEGORY_LABELS[cat]).toBeTruthy();
        }
        for (const status of CODEX_STATUSES) {
            expect(CODEX_STATUS_LABELS[status]).toBeTruthy();
        }
    });

    it('filters projects by normalized Arabic/English search, category, language, and help flag', () => {
        const projects = [
            makeProject(),
            makeProject({
                id: 2,
                slug: 'syrotp',
                name: 'SyrOTP',
                name_ar: 'بروتوكول تحقق عكسي',
                category: 'dev-tools',
                primary_language: 'Python',
                languages: ['Python'],
                looking_for_contributors: false,
                stars_count: 14,
                is_featured: false,
                sort_order: 2,
            }),
        ];
        const keys = new Map(projects.map((p) => [p.slug, projectSearchKey(p)]));

        expect(
            projects.filter((p) => matchesProjectFilters(p, { category: ['civic'] }, keys, '')),
        ).toHaveLength(1);

        expect(
            projects.filter((p) => matchesProjectFilters(p, { language: ['php'] }, keys, '')),
        ).toHaveLength(1);

        expect(
            projects.filter((p) => matchesProjectFilters(p, { help: ['yes'] }, keys, '')),
        ).toHaveLength(1);

        expect(
            projects.filter((p) => matchesProjectFilters(p, {}, keys, 'المساحه')),
        ).toHaveLength(1);
    });

    it('sorts projects by stars, recent activity, or featured order', () => {
        const olderHighStars = makeProject({
            slug: 'a',
            stars_count: 200,
            repo_pushed_at: '2025-01-01T00:00:00Z',
            is_featured: false,
            sort_order: 5,
        });
        const newerLowStars = makeProject({
            slug: 'b',
            stars_count: 10,
            repo_pushed_at: '2026-12-25T00:00:00Z',
            is_featured: true,
            sort_order: 1,
        });

        expect(sortProjects([olderHighStars, newerLowStars], 'stars')[0].slug).toBe('a');
        expect(sortProjects([olderHighStars, newerLowStars], 'recent')[0].slug).toBe('b');
        expect(sortProjects([olderHighStars, newerLowStars], 'featured')[0].slug).toBe('b');
    });

    it('round-trips URL query state cleanly', () => {
        const query = buildCodexUrlSearch({
            tab: 'community',
            query: 'laravel',
            category: ['civic', 'dev-tools'],
            language: ['TypeScript'],
            help: ['yes'],
            status: ['archived', 'active'],
            license: ['MIT', 'Apache-2.0'],
            sort: 'stars',
        });

        expect(parseCodexUrlState(query)).toEqual({
            tab: 'community',
            query: 'laravel',
            category: ['civic', 'dev-tools'],
            language: ['TypeScript'],
            help: ['yes'],
            status: ['archived', 'active'],
            license: ['MIT', 'Apache-2.0'],
            sort: 'stars',
        });
    });

    it('sums only the selected project contribution counts for each period', () => {
        const first = {
            slug: 'first',
            name_ar: 'المشروع الأول',
            commits: 50,
            weekly_contributions: 1,
            monthly_contributions: 4,
            yearly_contributions: 30,
            role_ar: null,
        };
        const second = {
            slug: 'second',
            name_ar: 'المشروع الثاني',
            commits: 80,
            weekly_contributions: 0,
            monthly_contributions: 7,
            yearly_contributions: 45,
            role_ar: null,
        };

        expect(sumProjectContributions([first], 'weekly_contributions')).toBe(1);
        expect(sumProjectContributions([second], 'weekly_contributions')).toBe(0);
        expect(sumProjectContributions([first, second], 'monthly_contributions')).toBe(11);
        expect(sumProjectContributions([first, second], 'yearly_contributions')).toBe(75);
        expect(sumProjectContributions([second], 'total_contributions')).toBe(80);
        expect(sumProjectContributions([first, { ...second, yearly_contributions: null }], 'yearly_contributions')).toBeNull();
    });
});
