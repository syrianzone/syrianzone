import { useEffect, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowLeft, ArrowUpLeft, CalendarDays, Check, ChevronLeft, Edit, Gamepad2,
    Globe, History, Landmark, Map, UsersRound, type LucideIcon,
} from 'lucide-react';
import { Node } from '@/Components/brand/Node';
import { Button } from '@/Components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/Components/ui/dialog';
import { trackEvent } from '@/Lib/analyticsConsent';
import type { GroupedSiteLinks, SiteLink } from '@/Lib/siteLinks';
import { linkKey, shortcutsFor, SHORTCUT_LIMIT, type DirectoryPrefs } from '../_lib/directory';

const icons: Record<string, LucideIcon> = {
    daily: CalendarDays, maps: Map, state: Landmark, interactive: Gamepad2,
    community: UsersRound, external: Globe,
};

function ServiceIcon({ link }: { link: SiteLink }) {
    const Icon = link.icon ?? Globe;
    const style = 'size-9 shrink-0 object-contain text-sz-orbit motion-safe:transition-transform group-hover/service:-translate-y-0.5';
    if (!link.image || (link.icon && link.image.includes('/assets/icons/modules/'))) {
        return <Icon className={style} aria-hidden="true" />;
    }
    return (
        <>
            <img src={link.image} alt="" width={36} height={36} loading="lazy"
                className={link.imageDark ? style + ' dark:hidden' : style} />
            {link.imageDark && <img src={link.imageDark} alt="" width={36} height={36} loading="lazy"
                className={style + ' hidden dark:block'} />}
        </>
    );
}

function Service({ link, recent, compact, captions }: {
    link: SiteLink; recent: boolean; compact?: boolean; captions: boolean;
}) {
    const className = 'group/service relative flex h-full min-h-11 items-center gap-2 rounded-xl py-3 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring ' +
        (compact ? 'flex-col justify-start px-1 text-center' : 'px-2 sm:gap-3');
    const body = (
        <>
            <ServiceIcon link={link} />
            {recent && <span title="آخر صفحة زرتها" className="absolute top-1 end-1 rounded-full border bg-background p-1 text-primary">
                <History className="size-3" aria-hidden="true" /><span className="sr-only">آخر صفحة زرتها</span>
            </span>}
            <span className="min-w-0">
                <span className="text-sm font-semibold group-hover/service:text-primary">
                    {link.text}
                    {link.external && <ArrowUpLeft className="ms-1 inline size-3" aria-hidden="true" />}
                </span>
                {!compact && captions && link.subtitle &&
                    <span className="mt-0.5 block text-[13px] text-muted-foreground">{link.subtitle}</span>}
            </span>
        </>
    );
    const onClick = () => trackEvent('nav_select', {
        module: link.id || link.href.replace(/^\/+/, '').split(/[?#]/)[0] || 'home',
        surface: 'home_grid',
        is_external: Boolean(link.external),
    });
    return link.external ? (
        <a href={link.href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={className}>{body}</a>
    ) : (
        <Link href={link.href} prefetch={!link.href.startsWith('/muslim/qibla')} cacheFor="30s"
            onClick={onClick} className={className}>{body}</Link>
    );
}

function EditShortcuts({ links, pins, onSave }: {
    links: SiteLink[]; pins: string[]; onSave: (pins: string[]) => void;
}) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<string[]>([]);
    return (
        <Dialog open={open} onOpenChange={next => { if (next) setDraft(pins); setOpen(next); }}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="sm"><Edit aria-hidden="true" />تعديل</Button>
            </DialogTrigger>
            <DialogContent dir="rtl" className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>تعديل الاختصارات</DialogTitle>
                    <DialogDescription>اختر حتى {SHORTCUT_LIMIT} أدوات بترتيب ظهورها على هذا الجهاز.</DialogDescription>
                </DialogHeader>
                <div className="grid max-h-[50dvh] gap-1 overflow-y-auto overscroll-contain p-1 sm:grid-cols-2">
                    {links.map(link => {
                        const id = linkKey(link);
                        const selected = draft.includes(id);
                        return (
                            <button key={id} type="button" aria-pressed={selected}
                                disabled={!selected && draft.length >= SHORTCUT_LIMIT}
                                onClick={() => setDraft(selected ? draft.filter(key => key !== id) : [...draft, id])}
                                className="flex min-h-12 items-center gap-2 rounded-lg p-2 text-start text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed aria-pressed:bg-accent">
                                <ServiceIcon link={link} />{link.text}
                                <span className="ms-auto flex size-5 shrink-0 items-center justify-center rounded border border-muted-foreground">
                                    {selected && <Check aria-hidden="true" className="size-4" />}
                                </span>
                            </button>
                        );
                    })}
                </div>
                <div className="flex items-center justify-between">
                    <span role="status" className="text-sm tabular-nums">{draft.length} من {SHORTCUT_LIMIT}</span>
                    <Button onClick={() => { onSave(draft); setOpen(false); }}>حفظ</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

interface DirectoryProps {
    groups: GroupedSiteLinks[];
    prefs: DirectoryPrefs;
    onSave: (pins: string[]) => void;
    lastPage: string | null;
}

export default function HomeDirectory({ groups, prefs, onSave, lastPage }: DirectoryProps) {
    const links = groups.flatMap(group => group.links);
    const shortcuts = shortcutsFor(links, prefs.pins);
    const directory = useRef<HTMLDivElement>(null);
    const [expanded, setExpanded] = useState(false);

    // Keep existing #home-group-* bookmarks usable. Native details keeps all
    // destinations in the server HTML and works even before hydration.
    useEffect(() => {
        function reveal() {
            const id = window.location.hash.slice(1);
            const target = document.getElementById(id);
            if (target instanceof HTMLDetailsElement && directory.current?.contains(target)) {
                target.open = true;
                target.scrollIntoView({ block: 'start' });
            }
        }
        reveal();
        window.addEventListener('hashchange', reveal);
        return () => window.removeEventListener('hashchange', reveal);
    }, []);

    const heading = 'flex items-center gap-2 font-display text-[1.4rem] font-bold';
    return (
        <>
            {prefs.shortcuts && links.length > 0 && (
                <section aria-labelledby="home-shortcuts" className="mb-5">
                    <div className="mb-2 flex items-center gap-3">
                        <h2 id="home-shortcuts" className={heading}><Node />اختصاراتي</h2>
                        <div className="flex-1 border-t" />
                        <EditShortcuts links={links} pins={shortcuts.map(linkKey)} onSave={onSave} />
                    </div>
                    {shortcuts.length > 0 ? (
                        <ul className="grid grid-cols-3 gap-1 sm:grid-cols-6 sm:gap-2">
                            {shortcuts.map(link => <li key={linkKey(link)}>
                                <Service link={link} compact captions={false} recent={lastPage === link.href} />
                            </li>)}
                        </ul>
                    ) : <p className="text-sm text-muted-foreground">اختر اختصاراتك من زر التعديل.</p>}
                </section>
            )}
            <section aria-labelledby="home-browse">
                <div className="mb-2 flex items-center gap-3">
                    <h2 id="home-browse" className={heading}><Node />تصفّح الأقسام</h2>
                    <div className="flex-1 border-t" />
                    <Button variant="ghost" size="sm" onClick={() => {
                        directory.current?.querySelectorAll('details').forEach(item => { item.open = !expanded; });
                    }}>
                        {expanded ? 'طيّ الكل' : 'عرض الكل'}<ArrowLeft aria-hidden="true" />
                    </Button>
                </div>
                <div ref={directory} className="grid grid-cols-1 items-start gap-x-10 gap-y-1 md:grid-cols-2">
                    {groups.map(group => {
                        const Icon = icons[group.id] ?? Globe;
                        return (
                            <details key={group.id} id={`home-group-${group.id}`}
                                className="group min-w-0 scroll-mt-20 open:col-span-full open:mb-3"
                                onToggle={() => setExpanded(!directory.current?.querySelector('details:not([open])'))}>
                                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl px-2 py-3 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring sm:min-h-20 [&::-webkit-details-marker]:hidden">
                                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-sz-orbit">
                                        <Icon className="size-6" strokeWidth={1.6} aria-hidden="true" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="font-display text-xl font-bold">{group.title}</span>
                                        {prefs.captions && <span className="block truncate text-[13px] text-muted-foreground group-open:hidden">
                                            {group.links.slice(0, 3).map(link => link.text).join('، ')}
                                        </span>}
                                    </span>
                                    <span className="text-sm tabular-nums text-muted-foreground">{group.links.length}</span>
                                    <ChevronLeft className="size-4 group-open:-rotate-90" aria-hidden="true" />
                                </summary>
                                <ul className="grid grid-cols-1 gap-x-5 gap-y-1 sm:grid-cols-2">
                                    {group.links.map(link => <li key={linkKey(link)}>
                                        <Service link={link} captions={prefs.captions} recent={lastPage === link.href} />
                                    </li>)}
                                </ul>
                            </details>
                        );
                    })}
                </div>
            </section>
        </>
    );
}
