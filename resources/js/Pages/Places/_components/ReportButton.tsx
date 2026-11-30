import { useEffect, useState } from 'react';
import { Flag, Loader2 } from 'lucide-react';
import { useAuth } from '@/Contexts/AuthContext';
import { appendQueryParams, consumeQueryParams } from '@/Lib/authRedirect';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { notify } from '@/Lib/notify';
import { api } from '@/Domain/places/api';
import { apiErrorMessage } from '@/Lib/api';
import { REPORT_REASONS } from '@/Domain/places/reports';
import type { PlaceReportReason } from '@/Domain/places/types';
import { SubmissionSignInPrompt } from '@/Components/auth/SubmissionSignInPrompt';

export function ReportButton(props: { placeId: number; muted?: boolean; className?: string }) {
  const { placeId, muted = false, className } = props;
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<PlaceReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const { report_place } = consumeQueryParams(['report_place']);
    if (report_place === String(placeId)) {
      setOpen(true);
    }
  }, [placeId]);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setReason(null);
      setDetails('');
      setError(null);
      setSubmitting(false);
    }
    setOpen(next);
  };

  const submit = async () => {
    if (!reason || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.report(placeId, reason, details.trim() || undefined);
      setOpen(false);
      notify.success(res.message);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setSubmitting(false);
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
        <Flag className={muted ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
        <span>{muted ? 'إبلاغ عن المكان' : 'إبلاغ'}</span>
      </Button>
      <DialogContent dir="rtl" className="text-start">
        <DialogHeader className="text-start">
          <DialogTitle>الإبلاغ عن مكان</DialogTitle>
          <DialogDescription>يراجع فريق الإشراف البلاغ ويخفي المكان إن خالف الشروط.</DialogDescription>
        </DialogHeader>
        {!user ? (
          <SubmissionSignInPrompt
            message="سجّل الدخول للإبلاغ عن هذا المكان حتى يراجعه فريق الإشراف."
            redirectPath={appendQueryParams(undefined, {
              place: String(placeId),
              report_place: String(placeId),
            })}
            onCancel={() => setOpen(false)}
          />
        ) : (
          <div className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="report-reason">سبب البلاغ</Label>
              <Select value={reason ?? undefined} onValueChange={(v) => setReason(v as PlaceReportReason)}>
                <SelectTrigger id="report-reason">
                  <SelectValue placeholder="اختر السبب" />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_REASONS.map((r) => (
                    <SelectItem key={r.key} value={r.key}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-details">تفاصيل (اختياري)</Label>
              <Textarea
                id="report-details"
                value={details}
                maxLength={1000}
                rows={3}
                onChange={(e) => setDetails(e.target.value)}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                إلغاء
              </Button>
              <Button type="button" disabled={!reason || submitting} onClick={submit}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                إرسال البلاغ
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
