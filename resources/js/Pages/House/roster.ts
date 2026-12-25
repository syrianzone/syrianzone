import type { DirectoryFacet } from '@/Components/directory/useDirectory';
import { getGovernorateNameAr, governorateByAnyName } from '@/Domain/geography/governorates';
import { AGE_LABEL, COLOR_DIMS, DIM_LABEL, groupLabel, groupOf, type Dim } from './dimensions';
import { MEMBERS_2026, type Member2026 } from './members2026';

/** `portrait_url` is a square cut-out with the head in the middle; without one a figure stands in. */
export type HouseMember = Member2026 & { portrait_url?: string | null; governorate_id?: string | null };

export const STATUS_LABEL: Record<string, string> = { active: 'نشط', resigned: 'مستقيل', dead: 'متوفى', inactive: 'غير نشط' };

export const isSitting = (m: Member2026): boolean => (m.status || 'active') === 'active';

/** How a sitting member came to the seat, or why a former one left it. */
export const standing = (m: Member2026): string => (isSitting(m) ? m.selection_method : STATUS_LABEL[m.status] ?? m.status);

/**
 * The table's rows, or the bundled snapshot when the read failed, with the
 * snapshot's social links where a row has none. The source writes «ادلب» and
 * «إدلب», «حماه» and «حماة»; the page uses one spelling. The admin's choice of
 * governorate (its id) counts before the source's text, as on the member's page.
 * The council's officers come first.
 */
export function buildRoster(rows: readonly HouseMember[] | undefined): HouseMember[] {
    const snapshot = new Map(MEMBERS_2026.map((m) => [m.name_ar.trim(), m]));
    const roster: readonly HouseMember[] = rows?.length ? rows : MEMBERS_2026;
    return byRank(roster
        .map((m) => {
            const known = m.facebook_url || m.twitter_url ? undefined : snapshot.get((m.name_ar || '').trim());
            return {
                ...m,
                facebook_url: m.facebook_url ?? known?.facebook_url,
                twitter_url: m.twitter_url ?? known?.twitter_url,
                governorate_ar: governorateByAnyName(m.governorate_id ?? '')?.nameAr ?? getGovernorateNameAr(m.governorate_ar),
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
    selection: ['الاختيار', 'التعيين'],
    age: ['العمر'],
    social: ['الحسابات'],
};

/** The search knows the governorates and everything a seat's colour can say. */
export function memberFacets(members: readonly HouseMember[]): DirectoryFacet<HouseMember>[] {
    return (['governorate', ...COLOR_DIMS] as const).map((dim) => {
        const present = new Set(members.map((m) => groupOf(m, dim)));
        const keys = dim === 'age' ? Object.keys(AGE_LABEL).filter((key) => present.has(key)) : [...present].sort();
        return {
            key: dim,
            label: DIM_LABEL[dim],
            aliases: ALIASES[dim],
            options: keys.map((key) => ({ value: key, label: groupLabel(dim, key) })),
            valueOf: (m) => groupOf(m, dim),
        };
    });
}
