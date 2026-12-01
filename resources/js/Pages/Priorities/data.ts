import facts from '../../../data/priorities.json';

/**
 * The priorities simulator's content. It lives in `resources/data/priorities.json`,
 * which `GET /api/v1/priorities` serves too (the native apps read it there), so
 * the page and the API can never disagree.
 */
export interface SubFile {
    id: string;
    name: string;
    desc: string;
}

export interface Persona {
    emoji: string;
    tag: string;
    title: string;
    desc: string;
}

export interface Topic {
    id: string;
    name: string;
    shortName: string;
    persona: Persona;
    emoji: string;
    points: number;
    desc: string;
    subFiles: SubFile[];
}

interface Comparison {
    title: string;
    points: Record<string, number>;
}

interface Dependency {
    requires: string[];
    warning: string;
}

export const INITIAL_TOPICS: Topic[] = facts.topics.map(({ sub_files, short_name, ...topic }) => ({
    ...topic,
    shortName: short_name,
    points: 0,
    subFiles: sub_files,
}));

export const COMPARISONS: Record<string, Comparison> = Object.fromEntries(
    facts.comparisons.map(({ id, ...comparison }) => [id, comparison as Comparison])
);

export const DEPENDENCIES: Record<string, Dependency> = Object.fromEntries(
    facts.dependencies.map(({ sub_file, ...dependency }) => [sub_file, dependency])
);

export const BUDGET_LIMIT: number = facts.budget;
export const MAX_SUBFILES_CHECKED: number = facts.max_sub_files;

/** How tangled a plan is: a base, plus each chosen sub-file and dependency, capped at 100. */
export const COMPLEXITY = facts.complexity;

export function complexityLevel(complexity: number): { label: string; explanation: string } {
    const levels = [...COMPLEXITY.levels].sort((a, b) => b.min - a.min);
    return levels.find((level) => complexity >= level.min) ?? levels[levels.length - 1];
}
