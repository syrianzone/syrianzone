import type { SuggestionTargetOption } from '@/Domain/suggestions/types';

export type JusticeSectionKey = 'verdict' | 'detainee' | 'hierarchy' | 'general';

export function isJusticeSectionKey(value: string | null | undefined): value is JusticeSectionKey {
    return (
        value === 'verdict' ||
        value === 'detainee' ||
        value === 'hierarchy' ||
        value === 'general'
    );
}

export const HIERARCHY_ROOT_GROUP_TITLE = 'المخابرات والأمن';

export function verdictTargetId(id: string): string {
    return `verdict:${id}`;
}

export function hierarchyTargetId(name: string): string {
    return `hierarchy:${name.trim()}`;
}

export function detaineeTargetId(name: string): string {
    return `detainee:${name.trim()}`;
}

export function sectionForTab(tab: 'deck' | 'verdicts' | 'detainees'): JusticeSectionKey {
    if (tab === 'deck') return 'hierarchy';
    if (tab === 'verdicts') return 'verdict';
    return 'detainee';
}

export function sectionForTargetId(targetId: string | null | undefined): JusticeSectionKey {
    if (!targetId) return 'general';
    if (targetId.startsWith('verdict:')) return 'verdict';
    if (targetId.startsWith('hierarchy:')) return 'hierarchy';
    if (targetId.startsWith('detainee:')) return 'detainee';
    return 'general';
}

export interface JusticeSuggestionTargetParams {
    verdicts: ReadonlyArray<{ id: string; name: string; verdictLabel: string }>;
    hierarchy: {
        root: { name: string };
        groups: ReadonlyArray<{
            title: string;
            members: ReadonlyArray<{ name: string }>;
        }>;
    };
    individuals: ReadonlyArray<{ name: string; role: string }>;
}

export function buildJusticeSuggestionTargets({
    verdicts,
    hierarchy,
    individuals,
}: JusticeSuggestionTargetParams): SuggestionTargetOption[] {
    const targets: SuggestionTargetOption[] = [];

    for (const v of verdicts) {
        targets.push({
            id: verdictTargetId(v.id),
            label: v.name,
            subtitle: `حكم قضائي · ${v.verdictLabel}`,
        });
    }

    targets.push({
        id: hierarchyTargetId(hierarchy.root.name),
        label: hierarchy.root.name,
        subtitle: `هيكلية النظام · ${HIERARCHY_ROOT_GROUP_TITLE}`,
    });

    for (const group of hierarchy.groups) {
        for (const member of group.members) {
            targets.push({
                id: hierarchyTargetId(member.name),
                label: member.name,
                subtitle: `هيكلية النظام · ${group.title}`,
            });
        }
    }

    for (const person of individuals) {
        targets.push({
            id: detaineeTargetId(person.name),
            label: person.name,
            subtitle: `قائمة الموقوفين · ${person.role}`,
        });
    }

    return targets;
}
