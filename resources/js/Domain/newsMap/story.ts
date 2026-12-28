import type { ApiStep, ApiStory, Mark, State, Step, Story } from './types';
import { dayNumber } from './time';

export const markOf = (state: State): Mark => (state === 'warning' || state === 'moved' ? 'stopped' : state);

/** Marks of direction that some posts carry; they would break a drawn line of text. */
const clean = (text: string) => text.replace(/[\u200e\u200f]/g, '').trim();

const local = (toldAt: string) => toldAt.slice(0, 16);

function readStep(step: ApiStep): Step {
  const toldAt = local(step.told_at);
  return { link: step.link, toldAt, at: dayNumber(toldAt), state: step.state, mark: markOf(step.state), title: clean(step.title) };
}

export function readStory(story: ApiStory): Story {
  const own = readStep(story);
  const title = clean(story.title);
  const earlier = story.steps.filter((step) => step.link !== story.link).map(readStep);
  return {
    link: story.link,
    toldAt: own.toldAt,
    at: own.at,
    title,
    short: clean(story.short ?? '') || title,
    reach: story.reach,
    thing: story.thing,
    state: story.state,
    mark: own.mark,
    number: story.number,
    places: story.places,
    audience: story.audience,
    abroad: story.abroad,
    steps: [...earlier, own],
    follows: story.follows,
    total: story.total,
    road: story.road,
    detour: story.detour,
  };
}

/** A story as it was known at the end of an earlier day: what came later is not told yet. */
export function storyAsOf(story: Story, end: number): Story | null {
  const steps = story.steps.filter((step) => step.at < end);
  if (steps.length === 0) return null;
  if (steps.length === story.steps.length) return story;
  const last = steps[steps.length - 1];
  const says = last.title.replace(/,/g, '');
  return {
    ...story,
    link: last.link,
    toldAt: last.toldAt,
    at: last.at,
    title: last.title,
    short: last.title,
    state: last.state,
    mark: last.mark,
    steps,
    number: story.number && says.includes(String(story.number.value)) ? story.number : null,
  };
}

/** The state of a story at a moment of the shown time: work begun in September and finished in November changes on the way. */
export function stageAt(story: Story, moment: number, from: number): Step | null {
  return story.steps.findLast((step) => step.at <= moment && step.at >= from) ?? null;
}

const CHANNEL = /^https:\/\/t\.me\/(\w+)\//;

/** The channel a post stands in, or null for SANA's own website. */
export const channelOf = (link: string): string | null => CHANNEL.exec(link)?.[1] ?? null;

/** Two channels can have a post of the same number, so the channel is part of a story's address (SANA's is left out). */
export function postId(link: string): string {
  const number = link.replace(/\/$/, '').split('/').at(-1)!;
  const channel = channelOf(link);
  return channel && channel !== 'sana_gov' ? `${channel}-${number}` : number;
}
