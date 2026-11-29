import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Polls admin writes answer in the envelope; the client hands callers `data`.
const post = vi.fn();
const put = vi.fn();
const patch = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, post, put, patch } };
});

const { pollsApi } = await import('./api');

beforeEach(() => {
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
