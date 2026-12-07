import React from 'react';
import { BookOpen, Code2, ExternalLink, Layers, PenTool, Smartphone, Users } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Card, CardContent } from '@/Components/ui/card';
import type { SyidMeayarFacts, SyidMeayarPlatform } from '@/Domain/syid/facts';

interface MeayarDesignSystemSectionProps {
    meayar: SyidMeayarFacts;
}

const PLATFORM_ICONS: Record<SyidMeayarPlatform['id'], React.ComponentType<{ className?: string }>> = {
    react: Code2,
    flutter: Layers,
    android: Smartphone,
    figma: PenTool,
};

/**
 * Geometric five-fold emblem from meayar.sy (MIT-licensed), rendered with
 * `currentColor` so it adapts cleanly across all 14 Syrian Zone themes.
 */
function MeayarEmblemMark({ className }: { className?: string }) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 235.88 224.35"
            fill="currentColor"
            aria-hidden="true"
            className={className}
        >
            <g>
                <path d="M171.31,202.53c-23.66,0-44.09-14.06-53.38-34.26-9.29,20.2-29.73,34.26-53.38,34.26v-10.68c26.49,0,48.04-21.55,48.04-48.04h10.68c0,26.49,21.55,48.04,48.04,48.04v10.68Z" />
                <path d="M142.84,224.35c-10.53-3.72-20.1-9.41-28.45-16.91-7.12-6.27-13.14-13.79-17.86-22.31l9.34-5.17c4.13,7.45,9.38,14.01,15.62,19.51,7.34,6.59,15.71,11.56,24.91,14.82l-3.56,10.07Z" />
                <path d="M93.02,224.33l-3.56-10.07c9.23-3.26,17.62-8.23,24.93-14.77,6.26-5.66,11.5-12.24,15.54-19.53l9.34,5.17c-4.62,8.33-10.59,15.83-17.75,22.3-8.37,7.49-17.96,13.17-28.51,16.89Z" />
                <rect x="112.59" y="126.13" width="10.68" height="17.68" />
            </g>
            <g>
                <path d="M190.93,188.28l-10.15-3.3c8.19-25.19-5.65-52.35-30.85-60.54l3.3-10.15c12.2,3.96,25.22,2.94,36.66-2.88,11.43-5.83,19.92-15.76,23.88-27.96l10.15,3.3c-4.85,14.92-15.21,27.05-29.19,34.17-6.32,3.22-13.03,5.24-19.86,6.04,16.32,15.08,23.36,38.85,16.06,61.33Z" />
                <path d="M184.27,152.49l-2.04-10.48c8.36-1.62,16.23-4.59,23.38-8.83,8.53-4.94,15.85-11.36,21.79-19.11l8.47,6.49c-6.79,8.87-15.16,16.21-24.87,21.83-8.17,4.83-17.18,8.24-26.74,10.1Z" />
                <path d="M209.79,168.2c-.25-9.79-2.38-19.31-6.34-28.28-3.45-7.71-8.08-14.72-13.77-20.82l7.81-7.28c6.5,6.96,11.79,14.96,15.73,23.77,4.53,10.27,6.97,21.15,7.26,32.34l-10.67.27Z" />
                <rect x="137.83" y="107.79" width="10.68" height="17.68" transform="translate(-11.99 216.76) rotate(-72)" />
            </g>
            <g>
                <path d="M143.05,82.94l-8.64-6.28c15.57-21.43,10.8-51.54-10.63-67.11l6.28-8.64c19.14,13.9,27.4,37.29,23.05,59.1,19.39-10.88,44.19-10.25,63.33,3.66l-6.28,8.64c-21.43-15.57-51.54-10.8-67.11,10.63Z" />
                <path d="M180.33,58.95l-10.6-1.3c1.04-8.45.65-16.85-1.17-24.96-2.06-9.64-5.91-18.59-11.44-26.63l8.79-6.05c6.33,9.2,10.73,19.43,13.08,30.4,2.07,9.26,2.53,18.88,1.34,28.55Z" />
                <path d="M150.26,43.49l-4.51-9.68c8.63-4.03,17.87-6.59,27.47-7.61,11.17-1.14,22.27-.09,33,3.09l-3.04,10.23c-9.39-2.79-19.1-3.7-28.85-2.71-8.4.9-16.5,3.14-24.06,6.67Z" />
                <rect x="124.69" y="81.61" width="17.68" height="10.68" transform="translate(-15.3 143.87) rotate(-54)" />
            </g>
            <g>
                <path d="M92.81,82.94c-15.57-21.43-45.68-26.2-67.11-10.63l-6.28-8.64c19.14-13.91,43.94-14.54,63.33-3.66-4.36-21.81,3.91-45.19,23.05-59.1l6.28,8.64c-21.43,15.57-26.2,45.68-10.63,67.11l-8.64,6.28Z" />
                <path d="M85.64,43.46c-7.72-3.6-15.83-5.82-24.1-6.6-9.81-1.02-19.5-.12-28.86,2.66l-3.04-10.23c10.71-3.18,21.8-4.2,32.95-3.04,9.45.89,18.74,3.43,27.57,7.55l-4.51,9.68Z" />
                <path d="M55.57,58.92c-1.16-9.45-.74-19.03,1.25-28.47,2.37-10.98,6.79-21.21,13.14-30.43l8.79,6.05c-5.55,8.07-9.42,17.02-11.49,26.6-1.74,8.26-2.11,16.66-1.09,24.94l-10.6,1.3Z" />
                <rect x="96.99" y="78.11" width="10.68" height="17.68" transform="translate(-31.57 76.75) rotate(-36)" />
            </g>
            <g>
                <path d="M44.93,188.27c-4.85-14.92-3.59-30.83,3.53-44.8,3.22-6.32,7.46-11.89,12.52-16.56-22.07-2.61-41.73-17.69-49.04-40.18l10.15-3.3c8.19,25.2,35.34,39.03,60.54,30.85l3.3,10.15c-12.21,3.97-22.14,12.45-27.96,23.88-5.83,11.43-6.85,24.45-2.88,36.66l-10.15,3.3Z" />
                <path d="M26.05,168.21l-10.67-.27c.29-11.17,2.74-22.03,7.29-32.28,3.77-8.71,9.05-16.76,15.7-23.88l7.81,7.28c-5.81,6.23-10.43,13.25-13.73,20.88-4,9.01-6.14,18.51-6.39,28.27Z" />
                <path d="M51.57,152.44c-9.35-1.81-18.33-5.17-26.69-9.99-9.71-5.65-18.07-13.01-24.88-21.9l8.47-6.49c5.96,7.78,13.28,14.22,21.75,19.15,7.32,4.21,15.19,7.16,23.38,8.75l-2.04,10.48Z" />
                <rect x="83.84" y="111.29" width="17.68" height="10.68" transform="translate(-31.5 34.34) rotate(-18)" />
            </g>
        </svg>
    );
}

export function MeayarDesignSystemSection({ meayar }: MeayarDesignSystemSectionProps) {
    const founder = meayar.volunteers.find((person) => person.is_founder) ?? meayar.volunteers[0];

    return (
        <section id="meayar" aria-labelledby="syid-meayar-heading" className="scroll-mt-24">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                    <h2 id="syid-meayar-heading" className="text-2xl font-bold text-foreground scroll-mt-24">
                        {meayar.section_title_ar}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        مبادرة تطوعية مفتوحة المصدر بترخيص {meayar.license}
                        {founder && (
                            <>
                                {' · '}أسّسها{' '}
                                <a
                                    href={founder.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-foreground hover:text-primary underline underline-offset-2"
                                >
                                    {founder.name_ar}
                                </a>
                            </>
                        )}{' '}
                        بمشاركة{' '}
                        <a
                            href={meayar.volunteers_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-foreground hover:text-primary underline underline-offset-2"
                        >
                            فريق معيار التطوعي
                        </a>
                        .
                    </p>
                </div>

                <a
                    href={meayar.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-10 px-5 rounded-lg transition-colors shadow-xs shrink-0"
                >
                    <span>تصفّح منصة معيار</span>
                    <span dir="ltr" className="font-mono text-[11px] opacity-90">
                        (meayar.sy)
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-90 shrink-0" aria-hidden="true" />
                </a>
            </div>

            <Card className="border border-border/80 rounded-xl overflow-hidden">
                <div className="p-5 sm:p-6 bg-muted/20 border-b border-border/60 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0 flex-1">
                        <div
                            className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary p-2.5"
                            aria-hidden="true"
                        >
                            <MeayarEmblemMark className="h-full w-full" />
                        </div>

                        <div className="min-w-0 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="inline-flex items-baseline gap-2 text-lg sm:text-xl font-bold text-foreground">
                                    <span>{meayar.name_ar}</span>
                                    <span dir="ltr" className="font-mono text-sm font-semibold text-muted-foreground">
                                        {meayar.name_en}
                                    </span>
                                </h3>
                                <Badge variant="secondary" className="text-[11px]">
                                    مفتوح المصدر · {meayar.license}
                                </Badge>
                                <Badge variant="outline" className="text-[11px]">
                                    مبادرة مجتمعية مستقلة
                                </Badge>
                            </div>

                            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-2xl">
                                {meayar.description_ar}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                                    <BookOpen className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                                    <span>التوثيق:</span>
                                </span>
                                {meayar.doc_links.map((doc) => (
                                    <a
                                        key={doc.id}
                                        href={doc.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline underline-offset-4"
                                    >
                                        <span>{doc.label_ar}</span>
                                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    </a>
                                ))}
                            </div>
                        </div>
                    </div>

                    <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 shrink-0 lg:w-64">
                        {meayar.stats.map((stat) => (
                            <div
                                key={stat.id}
                                className="flex flex-col-reverse items-center justify-center rounded-lg border border-border bg-card px-3 py-2.5 text-center"
                            >
                                <dt className="text-[11px] text-muted-foreground mt-0.5">{stat.label_ar}</dt>
                                <dd
                                    dir="ltr"
                                    className="font-mono text-sm sm:text-base font-bold text-foreground tabular-nums"
                                >
                                    {stat.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>

                <CardContent className="p-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {meayar.platforms.map((platform) => {
                            const PlatformIcon = PLATFORM_ICONS[platform.id];
                            return (
                                <div
                                    key={platform.id}
                                    className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors"
                                >
                                    <div className="space-y-2 min-w-0">
                                        <div className="flex items-center gap-2.5">
                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                <PlatformIcon className="h-4 w-4" aria-hidden="true" />
                                            </span>
                                            <h4 className="font-bold text-sm text-foreground">
                                                {platform.title_ar}
                                            </h4>
                                        </div>

                                        <p
                                            dir="ltr"
                                            className="font-mono text-[11px] text-muted-foreground text-end truncate"
                                        >
                                            {platform.package_name}
                                        </p>

                                        <p className="text-xs text-muted-foreground leading-relaxed">
                                            {platform.description_ar}
                                        </p>
                                    </div>

                                    <a
                                        href={platform.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center justify-between gap-2 w-full rounded-lg border border-border bg-muted/30 hover:bg-muted/60 hover:border-primary/40 px-3 py-2 text-xs font-medium text-foreground transition-colors"
                                    >
                                        <span className="truncate">{platform.cta_label_ar}</span>
                                        <ExternalLink className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                                    </a>
                                </div>
                            );
                        })}
                    </div>
                </CardContent>

                <div className="px-6 py-4 bg-muted/30 border-t border-border/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                            <span>الفريق التطوعي القائم على مشروع معيار</span>
                        </h4>
                        <a
                            href={meayar.volunteers_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline underline-offset-4"
                        >
                            <span>صفحة المتطوعين على meayar.sy</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                    </div>

                    <ul className="flex flex-wrap gap-2">
                        {meayar.volunteers.map((person) => (
                            <li key={person.id}>
                                <a
                                    href={person.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs text-start transition-colors hover:border-primary/40 ${
                                        person.is_founder
                                            ? 'border-primary/35 bg-primary/5 text-foreground'
                                            : 'border-border bg-card text-foreground'
                                    }`}
                                >
                                    <span className="font-semibold">{person.name_ar}</span>
                                    <span className="text-muted-foreground">({person.role_ar})</span>
                                </a>
                            </li>
                        ))}
                    </ul>

                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {meayar.credit_note_ar}
                    </p>
                </div>
            </Card>
        </section>
    );
}
