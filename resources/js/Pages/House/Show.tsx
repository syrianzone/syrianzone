import { Link } from '@inertiajs/react';
import { ArrowRight, ExternalLink, FileText, MapPin } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Card, CardContent } from '@/Components/ui/card';
import { Facebook, Twitter } from '@/Components/ui/icons';
import { getGovernorateNameAr } from '@/Domain/geography/governorates';
import { OMran_SOURCE_URL, type Member2026 } from './members2026';
import { usePortraitSizes } from './portraits';
import { MemberFace, SeatShapes } from './Seat';

interface HouseMemberRecord extends Member2026 {
    governorate_display_ar?: string;
    governorate_id?: string | null;
    official_slug?: string | null;
}

interface SameGovernoratePeer {
    member_number: string;
    name_ar: string;
    district: string;
    management_position: string;
    selection_method: string;
}

interface HouseShowProps {
    member: HouseMemberRecord;
    sameGovernorateMembers?: SameGovernoratePeer[];
    sourceUrl?: string;
}

const STATUS_LABEL: Record<string, string> = {
    active: 'نشط',
    resigned: 'مستقيل',
    dead: 'متوفى',
    inactive: 'غير نشط',
};

function safeExternalUrl(raw?: string | null): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export default function HouseMemberShow({
    member,
    sameGovernorateMembers = [],
    sourceUrl = OMran_SOURCE_URL,
}: HouseShowProps) {
    const portrait = usePortraitSizes(false).card;
    const govName = member.governorate_display_ar || member.governorate_ar;
    // A district can carry a governorate's name, and then takes the same spelling.
    const district = getGovernorateNameAr(member.district);
    const isFemale = member.gender === 'F';
    // Someone who left the Assembly is not called its member.
    const roleLabel = member.status === 'active'
        ? (isFemale ? 'عضوة مجلس الشعب السوري' : 'عضو مجلس الشعب السوري')
        : (isFemale ? 'عضوة سابقة في مجلس الشعب السوري' : 'عضو سابق في مجلس الشعب السوري');
    const genderLabel = isFemale ? 'أنثى' : member.gender === 'M' ? 'ذكر' : '';
    const statusLabel = STATUS_LABEL[member.status] ?? member.status;

    const facebookUrl = safeExternalUrl(member.facebook_url);
    const twitterUrl = safeExternalUrl(member.twitter_url);
    const governorateHref = member.governorate_id ? `/governorates/${member.governorate_id}` : null;
    const officialHref = member.official_slug ? `/govtcvs/${member.official_slug}` : null;

    const facts: Array<{ label: string; value: string; href?: string | null }> = [
        { label: 'المحافظة', value: govName, href: governorateHref },
        district ? { label: 'المنطقة / الدائرة', value: district } : null,
        member.town ? { label: 'البلدة / القرية', value: member.town } : null,
        member.selection_method ? { label: 'طريقة الاختيار', value: member.selection_method } : null,
        member.category ? { label: 'الفئة', value: member.category } : null,
        member.management_position ? { label: 'المنصب الإداري', value: member.management_position } : null,
        { label: 'رقم العضوية', value: member.member_number },
        statusLabel ? { label: 'الحالة', value: statusLabel } : null,
        genderLabel ? { label: 'الجنس', value: genderLabel } : null,
        member.birth_year ? { label: 'سنة الميلاد (بحسب المصدر)', value: member.birth_year } : null,
        member.age ? { label: 'العمر عند النشر', value: `${member.age} عاماً` } : null,
    ].filter((item): item is { label: string; value: string; href?: string | null } => item !== null && item.value !== '');

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'أعضاء مجلس الشعب السوري 2026', href: '/house' },
                        { label: member.name_ar },
                    ]}
                    title={member.name_ar}
                    leading={
                        <div className="sz-assembly-stage rounded-2xl bg-background p-2">
                            <SeatShapes />
                            <MemberFace member={member} photo={portrait} className="w-20 sm:w-28" />
                        </div>
                    }
                    meta={
                        <>
                            <Badge variant="secondary">مجلس الشعب السوري 2026</Badge>
                            <Badge variant="outline" className="gap-1">
                                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{govName}</span>
                            </Badge>
                            {member.selection_method && (
                                <Badge variant="outline">{member.selection_method}</Badge>
                            )}
                            {member.management_position && (
                                <Badge variant="node">{member.management_position}</Badge>
                            )}
                        </>
                    }
                    description={
                        <>
                            {roleLabel} عن محافظة{' '}
                            {governorateHref ? (
                                <Link
                                    href={governorateHref}
                                    className="rounded-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {govName}
                                </Link>
                            ) : (
                                govName
                            )}
                            {district && district !== govName ? ` (${district})` : ''}
                        </>
                    }
                    actions={
                        (officialHref || facebookUrl || twitterUrl) ? (
                            <>
                                {officialHref && (
                                    <Link
                                        href={officialHref}
                                        aria-label={`السيرة الذاتية للمسؤول ${member.name_ar}`}
                                        className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary transition hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <FileText className="h-4 w-4" aria-hidden="true" />
                                        <span>السيرة الذاتية للمسؤول</span>
                                    </Link>
                                )}
                                {facebookUrl && (
                                    <a
                                        href={facebookUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:border-primary/40 hover:text-primary"
                                    >
                                        <Facebook className="h-4 w-4" aria-hidden="true" />
                                        <span>فيسبوك</span>
                                        <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                    </a>
                                )}
                                {twitterUrl && (
                                    <a
                                        href={twitterUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:border-primary/40 hover:text-primary"
                                    >
                                        <Twitter className="h-4 w-4" aria-hidden="true" />
                                        <span>إكس (تويتر)</span>
                                        <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                    </a>
                                )}
                            </>
                        ) : undefined
                    }
                    divider
                />

                <PageBody className="space-y-8 pt-6">
                    <Card className="border-border bg-card">
                        <CardContent className="space-y-5 p-6 sm:p-8">
                            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-3">
                                {facts.map((fact) => (
                                    <div key={fact.label} className="border-b border-border/50 pb-3">
                                        <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                                        <dd className="mt-1 text-sm font-semibold text-foreground">
                                            {fact.href ? (
                                                <Link
                                                    href={fact.href}
                                                    className="rounded-xs text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                >
                                                    {fact.value}
                                                </Link>
                                            ) : (
                                                fact.value
                                            )}
                                        </dd>
                                    </div>
                                ))}
                            </dl>

                            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-sm">
                                <p className="text-muted-foreground">
                                    المصدر:{' '}
                                    <a
                                        href={sourceUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-semibold text-primary underline"
                                    >
                                        مركز عمران للدراسات الاستراتيجية — المخطط التفاعلي لمجلس الشعب السوري 2026
                                    </a>
                                </p>
                                <Link
                                    href="/house"
                                    className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                                >
                                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                    <span>العودة إلى قائمة أعضاء مجلس الشعب 2026</span>
                                </Link>
                            </div>
                        </CardContent>
                    </Card>

                    {sameGovernorateMembers.length > 0 && (
                        <section
                            aria-labelledby="same-governorate-heading"
                            className="space-y-4 border-t border-border pt-6"
                        >
                            <SectionHeading id="same-governorate-heading">أعضاء آخرون عن محافظة {govName} ({sameGovernorateMembers.length})</SectionHeading>
                            <ul className="sz-seat-colors grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                {sameGovernorateMembers.map((peer) => (
                                    <li key={peer.member_number}>
                                        <Link
                                            href={`/house/members/${peer.member_number}`}
                                            prefetch
                                            className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 text-sm transition-colors hover:border-primary/40 hover:text-primary"
                                        >
                                            <MemberFace member={peer} photo={portrait && 'small'} className="w-9" />
                                            <span className="me-auto font-medium text-foreground">{peer.name_ar}</span>
                                            {(peer.management_position || peer.district) && (
                                                <span className="shrink-0 text-xs text-muted-foreground">
                                                    {peer.management_position || getGovernorateNameAr(peer.district)}
                                                </span>
                                            )}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </PageBody>
            </div>
        </MainLayout>
    );
}
