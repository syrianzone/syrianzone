import { beforeEach, describe, expect, it, vi } from 'vitest';

// The transit admin client reads each response through the envelope only; the
// keys the pre-envelope release sent are gone.
const post = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, post } };
});

const { transitAdminApi } = await import('./api');

beforeEach(() => post.mockReset());

describe('transit admin client', () => {
  const route = { id: 'route-homs-1', city_id: 'homs' };

  it('reads the approved route from data', async () => {
    post.mockResolvedValueOnce({ data: route, meta: { message: 'Draft approved' } });
    expect(await transitAdminApi.approveDraft(1)).toEqual({ route });

    post.mockResolvedValueOnce({ message: 'Draft approved', route });
    expect(await transitAdminApi.approveDraft(1)).toEqual({ route: undefined });
  });
});
