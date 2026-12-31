import { useState, type FormEvent } from 'react';
import { router } from '@inertiajs/react';
import { Eye, EyeOff } from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { hideStory } from '@/Domain/newsMap/api';
import { clockText, dayNumber, numericDay } from '@/Domain/newsMap/time';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';

interface AdminStory {
  id: number;
  link: string;
  told_at: string;
  title: string;
  places: string[];
  hidden: boolean;
}

interface AdminNewsMapProps {
  stories: AdminStory[];
  pages: { page: number; last: number; total: number };
  filters: { q: string; hidden: boolean };
  /** Channels whose last reading failed. */
  failing: { name: string; error: string }[];
}

export default function NewsMapAdminIndex({ stories, pages, filters, failing }: AdminNewsMapProps) {
  const [words, setWords] = useState(filters.q);
  const [busy, setBusy] = useState<number | null>(null);

  const open = (change: { q?: string; hidden?: boolean; page?: number }) => {
    const { q, hidden, page } = { ...filters, page: 1, ...change };
    router.get('/admin/news-map', { ...(q && { q }), ...(hidden && { hidden: 1 }), ...(page > 1 && { page }) }, { preserveState: true });
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    open({ q: words.trim() });
  };

  const toggle = async (story: AdminStory) => {
    setBusy(story.id);
    try {
      await hideStory(story.id, !story.hidden);
      notify.success(story.hidden ? 'يعود الخبر إلى الصفحة خلال 10 دقائق' : 'يختفي الخبر من الصفحة خلال 10 دقائق');
      router.reload({ only: ['stories', 'pages'] });
    } catch (error) {
      notify.error(apiErrorMessage(error, 'لم يُحفظ التغيير'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminLayout title="ما الذي تغيّر؟" activeSection="news_map">
      {failing.length > 0 && (
        <Card className="mb-4 p-4 text-sm" role="status">
          <p className="font-bold">قنوات لم تُقرأ في آخر مرة</p>
          <ul className="mt-2 space-y-1" dir="ltr">
            {failing.map(({ name, error }) => (
              <li key={name}>
                {name}: {error}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <form onSubmit={search} className="mb-4 flex flex-wrap items-center gap-2">
        <DirectorySearch value={words} onChange={setWords} placeholder="كلمات من العنوان، أو رابط المنشور" ariaLabel="البحث في الأخبار" className="min-w-56 flex-1" />
        <Button type="submit">بحث</Button>
        <Button type="button" variant={filters.hidden ? 'default' : 'outline'} aria-pressed={filters.hidden} onClick={() => open({ hidden: !filters.hidden })}>
          المخفية فقط
        </Button>
      </form>

      {stories.length === 0 ? (
        <p className="text-sm text-muted-foreground">لا أخبار بهذا البحث.</p>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الخبر</TableHead>
                <TableHead>المكان</TableHead>
                <TableHead>الوقت</TableHead>
                <TableHead className="text-end">الظهور</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stories.map((story) => (
                <TableRow key={story.id} className={story.hidden ? 'bg-muted/35' : undefined}>
                  <TableCell className="min-w-64">
                    <a href={story.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-foreground hover:underline">
                      {story.title}
                    </a>
                    {story.hidden && (
                      <Badge variant="outline" className="ms-2">
                        مخفي
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{story.places.join('، ') || 'سوريا'}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {numericDay(dayNumber(story.told_at.slice(0, 16)))}، {clockText(story.told_at)}
                  </TableCell>
                  <TableCell className="text-end">
                    <Button type="button" variant="ghost" size="sm" disabled={busy === story.id} onClick={() => toggle(story)} aria-label={`${story.hidden ? 'إظهار' : 'إخفاء'}: ${story.title}`}>
                      {story.hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
                      {story.hidden ? 'إظهار' : 'إخفاء'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {pages.last > 1 && (
        <nav aria-label="صفحات الأخبار" className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Button variant="outline" size="sm" disabled={pages.page === 1} onClick={() => open({ page: pages.page - 1 })}>
            الأحدث
          </Button>
          <span className="tabular-nums">
            {pages.page} من {pages.last}
          </span>
          <Button variant="outline" size="sm" disabled={pages.page === pages.last} onClick={() => open({ page: pages.page + 1 })}>
            الأقدم
          </Button>
        </nav>
      )}
    </AdminLayout>
  );
}
