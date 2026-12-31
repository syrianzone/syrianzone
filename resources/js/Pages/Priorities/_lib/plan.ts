import { formatArabicCount } from '@/Lib/arabicCount';
import {
  BUDGET_LIMIT, COMPLEXITY, DEPENDENCIES, INITIAL_TOPICS, MAX_SUBFILES_CHECKED, complexityLevel,
  type Persona, type SubFile, type Topic,
} from '../data';
import { decodeShareState, encodeShareState, type SharedPriorities } from '../shareState';

/** What a person chose: points for each file, and the sub-files that matter most. */
export type Plan = SharedPriorities;

export const EMPTY_PLAN: Plan = { points: {}, subFiles: [] };

/** One press of + or −: a whole petal of the rosette. */
export const STEP = 5;

const KNOWN = {
  topics: INITIAL_TOPICS.map((topic) => topic.id),
  subFiles: INITIAL_TOPICS.flatMap((topic) => topic.subFiles.map((sub) => sub.id)),
  budget: BUDGET_LIMIT,
  maxSubFiles: MAX_SUBFILES_CHECKED,
};

export const countPoints = (count: number): string =>
  formatArabicCount(count, { one: 'نقطة واحدة', two: 'نقطتان', few: 'نقاط', many: 'نقطة' });

export const pointsOf = (plan: Plan, id: string): number => plan.points[id] ?? 0;

export const remaining = (plan: Plan): number =>
  BUDGET_LIMIT - INITIAL_TOPICS.reduce((sum, topic) => sum + pointsOf(plan, topic.id), 0);

export const isComplete = (plan: Plan): boolean => remaining(plan) === 0;

export const isEmpty = (plan: Plan): boolean => remaining(plan) === BUDGET_LIMIT && plan.subFiles.length === 0;

/** The points two plans gave to the same files, out of 100. */
export const agreement = (a: Plan, b: Plan): number =>
  INITIAL_TOPICS.reduce((sum, topic) => sum + Math.min(pointsOf(a, topic.id), pointsOf(b, topic.id)), 0);

/** Sets a file's points, stopping at what the other files left. */
export function withPoints(plan: Plan, id: string, value: number): Plan {
  const most = remaining(plan) + pointsOf(plan, id);
  return { ...plan, points: { ...plan.points, [id]: Math.max(0, Math.min(value, most)) } };
}

/** Moves a file to the next multiple of five, or as far as the budget allows. */
export function stepped(plan: Plan, id: string, direction: 1 | -1): Plan {
  const now = pointsOf(plan, id) / STEP;
  const next = direction === 1 ? Math.floor(now) + 1 : Math.ceil(now) - 1;
  return withPoints(plan, id, next * STEP);
}

/** Chooses or drops a sub-file. A full list comes back unchanged. */
export function toggledSubFile(plan: Plan, id: string): Plan {
  if (plan.subFiles.includes(id)) return { ...plan, subFiles: plan.subFiles.filter((other) => other !== id) };
  if (plan.subFiles.length >= MAX_SUBFILES_CHECKED) return plan;
  return { ...plan, subFiles: [...plan.subFiles, id] };
}

/** The file with the most points, or every file that shares the lead. */
export function leaders(plan: Plan): Topic[] {
  const most = Math.max(...INITIAL_TOPICS.map((topic) => pointsOf(plan, topic.id)));
  return most === 0 ? [] : INITIAL_TOPICS.filter((topic) => pointsOf(plan, topic.id) === most);
}

/** What a finished plan is called: its leading file's persona, or the files that share the lead. */
export function personaOf(plan: Plan): (Omit<Persona, 'emoji'> & { id: string }) | null {
  if (!isComplete(plan)) return null;
  const first = leaders(plan);
  if (first.length === 1) return { ...first[0].persona, id: first[0].id };
  return {
    id: first[0].id,
    tag: 'أولويات متساوية',
    title: `${first.map((topic) => topic.shortName).join(' و')} أولاً`,
    desc: `تساوت أولوياتك: ${countPoints(pointsOf(plan, first[0].id))} لكلٍّ ${first.length === 2 ? 'منهما' : 'منها'}.`,
  };
}

const SUB_FILES = new Map(INITIAL_TOPICS.flatMap((topic) => topic.subFiles.map((sub) => [sub.id, { sub, topic }] as const)));

export interface Need {
  sub: SubFile;
  topic: Topic;
  /** Whether it needs other sub-files at all. */
  dependent: boolean;
  /** Those of them not chosen yet. */
  missing: SubFile[];
  warning: string;
}

/** Each chosen sub-file with what has to come before it. */
export function needs(plan: Plan): Need[] {
  return plan.subFiles.flatMap((id) => {
    const found = SUB_FILES.get(id);
    if (!found) return [];
    const dependency = DEPENDENCIES[id];
    const missing = (dependency?.requires ?? []).filter((required) => !plan.subFiles.includes(required));
    return [{
      ...found,
      dependent: dependency !== undefined,
      missing: missing.flatMap((required) => SUB_FILES.get(required)?.sub ?? []),
      warning: dependency?.warning ?? '',
    }];
  });
}

/** How tangled the chosen sub-files are, from 0 to 100, and what that means. */
export function tangle(plan: Plan): { value: number; label: string; explanation: string } {
  if (plan.subFiles.length === 0) return { value: COMPLEXITY.base, ...COMPLEXITY.empty };
  const dependent = needs(plan).filter((need) => need.dependent).length;
  const value = Math.min(
    100,
    COMPLEXITY.base + plan.subFiles.length * COMPLEXITY.per_sub_file + dependent * COMPLEXITY.per_dependency,
  );
  const { label, explanation } = complexityLevel(value);
  return { value, label, explanation };
}

export const encodePlan = (plan: Plan): string =>
  encodeShareState(Object.fromEntries(INITIAL_TOPICS.map((topic) => [topic.id, pointsOf(plan, topic.id)])), plan.subFiles);

/** A plan from a link. Null when it is not one, or holds nothing. */
export function decodePlan(state: string): Plan | null {
  const plan = decodeShareState(state, KNOWN);
  return plan && !isEmpty(plan) ? plan : null;
}
