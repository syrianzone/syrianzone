import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { Input } from '@/Components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { api } from '@/Domain/places/api';
import { CATEGORY_LABELS } from '@/Domain/places/categories';
import type {
  AdminPlaceEditSuggestion,
  Paginated,
  PlaceEditSuggestionStatus,
} from '@/Domain/places/types';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';

type StatusFilter = PlaceEditSuggestionStatus | 'all';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'pending', label: 'قيد الانتظار' },
  { value: 'approved', label: 'معتمد ومطبّق' },
  { value: 'rejected', label: 'مرفوض' },
  { value: 'all', label: 'الكل' },
];

function DiffRow({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="grid gap-1 rounded-lg border border-border/60 bg-muted/20 p-2.5 text-xs">
      <span className="font-semibold text-foreground">{label}</span>
      <div className="grid gap-1 sm:grid-cols-2">
        <div className="rounded bg-destructive/10 px-2 py-1 text-muted-foreground line-through">
          {before}
        </div>
        <div className="rounded bg-emerald-500/10 px-2 py-1 font-medium text-foreground">
          {after}
        </div>
      </div>
    </div>
  );
}

export function EditSuggestionsTab() {
  const can = useCan();
  const canApprove = can('places.edit');
  const canReject = can('places.review');

  const [status, setStatus] = useState<StatusFilter>('pending');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<Paginated<AdminPlaceEditSuggestion> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const load = useCallback(async (s: StatusFilter, p: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminListEditSuggestions(s, p);
      if (res.data.length === 0 && res.current_page > res.last_page) {
        setPage(res.last_page);
        return;
      }
      setList(res);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(status, page);
  }, [status, page, load]);

  const handleAction = async (id: number, action: 'approve' | 'reject') => {
    setBusyId(id);
    try {
      const res =
        action === 'approve'
          ? await api.adminApproveEditSuggestion(id, notes[id])
          : await api.adminRejectEditSuggestion(id, notes[id]);
      notify.success(res.message);
      await load(status, page);
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر معالجة اقتراح التعديل'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v as StatusFilter);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-44" aria-label="حالة اقتراح التعديل">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {list && (
          <p className="text-sm text-muted-foreground">
            النتائج: <span dir="ltr">{list.total}</span>
          </p>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          جارٍ التحميل
        </div>
      ) : !list || list.data.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">لا توجد تعديلات مقترحة</p>
      ) : (
        <div className="space-y-3">
          {list.data.map((item) => {
            const place = item.place;
            const isBusy = busyId === item.id;

            return (
              <Card key={item.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-foreground">
                        {place?.name ?? `مكان #${item.place_id}`}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        مقترح من: {item.user?.name ?? 'مستخدم محذوف'}
                      </p>
                    </div>
                    <Badge
                      variant={
                        item.status === 'pending'
                          ? 'secondary'
                          : item.status === 'approved'
                            ? 'default'
                            : 'outline'
                      }
                    >
                      {item.status === 'pending'
                        ? 'قيد الانتظار'
                        : item.status === 'approved'
                          ? 'معتمد ومطبّق'
                          : 'مرفوض'}
                    </Badge>
                  </div>

                  {place && (
                    <div className="space-y-2">
                      {item.proposed.name && (
                        <DiffRow label="الاسم" before={place.name} after={item.proposed.name} />
                      )}
                      {item.proposed.category && (
                        <DiffRow
                          label="التصنيف"
                          before={CATEGORY_LABELS[place.category] ?? place.category}
                          after={CATEGORY_LABELS[item.proposed.category] ?? item.proposed.category}
                        />
                      )}
                      {item.proposed.description && (
                        <DiffRow
                          label="الوصف"
                          before={place.description}
                          after={item.proposed.description}
                        />
                      )}
                      {item.proposed.lat !== null && item.proposed.lng !== null && (
                        <DiffRow
                          label="الإحداثيات"
                          before={`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`}
                          after={`${item.proposed.lat.toFixed(5)}, ${item.proposed.lng.toFixed(5)}`}
                        />
                      )}
                    </div>
                  )}

                  {item.note && (
                    <p className="rounded-md bg-muted/40 p-2.5 text-xs text-foreground">
                      <span className="font-semibold">ملاحظة المقترح: </span>
                      {item.note}
                    </p>
                  )}

                  {item.status === 'pending' && (canApprove || canReject) && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                      <Input
                        value={notes[item.id] ?? ''}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="ملاحظة المشرف (اختياري)..."
                        aria-label="ملاحظة المشرف"
                        className="h-9 max-w-xs text-xs"
                      />
                      {canApprove && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleAction(item.id, 'approve')}
                          className="gap-1.5"
                        >
                          {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          <span>اعتماد وتطبيق</span>
                        </Button>
                      )}
                      {canReject && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => void handleAction(item.id, 'reject')}
                          className="gap-1.5"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>رفض</span>
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {list && list.last_page > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
            السابق
          </Button>
          <span className="text-sm text-muted-foreground" dir="ltr">
            {list.current_page} / {list.last_page}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= list.last_page || loading}
            onClick={() => setPage(page + 1)}
          >
            التالي
          </Button>
        </div>
      )}
    </div>
  );
}
