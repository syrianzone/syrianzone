import { useEffect, useState } from 'react';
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
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import { toWesternDigits } from '@/Domain/recipes/formatters';

export interface RejectRecipeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Number of selected recipes when rejecting in bulk; omit or pass 1 for single recipe. */
  count?: number;
  recipeName?: string;
  submitting?: boolean;
  serverError?: string | null;
  onConfirm: (reason: string) => Promise<void> | void;
}

export function RejectRecipeDialog({
  open,
  onOpenChange,
  count = 1,
  recipeName,
  submitting = false,
  serverError = null,
  onConfirm,
}: RejectRecipeDialogProps) {
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (open) {
      setReason('');
      setValidationError(undefined);
    }
  }, [open]);

  const errorMessage = validationError ?? serverError ?? undefined;
  const isBulk = count > 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setValidationError('سبب الرفض يجب أن يكون 3 أحرف على الأقل.');
      return;
    }
    setValidationError(undefined);
    await onConfirm(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader className="text-start">
            <DialogTitle>
              {isBulk
                ? `رفض ${toWesternDigits(count)} وصفات`
                : recipeName
                  ? `رفض «${recipeName}»`
                  : 'رفض الوصفة'}
            </DialogTitle>
            <DialogDescription>
              سبب الرفض إلزامي ويظهر للمساهم ليتمكن من تعديل الوصفة وإعادة إرسالها للمراجعة.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="reject-recipe-reason">سبب الرفض</Label>
            <Textarea
              id="reject-recipe-reason"
              value={reason}
              rows={5}
              maxLength={1000}
              autoFocus
              disabled={submitting}
              className="min-h-32"
              placeholder="اكتب سبباً واضحاً ومحدداً (3 أحرف على الأقل)، مثال: المكونات غير مكتملة أو خطوات التحضير غير واضحة."
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError && e.target.value.trim().length >= 3) {
                  setValidationError(undefined);
                }
              }}
              {...fieldA11y('reject-recipe-reason-error', errorMessage)}
            />
            <FieldError id="reject-recipe-reason-error" message={errorMessage} />
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              إلغاء
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting}>
              {submitting ? 'جارٍ الرفض...' : 'تأكيد الرفض'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
