import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Compass admin API answers in the envelope; the upload hands callers `data`.
const post = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, post } };
});

const { compassAdminApi } = await import('./api');

beforeEach(() => post.mockReset());

describe('compass admin client', () => {
  it('returns the uploaded portrait from data', async () => {
    const stored = { path: 'compass/figures/a.png', url: 'https://cdn.example/compass/figures/a.png' };
    post.mockResolvedValueOnce({ data: stored });

    expect(await compassAdminApi.uploadFigureImage(new File(['x'], 'a.png', { type: 'image/png' }))).toEqual(stored);
  });
});
