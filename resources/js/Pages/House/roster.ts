import type { DirectoryFacet } from '@/Components/directory/useDirectory';
import { getGovernorateNameAr, governorateByAnyName } from '@/Domain/geography/governorates';
import { AGE_LABEL, DIMENSIONS, groupLabel, groupOf, type Dim } from './dimensions';
import { MEMBERS_2026, type Member2026 } from './members2026';

/** `portrait_url` is empty until a photo we are allowed to use is on record; the initials stand in. */
export type HouseMember = Member2026 & { portrait_url?: string | null };

/**
 * The table's rows, or the bundled snapshot when the read failed, with the
 * snapshot's social links where a row has none. The source writes «ادلب» and
 * «إدلب», «حماه» and «حماة»; the page uses one spelling. The council's officers
 * come first.
 */
export function buildRoster(rows: readonly HouseMember[] | undefined): HouseMember[] {
    const snapshot = new Map(MEMBERS_2026.map((m) => [m.name_ar.trim(), m]));
    const roster = rows?.length ? rows : MEMBERS_2026;
    return byRank(roster
        .map((m) => {
            const known = m.facebook_url || m.twitter_url ? undefined : snapshot.get((m.name_ar || '').trim());
            return {
                ...m,
                facebook_url: m.facebook_url ?? known?.facebook_url,
                twitter_url: m.twitter_url ?? known?.twitter_url,
                governorate_ar: getGovernorateNameAr(m.governorate_ar),
                district: getGovernorateNameAr(m.district),
            };
        }));
}

const OFFICERS = ['رئيس المجلس', 'نائب أول لرئيس المجلس', 'نائب ثان لرئيس المجلس', 'أمين سر المجلس'];

function officerRank(m: Member2026): number {
    if (!m.management_position) return OFFICERS.length + 1;
    const rank = OFFICERS.indexOf(m.management_position);
    return rank === -1 ? OFFICERS.length : rank;
}

/** The speaker, the deputies and the secretary sit on the rostrum, in this order. */
export const isOfficer = (m: Member2026): boolean => officerRank(m) < OFFICERS.length;
export const byRank = (members: readonly HouseMember[]): HouseMember[] => [...members].sort((a, b) => officerRank(a) - officerRank(b));

export const memberKey = (m: Member2026): string => m.member_number || m.name_ar;

export const governorateIdOf = (name: string | null | undefined): string | null =>
    (name && governorateByAnyName(name)?.id) || null;

/** «حلب، منبج»; a district that carries its governorate's name is not repeated. */
export function placeOf(m: Member2026): string {
    return [m.governorate_ar, m.district === m.governorate_ar ? '' : m.district].filter(Boolean).join('، ');
}

const ALIASES: Partial<Record<Dim, string[]>> = {
    governorate: ['محافظة'],
    selection: ['التعيين'],
    age: ['العمر'],
    social: ['الحسابات'],
};

/** One search facet per dimension: the map's colours, the legend and the search share the same five. */
export function memberFacets(members: readonly HouseMember[]): DirectoryFacet<HouseMember>[] {
    return DIMENSIONS.map(({ dim, label }) => {
        const present = new Set(members.map((m) => groupOf(m, dim)));
        const keys = dim === 'age' ? Object.keys(AGE_LABEL).filter((key) => present.has(key)) : [...present].sort();
        return {
            key: dim,
            label,
            aliases: ALIASES[dim],
            options: keys.map((key) => ({ value: key, label: groupLabel(dim, key) })),
            valueOf: (m) => groupOf(m, dim),
        };
    });
}
