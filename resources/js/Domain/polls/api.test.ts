import { beforeEach, describe, expect, it, vi } from 'vitest';

// Every Polls endpoint answers in the envelope; the client hands callers the
// shapes they always had.
const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
const patch = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, get, post, put, patch } };
});

const { pollsApi } = await import('./api');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  put.mockReset();
  patch.mockReset();
});

describe('polls admin client', () => {
  it('returns the created and updated poll from data', async () => {
    const poll = { id: 'p-1', title: 'استبيان', slug: 'poll' };

    post.mockResolvedValueOnce({ data: poll });
    expect(await pollsApi.create({ title: 'استبيان', slug: 'poll', timezone: 'Asia/Damascus', is_active: true })).toBe(poll);

    put.mockResolvedValueOnce({ data: { ...poll, title: 'جديد' } });
    expect(await pollsApi.update('p-1', { title: 'جديد', slug: 'poll', is_active: true })).toEqual({ ...poll, title: 'جديد' });
  });

  it('returns the written candidate group from data', async () => {
    const group = { id: 'g-1', name: 'الحكومة' };

    post.mockResolvedValueOnce({ data: group });
    expect(await pollsApi.createGroup({ poll_id: 'p-1', name: 'الحكومة' })).toBe(group);

    patch.mockResolvedValueOnce({ data: { ...group, is_active: false } });
    expect(await pollsApi.setGroupActive('g-1', false)).toEqual({ ...group, is_active: false });
  });
});

describe('polls public client', () => {
  it('rebuilds a poll\'s details from data and included', async () => {
    const poll = { id: 'p-1', slug: 'best-ministers' };
    const groups = [{ id: 'g-1', name: 'الحكومة' }];
    const candidates = [{ id: 'c-1', name: 'وزير' }];

    get.mockResolvedValueOnce({ data: poll, included: { groups, candidates }, meta: { today_scores: [], vote_day: '2026-11-30' } });
    expect(await pollsApi.details('p-1')).toEqual({ poll, groups, candidates });
  });

  it('returns the leaderboard from data', async () => {
    const board = { groups: [], ministers: [], generated_at: '2026-11-30T10:00:00Z' };

    get.mockResolvedValueOnce({ data: board });
    expect(await pollsApi.leaderboard('best-ministers', 'active')).toEqual(board);
  });
});
