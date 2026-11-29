import { beforeEach, describe, expect, it, vi } from 'vitest';

// The transit client reads each admin response through the envelope first and
// falls back to the keys the previous release sent, so a blue/green switch in
// either direction keeps the dashboard working.
const post = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, post } };
});

const { transitAdminApi } = await import('./api');

beforeEach(() => post.mockReset());

describe('transit admin client', () => {
  const route = { id: 'route-homs-1', city_id: 'homs' };

  it('reads the approved route from data, then the old key', async () => {
    post.mockResolvedValueOnce({ data: route, meta: { message: 'Draft approved' } });
    expect(await transitAdminApi.approveDraft(1)).toEqual({ route });

    post.mockResolvedValueOnce({ message: 'Draft approved', route });
    expect(await transitAdminApi.approveDraft(1)).toEqual({ route });
  });
});
