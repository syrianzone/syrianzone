import { useMemo } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowUpLeft,
    Code2,
    ExternalLink,
    GitPullRequest,
    Users,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Avatar, AvatarFallback, AvatarImage } from '@/Components/ui/avatar';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Discord } from '@/Components/ui/icons';
import { CodexCommunityIcon } from '@/Components/Icons/ProjectIcons';
import { formatCodexNumber } from '@/Domain/codex/data';
import type { CodexHubProps } from '@/Domain/codex/types';
import { CodexSubNav } from './_components/CodexSubNav';
import { ProjectCard } from './_components/ProjectCard';

const OPEN_SOURCE_CARDS = [
    {
        icon: Code2,
        title: 'شيفرة مفتوحة وتدوم',
        body: 'تُنشر الشيفرة علناً برخصة حرة ليتمكّن الجميع من قراءتها والتعلّم منها وتطويرها باستمرار.',
    },
    {
        icon: Users,
        title: 'المساهمة ليست برمجة فقط',
        body: 'تصميم الواجهات، التوثيق، الترجمة، واختبار الميزات كلها مساهمات مهمّة تحتاجها المشاريع المفتوحة.',
    },
    {
        icon: GitPullRequest,
        title: 'ابدأ بخطوة صغيرة',
        body: 'اختر مشروعاً من الدليل يلائم اهتمامك وابدأ بإصلاح بسيط أو تحسين واضح في التوثيق أو الواجهة.',
    },
] as const;

export default function CodexIndex({
    featured_projects,
    community,
    top_developers = [],
    stats,
}: CodexHubProps) {
    const highlightedProjects = useMemo(
        () => featured_projects.slice(0, 3),
        [featured_projects],
    );

    const topAvatarStack = useMemo(
        () => top_developers.slice(0, 6),
        [top_developers],
    );

    const resources = community.resources;

    const getHost = (url: string): string => {
        try {
            return new URL(url).hostname.replace(/^www\./, '');
        } catch {
            return '';
        }
    };

    return (
        <MainLayout>
            <PageHeader
                breadcrumbs={[
                    { label: 'مجتمع كوديكس', href: '/codex' },
                    { label: 'عن المجتمع' },
                ]}
                title="مجتمع كوديكس سوريا"
                description="مساحة مجتمعية تطوّعية للمشاريع السورية مفتوحة المصدر — تجمع المبرمجين والمصمّمين وصنّاع الأدوات في مكان واحد."
                footer={<CodexSubNav active="home" />}
                divider
            />

            <PageBody className="space-y-12 pt-6">
                {/* 1. Focal Intro Card: Purely about the Codex Syria community space */}
                <section
                    aria-labelledby="codex-intro-heading"
                    className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-primary/20 bg-primary/5 p-6 sm:p-8 lg:flex-row lg:items-center"
                >
                    <div className="flex items-start gap-4">
                        <span
                            aria-hidden="true"
                            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-border/70 bg-card shadow-xs"
                        >
                            <CodexCommunityIcon className="h-9 w-9" />
                        </span>
                        <div className="max-w-[60ch] space-y-2">
                            <h2
                                id="codex-intro-heading"
                                className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl"
                            >
                                مساحة للنقاش وتبادل الخبرات التقنية
                            </h2>
                            <p className="text-sm leading-7 text-muted-foreground sm:text-[15px]">
                                <strong className="font-semibold text-foreground">كوديكس سوريا</strong>{' '}
                                مجتمع تطوّعي مفتوح على ديسكورد يجمع المبرمجين والمصمّمين والمهتمين بالتقنية
                                والبرمجيات مفتوحة المصدر لتبادل الخبرات، ومناقشة الأفكار والمشاريع، والتعلّم
                                المشترك بروح الاحترام والتعاون — للمبتدئين وأصحاب الخبرة على حد سواء.
                            </p>
                        </div>
                    </div>

                    <Button asChild size="default" className="shrink-0">
                        <a
                            href={community.discord.invite_url}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <Discord className="me-2 h-4 w-4" aria-hidden="true" />
                            دخول سيرفر ديسكورد
                            <ExternalLink className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                    </Button>
                </section>

                {/* 2. What is Open Source? (Clean 3-card row + compact beginner links) */}
                <section aria-labelledby="codex-opensource-heading" className="space-y-5">
                    <div className="max-w-[65ch] space-y-1.5">
                        <h2
                            id="codex-opensource-heading"
                            className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl"
                        >
                            ما هي المشاريع مفتوحة المصدر؟
                        </h2>
                        <p className="text-sm leading-relaxed text-muted-foreground">
                            برمجيات وأدوات تُنشر شيفرتها علناً برخصة حرة لتكون متاحة للجميع تعلّماً واستخداماً ومشاركةً في التطوير.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        {OPEN_SOURCE_CARDS.map(({ icon: Icon, title, body }) => (
                            <div
                                key={title}
                                className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-5"
                            >
                                <span
                                    aria-hidden="true"
                                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-primary"
                                >
                                    <Icon className="h-4 w-4" />
                                </span>
                                <div className="space-y-1.5">
                                    <h3 className="text-base font-bold text-foreground">{title}</h3>
                                    <p className="text-sm leading-relaxed text-muted-foreground">
                                        {body}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>

                {/* 3. Curated Technical Resources */}
                {resources.length > 0 && (
                    <section
                        aria-labelledby="codex-resources-heading"
                        className="space-y-5 border-t border-border/70 pt-10"
                    >
                        <div className="max-w-[65ch] space-y-1.5">
                            <h2
                                id="codex-resources-heading"
                                className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl"
                            >
                                مراجع ومصادر مفيدة
                            </h2>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                أدلة ومعايير وأدوات مختارة تساعدك في التعلّم والمساهمة وبناء مشاريع أكثر جودة وأماناً.
                            </p>
                        </div>

                        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
                            <div className="grid grid-cols-1 md:grid-cols-2">
                                {resources.map((resource, index) => {
                                    const host = getHost(resource.url);
                                    const isSecondCol = index % 2 === 1;
                                    const hasTopBorder = index > 0;
                                    const hasDesktopTopBorder = index >= 2;
                                    return (
                                        <a
                                            key={resource.id}
                                            href={resource.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={`group flex flex-col justify-between gap-2.5 p-5 transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                                                hasTopBorder ? 'border-t border-border/60' : ''
                                            } ${
                                                hasDesktopTopBorder ? 'md:border-t' : 'md:border-t-0'
                                            } ${
                                                isSecondCol ? 'md:border-s md:border-border/60' : ''
                                            }`}
                                        >
                                            <div className="space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {resource.tag_ar && (
                                                            <Badge variant="secondary" className="text-[11px] font-medium">
                                                                {resource.tag_ar}
                                                            </Badge>
                                                        )}
                                                        {host && (
                                                            <span dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                                                                {host}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <ExternalLink
                                                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                                                        aria-hidden="true"
                                                    />
                                                </div>
                                                <h3 className="text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-primary sm:text-[15px]">
                                                    {resource.title_ar}
                                                </h3>
                                                <p className="text-xs leading-relaxed text-muted-foreground">
                                                    {resource.description_ar}
                                                </p>
                                            </div>
                                        </a>
                                    );
                                })}
                            </div>
                        </div>
                    </section>
                )}

                {/* 4. Featured Projects + Sleek Contributors Footer Strip */}
                {highlightedProjects.length > 0 && (
                    <section
                        aria-labelledby="codex-featured-projects-heading"
                        className="space-y-5 border-t border-border/70 pt-10"
                    >
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div>
                                <h2
                                    id="codex-featured-projects-heading"
                                    className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl"
                                >
                                    مختارات من الدليل
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    نماذج من المشاريع السورية مفتوحة المصدر المدرجة في الدليل.
                                </p>
                            </div>
                            <Button asChild size="sm" variant="secondary">
                                <Link href="/codex/projects">
                                    تصفّح كل المشاريع ({formatCodexNumber(stats.projects_count)})
                                    <ArrowUpLeft className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                            </Button>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                            {highlightedProjects.map((project) => (
                                <ProjectCard key={project.slug} project={project} />
                            ))}
                        </div>

                        {topAvatarStack.length > 0 && (
                            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border/70 bg-card p-5 sm:flex-row sm:items-center">
                                <div className="flex flex-wrap items-center gap-3.5">
                                    <div className="flex items-center [&>*:not(:first-child)]:-ms-2.5">
                                        {topAvatarStack.map((dev) => (
                                            <Avatar
                                                key={dev.username}
                                                className="h-9 w-9 border-2 border-card bg-muted"
                                            >
                                                <AvatarImage src={dev.avatar_url} alt="" />
                                                <AvatarFallback
                                                    aria-hidden="true"
                                                    className="text-[11px] font-bold"
                                                >
                                                    {dev.username.slice(0, 2).toUpperCase()}
                                                </AvatarFallback>
                                            </Avatar>
                                        ))}
                                    </div>
                                    <div>
                                        <div className="text-sm font-bold text-foreground">
                                            مساهمو مشاريع الدليل ({formatCodexNumber(stats.developers_count)})
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            المطوّرون المشاركون في المستودعات السورية المدرجة في الدليل.
                                        </p>
                                    </div>
                                </div>
                                <Button asChild size="sm" variant="outline" className="shrink-0">
                                    <Link href="/codex/explore">
                                        استعراض المساهمين
                                        <ArrowUpLeft
                                            className="ms-1.5 h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                </Button>
                            </div>
                        )}
                    </section>
                )}
            </PageBody>
        </MainLayout>
    );
}
