export type CodexCategory =
    | 'civic'
    | 'web-apps'
    | 'mobile-apps'
    | 'desktop-apps'
    | 'dev-tools'
    | 'libraries'
    | 'ai-data'
    | 'bots-extensions'
    | 'security-infra'
    | 'islamic'
    | 'education'
    | 'design-fonts'
    | 'games'
    | 'other';

export type CodexStatus = 'active' | 'maintaining' | 'seeking_maintainers' | 'archived';

export interface CodexMaintainer {
    github: string;
    name: string;
    role_ar: string | null;
}

export interface CodexProject {
    id: number;
    slug: string;
    name: string;
    name_ar: string;
    tagline_ar: string;
    description_ar: string;
    category: CodexCategory;
    status: CodexStatus;
    github_repo: string | null;
    github_url: string | null;
    homepage_url: string | null;
    docs_url: string | null;
    license: string | null;
    primary_language: string | null;
    languages: string[];
    topics: string[];
    maintainers: CodexMaintainer[];
    stars_count: number;
    forks_count: number;
    open_issues_count: number;
    repo_pushed_at: string | null;
    github_synced_at: string | null;
    looking_for_contributors: boolean;
    contribution_guide_ar: string | null;
    is_featured: boolean;
    is_own_repo: boolean;
    is_hidden: boolean;
    sort_order: number;
    version: number;
    updated_at: string | null;
}

export interface CodexDeveloperProjectRef {
    slug: string;
    name_ar: string;
    commits: number;
    weekly_contributions: number | null;
    monthly_contributions: number | null;
    yearly_contributions: number | null;
    role_ar: string | null;
}

export interface CodexDeveloper {
    username: string;
    display_name: string | null;
    avatar_url: string;
    github_url: string;
    weekly_contributions: number;
    monthly_contributions: number;
    yearly_contributions: number;
    total_contributions: number;
    is_maintainer: boolean;
    projects: CodexDeveloperProjectRef[];
}

export interface CodexGithubContributor {
    username: string;
    avatar_url: string;
    github_url: string;
    daily_contributions: number;
    monthly_contributions: number;
    yearly_contributions: number;
    total_contributions: number;
}

export interface CodexDiscordChannel {
    slug: string;
    name: string;
    title_ar: string;
    description_ar: string;
    kind: 'core' | 'discovery' | 'showcase' | 'social';
}

export interface CodexCharterRule {
    id: string;
    title_ar: string;
    description_ar: string;
}

export interface CodexGettingStartedStep {
    id: string;
    title_ar: string;
    description_ar: string;
}

export interface CodexResourceItem {
    id: string;
    title_ar: string;
    description_ar: string;
    url: string;
    tag_ar: string;
}

export interface CodexCommunity {
    discord: {
        invite_url: string;
        title_ar: string;
        subtitle_ar: string;
        channels: CodexDiscordChannel[];
    };
    charter: CodexCharterRule[];
    getting_started: CodexGettingStartedStep[];
    resources: CodexResourceItem[];
}

export interface CodexHubStats {
    projects_count: number;
    developers_count: number;
    looking_for_contributors_count: number;
    languages_count: number;
    total_stars: number;
}

export interface CodexHubProps {
    featured_projects: CodexProject[];
    community: CodexCommunity;
    top_developers: CodexDeveloper[];
    stats: CodexHubStats;
}

export interface CodexProjectsPageProps {
    projects: CodexProject[];
    stats?: CodexHubStats;
    synced_at: string | null;
    discord_invite_url?: string;
}

export interface CodexExploreProps {
    developers: CodexDeveloper[];
    github_contributors?: CodexGithubContributor[];
    stats: {
        developers_count: number;
        github_contributors_count?: number;
        projects_count: number;
        maintainers_count: number;
    };
    discord_invite_url: string;
    synced_at: string | null;
    github_synced_at?: string | null;
}

export interface CodexShowProps {
    project: CodexProject;
    related: CodexProject[];
    project_contributors_count?: number;
    discord_invite_url: string;
}

export interface CodexAdminPageProps {
    projects: CodexProject[];
    pendingSuggestionsCount: number;
}

export interface CodexProjectInput {
    slug: string;
    name: string;
    name_ar: string;
    tagline_ar: string;
    description_ar: string;
    category: CodexCategory;
    status: CodexStatus;
    github_repo: string | null;
    github_url: string | null;
    homepage_url: string | null;
    docs_url: string | null;
    license: string | null;
    primary_language: string | null;
    languages: string[];
    topics: string[];
    maintainers: CodexMaintainer[];
    stars_count: number;
    forks_count: number;
    open_issues_count: number;
    looking_for_contributors: boolean;
    contribution_guide_ar: string | null;
    is_featured: boolean;
    is_own_repo: boolean;
    is_hidden: boolean;
    sort_order: number;
}
