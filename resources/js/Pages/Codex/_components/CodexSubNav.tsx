import { Link } from '@inertiajs/react';
import { FolderGit2, Home, Users } from 'lucide-react';
import { cn } from '@/Lib/utils';

export type CodexNavSection = 'home' | 'projects' | 'explore';

const NAV_ITEMS: readonly {
    id: CodexNavSection;
    href: string;
    label: string;
    icon: typeof Home;
}[] = [
    { id: 'home', href: '/codex', label: 'عن المجتمع', icon: Home },
    { id: 'projects', href: '/codex/projects', label: 'دليل المشاريع', icon: FolderGit2 },
    { id: 'explore', href: '/codex/explore', label: 'المساهمون', icon: Users },
];

interface CodexSubNavProps {
    active: CodexNavSection;
}

export function CodexSubNav({ active }: CodexSubNavProps) {
    return (
        <nav
            aria-label="أقسام مجتمع كوديكس"
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/40 p-1"
        >
            {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                    <Link
                        key={item.id}
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isActive
                                ? 'bg-card text-foreground shadow-sm ring-1 ring-border/60'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Icon
                            className={cn('h-4 w-4', isActive && 'text-primary')}
                            aria-hidden="true"
                        />
                        {item.label}
                    </Link>
                );
            })}
        </nav>
    );
}
