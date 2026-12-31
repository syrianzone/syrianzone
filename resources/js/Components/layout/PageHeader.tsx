import { Link } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { cn } from '@/Lib/utils';
import { Node } from '@/Components/brand/Node';
import { PageShell, type ShellWidth } from './PageShell';

export type Crumb = {
    label: string;
    href?: string;
    onBefore?: () => boolean | void;
};

/**
 * Shared breadcrumb trail matching the gold-standard /syid/flag navigation:
 * Node dot separators, clickable parent links, and aria-current="page" on the leaf.
 */
export function PageBreadcrumbs({
    items,
    className,
}: {
    items: Crumb[];
    className?: string;
}) {
    if (items.length === 0) return null;

    return (
        <nav aria-label="مسار التنقل" className={cn('text-[13px] text-muted-foreground', className)}>
            <ol className="flex flex-wrap items-center gap-2">
                {items.map((c, i) => (
                    <li key={i} className="flex min-w-0 items-center gap-2">
                        {i > 0 && <Node size="xs" className="shrink-0 opacity-75" />}
                        {c.href && i < items.length - 1 ? (
                            <Link
                                href={c.href}
                                onBefore={c.onBefore}
                                className="transition-colors hover:text-foreground"
                            >
                                {c.label}
                            </Link>
                        ) : (
                            <span
                                aria-current={i === items.length - 1 ? 'page' : undefined}
                                className={cn(i === items.length - 1 && 'truncate font-medium text-foreground')}
                            >
                                {c.label}
                            </span>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}

/**
 * Direct, anti-slop page header (shadcn + gemini-frontend-design):
 * - Opens straight into the Beiruti <h1> on the page ground (no banner box, no eyebrow, no decorative badges).
 * - Optional breadcrumbs for nested/detail pages only.
 * - Optional leading visual, subtitle, factual metadata badges, end-aligned action(s), footer slot, and bottom hairline divider.
 */
export function PageHeader({
    title,
    subtitle,
    description,
    meta,
    leading,
    actions,
    footer,
    breadcrumbs,
    divider = false,
    width = 'default',
    dir,
    className,
}: {
    title: ReactNode;
    subtitle?: ReactNode;
    description?: ReactNode;
    meta?: ReactNode;
    leading?: ReactNode;
    actions?: ReactNode;
    footer?: ReactNode;
    breadcrumbs?: Crumb[];
    divider?: boolean;
    width?: ShellWidth;
    dir?: 'rtl' | 'ltr';
    className?: string;
}) {
    return (
        <header dir={dir} className={cn('bg-background', className)}>
            <PageShell
                width={width}
                className={cn(
                    'pt-6 md:pt-8',
                    divider ? 'border-b border-border pb-5 md:pb-6' : 'pb-4 md:pb-5',
                )}
            >
                {breadcrumbs && breadcrumbs.length > 0 && (
                    <PageBreadcrumbs items={breadcrumbs} className="mb-2.5" />
                )}

                <div
                    className={cn(
                        'flex flex-wrap justify-between gap-x-6 gap-y-3',
                        leading || meta ? 'items-start' : 'items-end',
                    )}
                >
                    <div className={cn('min-w-[min(100%,18rem)] flex-1', leading && 'flex items-start gap-4 sm:gap-5')}>
                        {leading && <div className="shrink-0">{leading}</div>}
                        <div className="min-w-0 flex-1">
                            <h1 className="font-display text-[28px] font-extrabold leading-[1.15] tracking-tight text-foreground md:text-[34px]">
                                {title}
                            </h1>
                            {subtitle && (
                                <div className="mt-1 text-sm font-medium text-muted-foreground">
                                    {subtitle}
                                </div>
                            )}
                            {meta && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                    {meta}
                                </div>
                            )}
                            {description && (
                                <p
                                    className={cn(
                                        'max-w-[62ch] text-sm leading-relaxed text-muted-foreground md:text-[15px]',
                                        subtitle || meta ? 'mt-2' : 'mt-1',
                                    )}
                                >
                                    {description}
                                </p>
                            )}
                        </div>
                    </div>

                    {actions && (
                        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                            {actions}
                        </div>
                    )}
                </div>

                {footer && <div className="mt-4">{footer}</div>}
            </PageShell>
        </header>
    );
}
