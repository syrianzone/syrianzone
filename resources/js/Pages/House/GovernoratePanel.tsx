import type { ReactNode, Ref } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, Share2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { memberCount } from './data';
import { groupOf } from './dimensions';
import { memberKey, standing, type HouseMember } from './roster';
import { Seat, SeatSwatch } from './Seat';
import { HALF_WIDTH, RADIUS } from './tiles';

/** The seat's hexagon and the head above it. */
const CARD_BOX = `${-HALF_WIDTH - 1.2} ${-RADIUS * 1.24} ${2 * HALF_WIDTH + 2.4} ${RADIUS * 2.31}`;

interface Props {
    name: string;
    /** Sitting members only, in the order of their tiles. */
    members: readonly HouseMember[];
    former: readonly HouseMember[];
    /** The member whose tile was pressed. */
    picked: string | null;
    headingRef: Ref<HTMLHeadingElement>;
    onBack: () => void;
    onShare: () => void;
    /** The country, small, with this governorate lit. */
    children: ReactNode;
}

/** One governorate's members, close enough to see who they are: the elected and the appointed under their own headings. */
export function GovernoratePanel({ name, members, former, picked, headingRef, onBack, onShare, children }: Props) {
    const groups = [...new Set(members.map((member) => groupOf(member, 'selection')))]
        .map((method) => ({ method, list: members.filter((member) => groupOf(member, 'selection') === method) }))
        .sort((a, b) => b.list.length - a.list.length);

    return (
        <div className="relative lg:grid lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <div className="max-lg:contents lg:px-8 lg:pb-8 lg:pt-9">
                <div className="max-lg:contents lg:sticky lg:top-[calc(var(--sz-navbar-h)+2rem)]">
                    {/* On a phone the way back stays in reach along the whole list. */}
                    <div className="flex items-center gap-2 max-lg:sticky max-lg:top-[var(--sz-navbar-h)] max-lg:z-10 max-lg:bg-linear-to-b max-lg:from-background max-lg:from-65% max-lg:to-transparent max-lg:px-4 max-lg:pb-5 max-lg:pt-3">
                        <Button type="button" variant="outline" onClick={onBack} className="h-11 bg-card px-4 font-bold lg:bg-transparent">
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            كل سوريا
                        </Button>
                        <Button type="button" variant="outline" size="icon" onClick={onShare} aria-label={`مشاركة أعضاء ${name}`} className="h-11 w-11 bg-card lg:bg-transparent">
                            <Share2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <h2 ref={headingRef} tabIndex={-1} className="px-4 font-display text-[2.6rem] font-extrabold leading-tight focus:outline-none sm:text-5xl lg:mt-5 lg:px-0 lg:text-6xl">{name}</h2>
                    <p className="mt-1 px-4 text-lg text-muted-foreground lg:px-0">{memberCount(members.length)}</p>
                    <div aria-hidden="true" className="absolute end-4 top-[4.5rem] w-24 min-[350px]:w-28 sm:w-36 lg:static lg:mt-8 lg:w-56">{children}</div>
                </div>
            </div>

            <div className="px-4 pb-8 pt-8 lg:pb-10 lg:ps-2 lg:pe-8 lg:pt-9">
                {groups.map(({ method, list }) => (
                    <section key={method} aria-label={method} className="mb-8 last:mb-0">
                        <h3 className="flex items-center gap-2.5 font-display text-2xl font-extrabold">
                            <SeatSwatch group={method} />
                            {method}
                            <span className="font-sans text-base font-normal tabular-nums text-muted-foreground">{list.length}</span>
                        </h3>
                        <ul className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 sm:grid-cols-[repeat(auto-fill,minmax(8rem,1fr))]">
                            {list.map((member) => <MemberCard key={memberKey(member)} member={member} picked={picked === memberKey(member)} />)}
                        </ul>
                    </section>
                ))}
                {former.length > 0 && (
                    <section aria-label="أعضاء سابقون" className="mt-8 border-t border-border pt-5">
                        <h3 className="text-base font-bold">أعضاء سابقون</h3>
                        <ul className="mt-1 text-sm">
                            {former.map((member) => (
                                <li key={memberKey(member)} className="flex flex-wrap items-center gap-x-2">
                                    <MemberLink member={member} className="inline-flex min-h-9 items-center underline-offset-4 hover:underline" />
                                    <span className="text-muted-foreground">{standing(member)}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </div>
    );
}

function MemberCard({ member, picked }: { member: HouseMember; picked: boolean }) {
    const line = member.management_position || (member.district === member.governorate_ar ? '' : member.district);
    return (
        <li className={cn('group relative rounded-xl pb-2 pt-1 text-center transition-colors hover:bg-foreground/5', picked && 'bg-foreground/10')}>
            <svg viewBox={CARD_BOX} aria-hidden="true" className="mx-auto block w-20 overflow-visible transition-transform group-hover:-translate-y-1 motion-reduce:transform-none sm:w-24">
                <Seat member={member} group={groupOf(member, 'selection')} shape="card" />
            </svg>
            <div className="sz-seat-text mt-2 px-1">
                <MemberLink member={member} className="block text-[13px] font-bold leading-snug after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring sm:text-sm" />
                {line && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{line}</span>}
            </div>
        </li>
    );
}

/** A member without a number has no page of their own. */
export function MemberLink({ member, className }: { member: HouseMember; className?: string }) {
    if (!member.member_number) return <span className={className}>{member.name_ar}</span>;
    return (
        <Link href={`/house/members/${member.member_number}`} className={cn('focus-visible:outline-none', className)}>{member.name_ar}</Link>
    );
}
