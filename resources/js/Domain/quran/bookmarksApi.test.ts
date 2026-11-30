import { beforeEach, describe, expect, it, vi } from 'vitest';

// The bookmarks list is served stale-while-revalidate by the service worker,
// so the reader must accept the envelope and the body an earlier release cached.
const get = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, get } };
});

const { listBookmarks } = await import('./bookmarksApi');

beforeEach(() => get.mockReset());

const bookmark = { surah: 2, ayah: 255, page: 42, juz: 3, created_at: '2026-11-30T10:00:00.000000Z' };

describe('listBookmarks', () => {
  it('reads the rows from data', async () => {
    get.mockResolvedValueOnce({ data: [bookmark] });

    expect(await listBookmarks()).toEqual([bookmark]);
  });

  it('prefers data while the previous key is still sent beside it', async () => {
    get.mockResolvedValueOnce({ data: [bookmark], bookmarks: [bookmark] });

    expect(await listBookmarks()).toEqual([bookmark]);
  });

  it('reads the body a previous release left in the offline cache', async () => {
    get.mockResolvedValueOnce({ bookmarks: [bookmark] });

    expect(await listBookmarks()).toEqual([bookmark]);
  });

  it('answers an empty list for an empty body', async () => {
    get.mockResolvedValueOnce({ data: [] });
    get.mockResolvedValueOnce({});

    expect(await listBookmarks()).toEqual([]);
    expect(await listBookmarks()).toEqual([]);
  });
});
