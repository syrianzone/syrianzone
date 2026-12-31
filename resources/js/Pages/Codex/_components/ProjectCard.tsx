import { Link } from '@inertiajs/react';
import { ArrowUpLeft, Code2, ExternalLink, GitFork, HandHeart, Scale, Star } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/Components/ui/avatar';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import {
    CODEX_CATEGORY_LABELS,
    CODEX_STATUS_LABELS,
    formatCodexNumber,
    projectInitials,
    projectOwnerAvatarUrl,
} from '@/Domain/codex/data';
import type { CodexProject } from '@/Domain/codex/types';

interface ProjectCardProps {
    project: CodexProject;
}

export function ProjectCard({ project }: ProjectCardProps) {
    const avatarUrl = projectOwnerAvatarUrl(project, 96);

    return (
        <Card className="flex h-full flex-col border-border/70 bg-card transition-colors hover:border-primary/40">
            <CardContent className="flex flex-1 flex-col justify-between gap-4 p-5">
                <div className="space-y-3">
                    <div className="flex items-start gap-3">
                        <Avatar className="h-11 w-11 shrink-0 rounded-xl border border-border/70 bg-muted/40">
                            {avatarUrl && (
                                <AvatarImage
                                    src={avatarUrl}
                                    alt=""
                                    loading="lazy"
                                    className="object-cover"
                                />
                            )}
                            <AvatarFallback
                                aria-hidden="true"
                                className="rounded-xl text-xs font-bold text-muted-foreground"
                            >
                                {projectInitials(project)}
                            </AvatarFallback>
                        </Avatar>

                        <div className="min-w-0 flex-1">
                            <h3 className="text-base font-bold leading-snug text-foreground">
                                <Link
                                    href={`/codex/projects/${project.slug}`}
                                    className="rounded-sm transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {project.name_ar}
                                </Link>
                            </h3>
                            {project.github_repo && (
                                <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                                    <span dir="ltr" className="inline-block">
                                        {project.github_repo}
                                    </span>
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="text-xs font-medium">
                            {CODEX_CATEGORY_LABELS[project.category]}
                        </Badge>
                        {project.looking_for_contributors && (
                            <Badge
                                variant="outline"
                                className="gap-1 border-success/40 bg-success/10 text-xs font-medium text-success"
                            >
                                <HandHeart className="h-3 w-3" aria-hidden="true" />
                                يبحث عن مساهمين
                            </Badge>
                        )}
                        {project.status === 'archived' && (
                            <Badge variant="outline" className="text-xs text-muted-foreground">
                                {CODEX_STATUS_LABELS[project.status]}
                            </Badge>
                        )}
                    </div>

                    <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                        {project.tagline_ar}
                    </p>
                </div>

                <div className="space-y-3 border-t border-border/50 pt-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                        {project.primary_language && (
                            <span className="inline-flex items-center gap-1">
                                <Code2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                <span dir="ltr">{project.primary_language}</span>
                            </span>
                        )}
                        {project.license && (
                            <span className="inline-flex items-center gap-1">
                                <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                                <span dir="ltr">{project.license}</span>
                            </span>
                        )}
                        <span
                            className="inline-flex items-center gap-1 tabular-nums"
                            title="نجوم GitHub"
                        >
                            <Star className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                            <span>{formatCodexNumber(project.stars_count)}</span>
                        </span>
                        {project.forks_count > 0 && (
                            <span
                                className="inline-flex items-center gap-1 tabular-nums"
                                title="التفرّعات (Forks)"
                            >
                                <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{formatCodexNumber(project.forks_count)}</span>
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        <Button asChild size="sm" variant="secondary" className="flex-1">
                            <Link href={`/codex/projects/${project.slug}`}>
                                تفاصيل المشروع
                                <ArrowUpLeft className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                        </Button>
                        {project.github_url && (
                            <Button asChild size="sm" variant="outline">
                                <a
                                    href={project.github_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`مستودع ${project.name_ar} على GitHub`}
                                >
                                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span className="ms-1 hidden sm:inline">GitHub</span>
                                </a>
                            </Button>
                        )}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
