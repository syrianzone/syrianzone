import { beforeEach, describe, expect, it, vi } from 'vitest';

// The client reads each response through the envelope first and falls back to
// the pre-envelope keys a previous release still sends during a blue/green
// switch, so callers keep the shapes they always had.
const get = vi.fn();
const post = vi.fn();

vi.mock('@/Lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/Lib/api')>();
  return { ...actual, api: { ...actual.api, get, post } };
});

const { api } = await import('./api');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe('places client', () => {
  const place = { id: 1, name: 'مقهى' };

  it('reads nearby places from data, then the old key', async () => {
    get.mockResolvedValueOnce({ data: [place] });
    expect(await api.nearby({ lat: 33.5, lng: 36.3 })).toEqual({ places: [place] });

    get.mockResolvedValueOnce({ places: [place] });
    expect(await api.nearby({ lat: 33.5, lng: 36.3 })).toEqual({ places: [place] });
  });

  it('reads geocoding suggestions from data, then the old key', async () => {
    const suggestion = { name: 'دمشق', address: '', lat: 33.5, lng: 36.3 };

    get.mockResolvedValueOnce({ data: [suggestion] });
    expect(await api.geocode('دمشق')).toEqual({ suggestions: [suggestion] });

    get.mockResolvedValueOnce({ suggestions: [suggestion] });
    expect(await api.geocode('دمشق')).toEqual({ suggestions: [suggestion] });
  });

  it('reads guides from data and the sort from meta, then the old keys', async () => {
    get.mockResolvedValueOnce({ data: [{ rank: 1 }], meta: { sort: 'saves' } });
    expect(await api.guides('saves')).toEqual({ sort: 'saves', guides: [{ rank: 1 }] });

    get.mockResolvedValueOnce({ sort: 'points', guides: [{ rank: 2 }] });
    expect(await api.guides('points')).toEqual({ sort: 'points', guides: [{ rank: 2 }] });
  });

  it('reads a place and a page through the shared readers', async () => {
    get.mockResolvedValueOnce({ data: place });
    expect(await api.getPlace(1)).toEqual(place);

    get.mockResolvedValueOnce({ data: [place], meta: { pagination: { current_page: 1, last_page: 2, per_page: 20, total: 21 } } });
    expect(await api.listPlaces({})).toMatchObject({ data: [place], last_page: 2, total: 21 });
  });

  it('reads a report\'s thank-you text from meta, then the old key', async () => {
    post.mockResolvedValueOnce({ data: null, meta: { message: 'شكراً' } });
    expect(await api.report(1, 'spam')).toEqual({ message: 'شكراً' });

    post.mockResolvedValueOnce({ message: 'شكراً لك' });
    expect(await api.report(1, 'spam')).toEqual({ message: 'شكراً لك' });
  });
});
