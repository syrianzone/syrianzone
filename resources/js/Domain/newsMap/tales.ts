import type { Mark, Story } from './types';
import { storyAsOf } from './story';

/**
 * What happened next. Everything told about one thing, in the order it came: a
 * story's own posts, and those of the stories before and after it. It only puts
 * the announcements side by side; it never says what they mean together.
 */
export interface TaleStep {
  link: string;
  /** The same state told again within two days is one step; these are all its posts. */
  links: string[];
  toldAt: string;
  at: number;
  mark: Mark;
  title: string;
}

export interface Tales {
  /** The story that holds a post. */
  holder: (link: string) => Story | null;
  steps: (story: Story) => TaleStep[];
  /** Whether two posts tell the same story. */
  same: (a: Story, b: Story) => boolean;
  /** Whether every chapter this tale points back to is here. */
  isWhole: (story: Story) => boolean;
  /** A post as its reader saw it that day. */
  asTold: (link: string) => Story | null;
}

const SAME_STEP_DAYS = 2;

export function readTales(stories: readonly Story[]): Tales {
  const byLink = new Map<string, Story>();
  for (const story of stories) for (const step of story.steps) byLink.set(step.link, story);

  // Stories that follow one another are one tale: each points at the one before it.
  const parent = new Map<Story, Story>();
  const root = (story: Story): Story => {
    let top = story;
    while (parent.has(top)) top = parent.get(top)!;
    return top;
  };
  for (const story of stories) {
    const before = story.follows ? byLink.get(story.follows) : undefined;
    if (before && root(before) !== root(story)) parent.set(root(story), root(before));
  }
  const members = new Map<Story, Story[]>();
  for (const story of stories) {
    const top = root(story);
    members.set(top, [...(members.get(top) ?? []), story]);
  }

  const holder = (link: string) => byLink.get(link) ?? null;

  const steps = (story: Story): TaleStep[] => {
    const held = holder(story.link);
    if (!held) return [];
    const posts = members.get(root(held))!
      .flatMap((member) => member.steps.map((step) => ({ ...step, title: step.link === member.link ? member.short : step.title })))
      .sort((a, b) => (a.toldAt < b.toldAt ? -1 : a.toldAt > b.toldAt ? 1 : 0));
    const told: TaleStep[] = [];
    for (const post of posts) {
      const last = told.at(-1);
      if (last && last.mark === post.mark && post.at - last.at < SAME_STEP_DAYS) last.links.push(post.link);
      else told.push({ link: post.link, links: [post.link], toldAt: post.toldAt, at: post.at, mark: post.mark, title: post.title });
    }
    return told;
  };

  return {
    holder,
    steps,
    isWhole: (story) => {
      const held = holder(story.link);
      return !held || members.get(root(held))!.every((member) => !member.follows || byLink.has(member.follows));
    },
    same: (a, b) => a.link === b.link || (holder(a.link) !== null && holder(a.link) === holder(b.link)),
    asTold: (link) => {
      const story = holder(link);
      const step = story?.steps.find((entry) => entry.link === link);
      if (!story || !step || link === story.link) return story;
      return storyAsOf(story, step.at + 1e-6);
    },
  };
}

/** Where a post stands among the steps of its tale. */
export const stepIndex = (steps: readonly TaleStep[], link: string) => Math.max(0, steps.findIndex((step) => step.links.includes(link)));

const SHOWN = 5;

/**
 * A long tale shows its beginning, its end, what stands around this post and
 * the last turns. The rest is one press away.
 */
export function shownSteps(steps: readonly TaleStep[], current: number): number[] {
  const last = steps.length - 1;
  if (steps.length <= SHOWN + 1) return steps.map((_, i) => i);
  const shown = new Set([0, last, current, Math.min(current + 1, last)]);
  for (let i = last; i > 0 && shown.size < SHOWN; i--) if (steps[i].mark !== steps[i - 1].mark) shown.add(i);
  for (let i = last; shown.size < SHOWN; i--) shown.add(i);
  return [...shown].sort((a, b) => a - b);
}
