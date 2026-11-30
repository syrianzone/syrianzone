import { useEffect, useState } from 'react';
import { Loader2, PencilLine } from 'lucide-react';
import { useAuth } from '@/Contexts/AuthContext';
import { SubmissionSignInPrompt } from '@/Components/auth/SubmissionSignInPrompt';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { Textarea } from '@/Components/ui/textarea';
import { api } from '@/Domain/places/api';
import { CATEGORIES } from '@/Domain/places/categories';
import type { PlaceCategory } from '@/Domain/places/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { appendQueryParams, consumeQueryParams } from '@/Lib/authRedirect';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';

interface SuggestPlaceEditPlace {
  id: number;
  name: string;
  category: PlaceCategory;
  description: string;
  lat: number;
  lng: number;
}

export function SuggestPlaceEditButton({
  place,
  muted = false,
  className,
}: {
  place: SuggestPlaceEditPlace;
  muted?: boolean;
  className?: string;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(place.name);
  const [category, setCategory] = useState<PlaceCategory>(place.category);
  const [description, setDescription] = useState(place.description);
  const [coords, setCoords] = useState(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setName(place.name);
    setCategory(place.category);
    setDescription(place.description);
    setCoords(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
    setNote('');
    setError(null);
    setFieldErrors({});
  };

  useEffect(() => {
    const { edit_place } = consumeQueryParams(['edit_place']);
    if (edit_place === String(place.id)) {
      resetForm();
      setOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place.id]);

  const handleOpenChange = (next: boolean) => {
    if (next) resetForm();
    setOpen(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setFieldErrors({});

    let parsedLat: number | null = null;
    let parsedLng: number | null = null;
    const trimmedCoords = coords.trim();
    if (trimmedCoords !== '') {
      const parts = trimmedCoords.split(/[,\s]+/).filter(Boolean);
      if (parts.length !== 2 || !Number.isFinite(Number(parts[0])) || !Number.isFinite(Number(parts[1]))) {
        setFieldErrors({ lat: 'أدخل الإحداثيات بصيغة: خط العرض، خط الطول (مثال: 33.51380, 36.27650)' });
        return;
      }
      parsedLat = Number(parts[0]);
      parsedLng = Number(parts[1]);
    }

    setSaving(true);
    try {
      const res = await api.suggestEdit(place.id, {
        name: name.trim() || null,
        category,
        description: description.trim() || null,
        lat: parsedLat,
        lng: parsedLng,
        note: note.trim() || null,
      });
      setOpen(false);
      notify.success(res.message);
    } catch (err) {
      setFieldErrors(apiFieldErrors(err));
      setError(apiErrorMessage(err, 'تعذّر إرسال اقتراح التعديل'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          muted && 'h-auto min-h-9 gap-1.5 px-2 py-1 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground',
          className,
        )}
        onClick={() => handleOpenChange(true)}
      >
        <PencilLine className={muted ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
        <span>اقتراح تعديل</span>
      </Button>

      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader className="text-start">
          <DialogTitle>اقتراح تعديل — {place.name}</DialogTitle>
          <DialogDescription>
            عدّل المعلومات التي تحتاج تصحيحاً أو تحديثاً، وسيراجعها المشرفون قبل تطبيقها على المكان.
          </DialogDescription>
        </DialogHeader>

        {!user ? (
          <SubmissionSignInPrompt
            message="سجّل الدخول لاقتراح تعديل على هذا المكان حتى يراجعه فريق الإشراف."
            redirectPath={appendQueryParams(undefined, {
              place: String(place.id),
              edit_place: String(place.id),
            })}
            onCancel={() => setOpen(false)}
          />
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="suggest-place-name">اسم المكان</Label>
              <Input
                id="suggest-place-name"
                value={name}
                maxLength={160}
                onChange={(e) => setName(e.target.value)}
                {...fieldA11y('suggest-place-name-error', fieldErrors.name)}
              />
              <FieldError id="suggest-place-name-error" message={fieldErrors.name} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="suggest-place-category">التصنيف</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as PlaceCategory)}>
                <SelectTrigger id="suggest-place-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c.key} value={c.key}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id="suggest-place-category-error" message={fieldErrors.category} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="suggest-place-description">الوصف</Label>
              <Textarea
                id="suggest-place-description"
                value={description}
                maxLength={1000}
                rows={4}
                onChange={(e) => setDescription(e.target.value)}
                {...fieldA11y('suggest-place-description-error', fieldErrors.description)}
              />
              <FieldError id="suggest-place-description-error" message={fieldErrors.description} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="suggest-place-coords">الإحداثيات (خط العرض، خط الطول)</Label>
              <Input
                id="suggest-place-coords"
                dir="ltr"
                value={coords}
                onChange={(e) => setCoords(e.target.value)}
                {...fieldA11y('suggest-place-coords-error', fieldErrors.lat ?? fieldErrors.lng)}
              />
              <FieldError id="suggest-place-coords-error" message={fieldErrors.lat ?? fieldErrors.lng} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="suggest-place-note">ملاحظة للمشرفين (اختياري)</Label>
              <Textarea
                id="suggest-place-note"
                value={note}
                maxLength={1000}
                rows={2}
                placeholder="مثال: تغيّر اسم المكان أو انتقل إلى شارع آخر"
                onChange={(e) => setNote(e.target.value)}
                {...fieldA11y('suggest-place-note-error', fieldErrors.note)}
              />
              <FieldError id="suggest-place-note-error" message={fieldErrors.note} />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                إلغاء
              </Button>
              <Button type="submit" disabled={saving} className="gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                إرسال التعديل المقترح
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
