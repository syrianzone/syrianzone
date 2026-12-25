import { useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowUpLeft,
    BookOpen,
    Code2,
    ExternalLink,
    GitFork,
    Globe,
    HandHeart,
    PencilLine,
    Scale,
    Star,
    Users,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Avatar, AvatarFallback, AvatarImage } from '@/Components/ui/avatar';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import DirectorySuggestionDialog from '@/Domain/suggestions/DirectorySuggestionDialog';
import {
    CODEX_CATEGORIES,
    CODEX_CATEGORY_LABELS,
    CODEX_STATUS_LABELS,
    formatCodexDate,
    formatCodexNumber,
    projectInitials,
    projectOwnerAvatarUrl,
} from '@/Domain/codex/data';
import type { CodexShowProps } from '@/Domain/codex/types';
import { ProjectCard } from './_components/ProjectCard';

export default function CodexShow({
    project,
    related,
    project_contributors_count = 0,
}: CodexShowProps) {
    const [editOpen, setEditOpen] = useState(false);

    const pushedLabel = formatCodexDate(project.repo_pushed_at);
    const syncedLabel = formatCodexDate(project.github_synced_at);
    const avatarUrl = projectOwnerAvatarUrl(project, 128);
    const categories = CODEX_CATEGORIES.map((c) => ({
        id: c,
        label: CODEX_CATEGORY_LABELS[c],
    }));

    const docsHref = project.docs_url
        ?? (project.github_url ? `${project.github_url.replace(/\/$/, '')}#readme` : null);

    const relatedSlice = related.slice(0, 3);

    return (
        <MainLayout>
            <PageHeader
                breadcrumbs={[
                    { label: 'مجتمع كوديكس', href: '/codex' },
                    { label: 'دليل المشاريع', href: '/codex/projects' },
                    { label: project.name_ar },
                ]}
                leading={
                    <Avatar className="h-14 w-14 rounded-2xl border border-border/70 bg-muted/40">
                        {avatarUrl && (
                            <AvatarImage
                                src={avatarUrl}
                                alt=""
                                className="object-cover"
                            />
                        )}
                        <AvatarFallback
                            aria-hidden="true"
                            className="rounded-2xl text-sm font-bold text-muted-foreground"
                        >
                            {projectInitials(project)}
                        </AvatarFallback>
                    </Avatar>
                }
                title={project.name_ar}
                subtitle={
                    project.github_repo ? (
                        <span dir="ltr" className="inline-block font-mono text-xs text-muted-foreground">
                            {project.github_repo}
                        </span>
                    ) : undefined
                }
                description={project.tagline_ar}
                divider
                meta={
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">
                            {CODEX_CATEGORY_LABELS[project.category]}
                        </Badge>
                        <Badge variant="outline">
                            {CODEX_STATUS_LABELS[project.status]}
                        </Badge>
                        {project.looking_for_contributors && (
                            <Badge
                                variant="outline"
                                className="gap-1 border-success/40 bg-success/10 text-success"
                            >
                                <HandHeart className="h-3 w-3" aria-hidden="true" />
                                يبحث عن مساهمين
                            </Badge>
                        )}
                    </div>
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        {project.github_url && (
                            <Button asChild size="sm">
                                <a
                                    href={project.github_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <Code2 className="me-1.5 h-4 w-4" aria-hidden="true" />
                                    المستودع على GitHub
                                    <ExternalLink className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                            </Button>
                        )}
                        {project.homepage_url && (
                            <Button asChild size="sm" variant="secondary">
                                <a
                                    href={project.homepage_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <Globe className="me-1.5 h-4 w-4" aria-hidden="true" />
                                    الموقع
                                    <ExternalLink className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                            </Button>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditOpen(true)}
                        >
                            <PencilLine className="me-1.5 h-4 w-4" aria-hidden="true" />
                            اقترح تعديلاً
                        </Button>
                    </div>
                }
            />

            <PageBody className="space-y-10 pt-6">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
                    {/* Main description & contribution guide */}
                    <div className="space-y-6 lg:col-span-8">
                        <Card className="border-border/70 bg-card">
                            <CardContent className="space-y-5 p-6">
                                <h2 className="text-lg font-bold text-foreground">عن المشروع</h2>
                                <p className="whitespace-pre-line text-sm leading-7 text-foreground/90">
                                    {project.description_ar}
                                </p>

                                {(project.languages.length > 0 || project.topics.length > 0) && (
                                    <div className="space-y-3 border-t border-border/60 pt-4">
                                        {project.languages.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="me-1 text-xs font-semibold text-muted-foreground">
                                                    التقنيات واللغات:
                                                </span>
                                                {project.languages.map((lang) => (
                                                    <Badge key={lang} variant="secondary" className="text-xs">
                                                        <span dir="ltr">{lang}</span>
                                                    </Badge>
                                                ))}
                                            </div>
                                        )}
                                        {project.topics.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="me-1 text-xs font-semibold text-muted-foreground">
                                                    الوسوم:
                                                </span>
                                                {project.topics.map((topic) => (
                                                    <Badge key={topic} variant="outline" className="text-xs">
                                                        <span dir="ltr">#{topic}</span>
                                                    </Badge>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {(project.contribution_guide_ar || project.looking_for_contributors) && (
                            <Card className="border-success/30 bg-card">
                                <CardContent className="space-y-3 p-6">
                                    <div className="flex items-center gap-2 text-success">
                                        <HandHeart className="h-5 w-5" aria-hidden="true" />
                                        <h2 className="text-lg font-bold text-foreground">
                                            كيف تساهم في هذا المشروع؟
                                        </h2>
                                    </div>
                                    <p className="text-sm leading-7 text-muted-foreground">
                                        {project.contribution_guide_ar
                                            ?? 'هذا المشروع مفتوح للمساهمة عبر GitHub. يمكنك تصفّح القضايا المفتوحة ومراجعة التوثيق في المستودع قبل إرسال مساهمتك.'}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                        {project.github_url && (
                                            <Button asChild size="sm" variant="secondary">
                                                <a
                                                    href={`${project.github_url.replace(/\/$/, '')}/issues`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <AlertCircle className="me-1.5 h-4 w-4" aria-hidden="true" />
                                                    القضايا المفتوحة ({formatCodexNumber(project.open_issues_count)})
                                                </a>
                                            </Button>
                                        )}
                                        {docsHref && (
                                            <Button asChild size="sm" variant="outline">
                                                <a
                                                    href={docsHref}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <BookOpen className="me-1.5 h-4 w-4" aria-hidden="true" />
                                                    التوثيق
                                                    <ExternalLink className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                                </a>
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        )}
                    </div>

                    {/* Sidebar: Repo metadata & Maintainers */}
                    <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
                        <Card className="border-border/70 bg-card">
                            <CardContent className="space-y-4 p-5">
                                <h2 className="text-base font-bold text-foreground">
                                    معلومات المستودع
                                </h2>

                                <div className="grid grid-cols-3 divide-x divide-x-reverse divide-border/60 rounded-xl border border-border/60 bg-muted/25 py-3 text-center">
                                    <div className="px-2">
                                        <div className="inline-flex items-center justify-center gap-1 text-base font-bold tabular-nums text-foreground">
                                            <Star className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                                            <span>{formatCodexNumber(project.stars_count)}</span>
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                                            النجوم
                                        </div>
                                    </div>
                                    <div className="px-2">
                                        <div className="inline-flex items-center justify-center gap-1 text-base font-bold tabular-nums text-foreground">
                                            <GitFork className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                            <span>{formatCodexNumber(project.forks_count)}</span>
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                                            التفرّعات
                                        </div>
                                    </div>
                                    <div className="px-2">
                                        <div className="inline-flex items-center justify-center gap-1 text-base font-bold tabular-nums text-foreground">
                                            <AlertCircle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                            <span>{formatCodexNumber(project.open_issues_count)}</span>
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                                            القضايا
                                        </div>
                                    </div>
                                </div>

                                <dl className="divide-y divide-border/50 text-sm">
                                    {project.primary_language && (
                                        <div className="flex items-center justify-between gap-2 py-2.5 first:pt-0">
                                            <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                                                <Code2 className="h-4 w-4" aria-hidden="true" />
                                                اللغة الأساسية
                                            </dt>
                                            <dd dir="ltr" className="font-semibold text-foreground">
                                                {project.primary_language}
                                            </dd>
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between gap-2 py-2.5 first:pt-0">
                                        <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                                            <Scale className="h-4 w-4" aria-hidden="true" />
                                            الترخيص
                                        </dt>
                                        <dd dir="ltr" className="font-semibold text-foreground">
                                            {project.license ?? 'غير محدّد'}
                                        </dd>
                                    </div>
                                    {pushedLabel && (
                                        <div className="flex items-center justify-between gap-2 py-2.5 last:pb-0">
                                            <dt className="text-muted-foreground">آخر نشاط</dt>
                                            <dd className="font-medium tabular-nums text-foreground">
                                                {pushedLabel}
                                            </dd>
                                        </div>
                                    )}
                                    {syncedLabel && (
                                        <div className="flex items-center justify-between gap-2 py-2.5 last:pb-0">
                                            <dt className="text-muted-foreground">آخر تحديث للبيانات</dt>
                                            <dd className="font-medium tabular-nums text-foreground">
                                                {syncedLabel}
                                            </dd>
                                        </div>
                                    )}
                                </dl>
                            </CardContent>
                        </Card>

                        {project.maintainers.length > 0 && (
                            <Card className="border-border/70 bg-card">
                                <CardContent className="space-y-3 p-5">
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="text-base font-bold text-foreground">
                                            المشرفون والجهات
                                        </h2>
                                        <Link
                                            href={
                                                project_contributors_count > 0
                                                    ? `/codex/explore?project=${encodeURIComponent(project.slug)}`
                                                    : '/codex/explore'
                                            }
                                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                        >
                                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                                            {project_contributors_count > 0
                                                ? `مساهمو المشروع (${formatCodexNumber(project_contributors_count)})`
                                                : 'المساهمون'}
                                        </Link>
                                    </div>
                                    <ul className="space-y-2">
                                        {project.maintainers.map((m) => (
                                            <li key={m.github}>
                                                <a
                                                    href={`https://github.com/${encodeURIComponent(m.github)}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-3 rounded-lg border border-border/60 p-2.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
                                                >
                                                    <Avatar className="h-9 w-9 shrink-0 border border-border/60">
                                                        <AvatarImage
                                                            src={`https://github.com/${encodeURIComponent(m.github)}.png?size=72`}
                                                            alt=""
                                                        />
                                                        <AvatarFallback aria-hidden="true" className="text-xs font-bold">
                                                            {m.github.slice(0, 2).toUpperCase()}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="truncate text-sm font-semibold text-foreground">
                                                            {m.name}
                                                        </div>
                                                        <div className="truncate text-xs text-muted-foreground">
                                                            <span dir="ltr">@{m.github}</span>
                                                            {m.role_ar ? ` · ${m.role_ar}` : ''}
                                                        </div>
                                                    </div>
                                                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                                </a>
                                            </li>
                                        ))}
                                    </ul>
                                </CardContent>
                            </Card>
                        )}
                    </aside>
                </div>

                {/* Related Projects */}
                {relatedSlice.length > 0 && (
                    <section
                        aria-labelledby="codex-related-heading"
                        className="space-y-4 border-t border-border/70 pt-8"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 id="codex-related-heading" className="text-lg font-bold text-foreground">
                                مشاريع سورية مشابهة
                            </h2>
                            <Link
                                href="/codex/projects"
                                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                            >
                                كل المشاريع
                                <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                        </div>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {relatedSlice.map((item) => (
                                <ProjectCard key={item.slug} project={item} />
                            ))}
                        </div>
                    </section>
                )}
            </PageBody>

            <DirectorySuggestionDialog
                module="codex"
                open={editOpen}
                onOpenChange={setEditOpen}
                defaultKind="edit"
                fixedTarget={{
                    id: project.slug,
                    label: project.name_ar,
                    subtitle: project.github_repo ?? project.name,
                }}
                categories={categories}
                defaultCategoryId={project.category}
            />
        </MainLayout>
    );
}
