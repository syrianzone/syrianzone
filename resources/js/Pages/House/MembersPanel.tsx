import { useEffect, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { Facebook, Twitter } from '@/Components/ui/icons';
import { cn } from '@/Lib/utils';
import { groupOf, OTHER_COLOR, type Dim, type SeatGroup } from './dimensions';
import { MemberFace } from './MemberFace';
import { memberKey, placeOf, type HouseMember } from './roster';

/** A phone shows this many names before it asks; every name stays in the page for search engines. */
const PHONE_ROWS = 8;

interface Props {
    members: readonly HouseMember[];
    groups: readonly SeatGroup[];
    dim: Dim;
    active: HouseMember | null;
    /** The member pressed on the stage: the list scrolls to them. */
    selected: HouseMember | null;
    onHover: (member: HouseMember | null) => void;
    /** Changes with the filters, so a new result starts from its top. */
    resetKey: string;
}

/** The names beside the map: a panel that scrolls by itself on a wide screen, a short list on a phone. */
export function MembersPanel({ members, groups, dim, active, selected, onHover, resetKey }: Props) {
    const [openFor, setOpenFor] = useState<string | null>(null);
    const all = openFor === resetKey;
    const panel = useRef<HTMLDivElement>(null);

    useEffect(() => { panel.current?.scrollTo({ top: 0 }); }, [resetKey]);
    useEffect(() => {
        if (!selected || !panel.current) return;
        const row = panel.current.querySelector<HTMLElement>(`[data-member="${CSS.escape(memberKey(selected))}"]`);
        // Only the panel moves, never the page under the reader.
        if (row) panel.current.scrollTo({ top: row.offsetTop - 72, behavior: 'smooth' });
    }, [selected]);

    if (members.length === 0) {
        return <p className="px-4 py-10 text-center text-sm text-muted-foreground">لا توجد نتائج</p>;
    }

    return (
        <div
            ref={panel}
            role="region"
            aria-label="أسماء الأعضاء"
            tabIndex={0}
            className="relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:absolute lg:inset-0 lg:overflow-y-auto lg:overscroll-contain"
        >
            <ul className="divide-y divide-border">
                {members.map((member, index) => (
                    <MemberRow
                        key={memberKey(member)}
                        member={member}
                        color={groups.find(({ key }) => key === groupOf(member, dim))?.color ?? OTHER_COLOR}
                        active={active !== null && memberKey(active) === memberKey(member)}
                        onHover={onHover}
                        className={!all && index >= PHONE_ROWS ? 'max-lg:hidden' : undefined}
                    />
                ))}
            </ul>
            {!all && members.length > PHONE_ROWS && (
                <div className="border-t border-border p-3 lg:hidden">
                    <Button type="button" variant="outline" className="w-full" onClick={() => setOpenFor(resetKey)}>
                        عرض الكل ({members.length})
                    </Button>
                </div>
            )}
        </div>
    );
}

interface RowProps {
    member: HouseMember;
    color: string;
    active: boolean;
    onHover: (member: HouseMember | null) => void;
    className?: string;
}

function MemberRow({ member, color, active, onHover, className }: RowProps) {
    const accounts = [
        { href: member.facebook_url?.trim(), Icon: Facebook, label: `صفحة فيسبوك للعضو ${member.name_ar}` },
        { href: member.twitter_url?.trim(), Icon: Twitter, label: `حساب إكس (تويتر) للعضو ${member.name_ar}` },
    ].filter(({ href }) => href);
    return (
        <li
            data-member={memberKey(member)}
            onPointerEnter={(event) => { if (event.pointerType === 'mouse') onHover(member); }}
            onPointerLeave={() => onHover(null)}
            className={cn('relative flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-within:bg-muted/60', active && 'bg-muted', className)}
        >
            <MemberFace member={member} color={color} size={40} />
            <div className="min-w-0 flex-1">
                {member.member_number ? (
                    <Link
                        href={`/house/members/${member.member_number}`}
                        className="block text-sm font-bold leading-snug text-foreground after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                    >
                        {member.name_ar}
                    </Link>
                ) : <span className="block text-sm font-bold leading-snug text-foreground">{member.name_ar}</span>}
                {member.management_position && <p className="text-xs font-semibold leading-relaxed text-foreground">{member.management_position}</p>}
                <p className="text-xs leading-relaxed text-muted-foreground">{[placeOf(member), member.selection_method].filter(Boolean).join(' · ')}</p>
            </div>
            {accounts.map(({ href, Icon, label }) => (
                <a
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="relative z-10 -me-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
            ))}
        </li>
    );
}
