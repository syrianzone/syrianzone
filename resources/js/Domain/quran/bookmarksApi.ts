import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';

/** One saved ayah, as the reader stores it. */
export interface QuranBookmark {
  surah: number;
  ayah: number;
  page: number;
  juz: number;
  created_at?: string;
}

/** The reader's saved ayahs, one endpoint shared by the hub, the reader and settings sync. */
export function listBookmarks(): Promise<QuranBookmark[]> {
  // Tolerant for the service worker cache only: it serves this path
  // stale-while-revalidate (public/sw.js), and until the new worker activates
  // and drops the old runtime cache, a `{ bookmarks }` body cached before the
  // envelope can arrive first.
  return client.get<Partial<ApiEnvelope<QuranBookmark[]>> & { bookmarks?: QuranBookmark[] }>(`${API_V1}/quran-bookmarks`)
    .then((res) => (Array.isArray(res.data) ? res.data : (res.bookmarks ?? [])));
}

export function addBookmark(bookmark: QuranBookmark): Promise<unknown> {
  return client.post(`${API_V1}/quran-bookmarks`, {
    surah: bookmark.surah,
    ayah: bookmark.ayah,
    page: bookmark.page,
    juz: bookmark.juz,
  });
}

export function removeBookmark(surah: number, ayah: number): Promise<unknown> {
  return client.delete(`${API_V1}/quran-bookmarks/${surah}/${ayah}`);
}
