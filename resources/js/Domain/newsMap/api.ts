import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import { readStory } from './story';
import type { ApiStory, Story } from './types';

const STORIES_URL = `${API_V1}/news-stories`;

export interface StoriesAnswer {
  stories: Story[];
  /** When the sources were last read, in Damascus; null while there is no news at all. */
  readAt: string | null;
}

/** Stories of a range of days in Damascus (`YYYY-MM-DD`, both included), newest first. */
export async function fetchStories(range: { from?: string; to?: string }, signal?: AbortSignal): Promise<StoriesAnswer> {
  const answer = await api.get<ApiEnvelope<ApiStory[]> & { meta: { read_at: string | null } }>(STORIES_URL, { params: range, signal });
  return { stories: answer.data.map(readStory), readAt: answer.meta.read_at?.slice(0, 16) ?? null };
}

/** Takes a story off the page, or puts it back (/admin/news-map). */
export async function hideStory(id: number, hidden: boolean): Promise<void> {
  await api.put(`${API_V1}/admin/news-stories/${id}`, { hidden });
}
