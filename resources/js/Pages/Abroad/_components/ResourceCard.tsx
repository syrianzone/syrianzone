import { Link } from '@inertiajs/react';
import { BookOpen, ExternalLink, Info, PencilLine, ShieldCheck } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { abroadKind, abroadLanguageLabel, abroadTopicLabel, abroadVerifiedViaLabel } from '@/Domain/abroad/vocabulary';
import { socialPlatformLabel, socialVisual } from '@/Domain/syofficial/social';
import { trackEvent } from '@/Lib/analyticsConsent';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';
import type { AbroadResource } from '../_lib/types';

function hostOf(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return url;
    }
}

/**
 * One resource: who runs it, what it is, its languages and topics, and when
 * its page was last checked. The card never states a rule, fee or deadline;
 * the link takes the reader to the page that does.
 *
 * Markup follows the card pattern of Modern Web Guidance: an `<article>` with
 * a header (badges and the heading), the content, and a footer holding the
 * independent actions as native links.
 */
export function ResourceCard({
    resource,
    headingLevel = 'h3',
    onSuggestEdit,
}: {
    resource: AbroadResource;
    /** One level below the section the card sits in. */
    headingLevel?: 'h3' | 'h4';
    onSuggestEdit?: (resource: AbroadResource) => void;
}) {
    const Heading = headingLevel;
    const kind = abroadKind(resource.kind);
    const isMission = resource.kind === 'mission';
    const host = hostOf(resource.url);
    const sourceHost = hostOf(resource.source_url);
    const verified = formatGregorianSyrianShort(resource.verified_at);
    const hasArabic = resource.languages.includes('ar');
    const headingId = `abroad-${resource.slug}`;
    const track = (target: 'site' | 'channel' | 'guide' | 'source', platform?: string) =>
        trackEvent('abroad_resource_click', {
            resource: resource.slug,
            country: resource.country ?? 'global',
            kind: resource.kind,
            target,
            ...(platform ? { platform } : {}),
        });

    return (
        <article
            className="flex h-full flex-col gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4"
            aria-labelledby={headingId}
        >
            <header className="grid gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    {kind && <Badge variant="node">{kind.badgeAr}</Badge>}
                    {hasArabic && <Badge variant="saffron">بالعربية</Badge>}
                </div>
                <Heading id={headingId} className="text-base font-bold leading-snug text-foreground">
                    {resource.name_ar}
                </Heading>
                {resource.name_original && (
                    <p
                        dir="ltr"
                        lang={resource.name_original_lang ?? undefined}
                        translate="no"
                        className="text-end text-xs text-muted-foreground"
                    >
                        {resource.name_original}
                    </p>
                )}
            </header>

            <div className="grid gap-3">
                <p className="text-sm leading-relaxed text-muted-foreground">{resource.description_ar}</p>

                {resource.sensitive && (
                    <p className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs leading-relaxed text-foreground">
                        <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span>
                            التقدّم لبرامج العودة قرار يمسّ الإقامة أو الحماية في بعض البلدان. اقرأ الشروط في الصفحة
                            الرسمية قبل التقديم.
                        </span>
                    </p>
                )}

                <dl className="grid gap-1 text-xs text-muted-foreground">
                    {resource.publisher && (
                        <div className="flex flex-wrap gap-x-1.5">
                            <dt>الجهة:</dt>
                            <dd className="text-foreground">{resource.publisher}</dd>
                        </div>
                    )}
                    <div className="flex flex-wrap gap-x-1.5">
                        <dt>اللغات:</dt>
                        <dd className="text-foreground">{resource.languages.map(abroadLanguageLabel).join('، ')}</dd>
                    </div>
                    <div className="flex flex-wrap gap-x-1.5">
                        <dt>المواضيع:</dt>
                        <dd className="text-foreground">{resource.topics.map(abroadTopicLabel).join('، ')}</dd>
                    </div>
                </dl>
            </div>

            <footer className="mt-auto grid gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant={isMission ? 'outline' : 'default'} className="h-9">
                        <a href={resource.url} target="_blank" rel="noopener noreferrer" onClick={() => track('site')}>
                            <ExternalLink className="size-4" aria-hidden="true" />
                            {isMission ? (
                                <span>
                                    عرض العنوان والهاتف
                                    <span className="sr-only"> لـ{resource.name_ar} في موقع وزارة الخارجية</span>
                                </span>
                            ) : (
                                <span>
                                    زيارة الموقع
                                    <span className="sr-only">: {resource.name_ar}</span>
                                </span>
                            )}
                            <span dir="ltr" translate="no" className="text-xs opacity-75">
                                {host}
                            </span>
                            <span className="sr-only">(يُفتح في نافذة جديدة)</span>
                        </a>
                    </Button>
                    {resource.internal_path && (
                        <Button asChild size="sm" variant="outline" className="h-9">
                            <Link href={resource.internal_path} onClick={() => track('guide')}>
                                <BookOpen className="size-4" aria-hidden="true" />
                                <span>
                                    قراءة دليل التطبيق
                                    <span className="sr-only"> في المساحة السورية</span>
                                </span>
                            </Link>
                        </Button>
                    )}
                    {onSuggestEdit && (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="ms-auto h-9 px-2.5 text-muted-foreground hover:text-foreground"
                            onClick={() => onSuggestEdit(resource)}
                            aria-label={`اقتراح تعديل — ${resource.name_ar}`}
                            title="اقتراح تعديل"
                        >
                            <PencilLine className="size-4" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">اقتراح تعديل</span>
                        </Button>
                    )}
                </div>

                {resource.channels.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5" aria-label={`الحسابات الرسمية: ${resource.name_ar}`}>
                        {resource.channels.map((channel) => {
                            const { Icon, iconClass, hoverClass } = socialVisual(channel.platform);
                            const label = socialPlatformLabel(channel.platform, 'ar');
                            return (
                                <li key={channel.url}>
                                    <a
                                        href={channel.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() => track('channel', channel.platform)}
                                        aria-label={`${label}: ${resource.name_ar} (يُفتح في نافذة جديدة)`}
                                        className={cn(
                                            'flex size-9 items-center justify-center rounded-md border border-border transition-colors',
                                            hoverClass,
                                        )}
                                    >
                                        <Icon className={cn('size-4', iconClass)} aria-hidden="true" />
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                )}

                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
                    <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                        آخر تحقق: <time dateTime={resource.verified_at}>{verified}</time> (
                        {abroadVerifiedViaLabel(resource.verified_via)})
                    </span>
                    {resource.source_url !== resource.url && (
                        <span>
                            · المصدر:{' '}
                            <a
                                href={resource.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => track('source')}
                                dir="ltr"
                                translate="no"
                                className="underline underline-offset-2 hover:text-foreground"
                            >
                                {sourceHost}
                            </a>
                        </span>
                    )}
                </p>
            </footer>
        </article>
    );
}
