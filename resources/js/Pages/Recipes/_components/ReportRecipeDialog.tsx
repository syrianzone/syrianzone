import React, { useId, useState } from 'react';
import { Flag, Loader2 } from 'lucide-react';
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
import { FilterChip } from '@/Components/ui/filter-chip';
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { REPORT_TYPE_LABELS } from '@/Domain/recipes/formatters';
import type { RecipeReportTargetType, RecipeReportType } from '@/Domain/recipes/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';

export interface ReportRecipeDialogProps {
  targetType: RecipeReportTargetType;
  targetId: number;
  targetName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted?: () => void;
}

const REPORT_TYPES: readonly RecipeReportType[] = ['content_issue', 'feedback'];

export default function ReportRecipeDialog({
  targetType,
  targetId,
  targetName,
  open,
  onOpenChange,
  onSubmitted,
}: ReportRecipeDialogProps) {
  const formId = useId();
  const [type, setType] = useState<RecipeReportType>('content_issue');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const resetAndClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setErrors({});
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setErrors({ message: 'نص البلاغ يجب أن يكون 5 أحرف على الأقل.' });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await recipesApi.submitReport({
        reportable_type: targetType,
        reportable_id: targetId,
        type,
        message: trimmed,
      });
      notify.success('تم إرسال البلاغ بنجاح، شكراً لمساهمتك.');
      setMessage('');
      setType('content_issue');
      onOpenChange(false);
      onSubmitted?.();
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      }
      notify.error(apiErrorMessage(err, 'تعذّر إرسال البلاغ'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={resetAndClose}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-5 w-5 text-warning" aria-hidden="true" />
            {targetType === 'recipe_list' ? 'الإبلاغ عن قائمة وصفات' : 'الإبلاغ عن وصفة'}
          </DialogTitle>
          <DialogDescription>
            {targetName
              ? `أرسل ملاحظة أو بلاغاً بخصوص «${targetName}» ليراجعه فريق التحرير.`
              : 'أرسل ملاحظتك أو بلاغك ليقوم فريق التحرير بمراجعته.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <span className="block text-sm font-medium text-foreground">نوع البلاغ</span>
            <div role="group" aria-label="نوع البلاغ" className="flex flex-wrap gap-2">
              {REPORT_TYPES.map((option) => (
                <FilterChip
                  key={option}
                  active={type === option}
                  onClick={() => setType(option)}
                  className="h-8 rounded-full px-3 text-xs font-medium"
                >
                  {REPORT_TYPE_LABELS[option]}
                </FilterChip>
              ))}
            </div>
            <FieldError id={`${formId}-type-error`} message={errors.type} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-message`}>التفاصيل *</Label>
            <Textarea
              id={`${formId}-message`}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="اكتب المشكلة أو الملاحظة بوضوح..."
              required
              {...fieldA11y(`${formId}-message-error`, errors.message)}
            />
            <FieldError id={`${formId}-message-error`} message={errors.message} />
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={submitting} aria-busy={submitting} className="gap-2">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              إرسال البلاغ
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => resetAndClose(false)}
              disabled={submitting}
            >
              إلغاء
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
