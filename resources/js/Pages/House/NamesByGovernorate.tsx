import { useMemo } from 'react';
import { Link } from '@inertiajs/react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { governorateByAnyName } from '@/Domain/geography/governorates';
import { memberCount } from './data';
import { isSitting, memberKey, standing, type HouseMember } from './roster';

interface GovernorateNames {
    name: string;
    order: number;
    members: HouseMember[];
}

function groupByGovernorate(members: readonly HouseMember[]): GovernorateNames[] {
    return [...new Set(members.map((member) => member.governorate_ar))]
        .map((name) => ({
            name: name || 'غير محدد',
            order: governorateByAnyName(name)?.sortOrder ?? 999,
            members: members
                .filter((member) => member.governorate_ar === name)
                .sort((a, b) => Number(isSitting(b)) - Number(isSitting(a)) || a.name_ar.localeCompare(b.name_ar, 'ar')),
        }))
        .sort((a, b) => a.order - b.order);
}

/** Every name as plain text, folded: for a reader who wants the whole list, a printer and a search engine. Former members come last. */
export function NamesByGovernorate({ members }: { members: readonly HouseMember[] }) {
    const groups = useMemo(() => groupByGovernorate(members), [members]);
    return (
        <Accordion type="single">
            <AccordionItem value="names">
                <AccordionTrigger>
                    <h2 id="house-by-governorate" className="min-w-0 flex-1 text-base font-bold">أسماء أعضاء مجلس الشعب السوري حسب المحافظة</h2>
                </AccordionTrigger>
                <AccordionContent>
                    <div className="gap-8 sm:columns-2 lg:columns-3">
                        {groups.map((group) => (
                            <section key={group.name} className="mb-6">
                                <h3 className="flex items-baseline justify-between gap-2 border-b border-border pb-1.5 text-sm font-bold">
                                    {group.name}
                                    <span className="text-xs font-normal tabular-nums text-muted-foreground">{memberCount(group.members.filter(isSitting).length)}</span>
                                </h3>
                                <ul className="pt-1.5 text-sm">
                                    {group.members.map((member) => (
                                        <li key={memberKey(member)} className="flex items-baseline justify-between gap-3">
                                            {member.member_number ? (
                                                <Link href={`/house/members/${member.member_number}`} prefetch className="inline-block py-1 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                                    {member.name_ar}
                                                </Link>
                                            ) : <span className="inline-block py-1">{member.name_ar}</span>}
                                            <span className="text-end text-xs text-muted-foreground">{[member.management_position, standing(member)].filter(Boolean).join(' · ')}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                </AccordionContent>
            </AccordionItem>
        </Accordion>
    );
}
