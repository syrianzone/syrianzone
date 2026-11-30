import type React from 'react';
import { HardDrive } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { confirmDialog } from '@/Lib/confirm';
import { formatBytes } from '@/Domain/quran/radioUsage';
import { clearAllUsage, useUsageStore } from '@/Domain/quran/usageStore';
import { formatDuration } from '@/Lib/format';

interface Props {
  /**
   * Inside a dialog that already carries the title: drop the card frame and
   * the heading (no box in a box, no repeated title); the clear action moves
   * to the footer.
   */
  bare?: boolean;
}

/** Listening data-usage readout, shared by the radio tab and the reader. */
export default function QuranUsageCard({ bare = false }: Props) {
  const perHour = useUsageStore((s) => s.perHour);
  const session = useUsageStore((s) => s.session);
  const device = useUsageStore((s) => s.device);
  const account = useUsageStore((s) => s.account);
  const isLoggedIn = useUsageStore((s) => s.isLoggedIn);

  const clearUsage = async () => {
    const confirmed = await confirmDialog({
      title: 'مسح سجل استهلاك البيانات؟',
      description: isLoggedIn
        ? 'سيُمسح سجل هذا الجهاز وهذا الحساب نهائياً ولا يمكن التراجع.'
        : 'سيُمسح سجل هذا الجهاز نهائياً ولا يمكن التراجع.',
      confirmText: 'مسح',
      destructive: true,
    });
    if (!confirmed) return;
    await clearAllUsage();
  };

  const clearButton = (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => void clearUsage()}
      className="h-8 shrink-0 px-2 text-xs text-muted-foreground hover:text-destructive"
    >
      مسح السجل
    </Button>
  );

  // Figures: tabular digits keep the columns aligned; not font-mono, which
  // sets the Arabic unit (ميغابايت) one letter per fixed cell.
  const figure = 'whitespace-nowrap tabular-nums';
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3">
      <dt className="whitespace-nowrap text-muted-foreground">{label}</dt>
      <dd className={figure}>{value}</dd>
    </div>
  );
  const total = (t: { bytes: number; seconds: number }) => (
    <>
      {formatBytes(t.bytes)}
      <span className="mx-1.5 text-muted-foreground/60">·</span>
      <span dir="ltr">{formatDuration(t.seconds * 1000)}</span>
    </>
  );

  const body = (
    <>
      <dl className={bare ? 'space-y-2.5 text-sm' : 'space-y-1.5 text-xs'}>
        {row('الاستهلاك المتوقع', <span className="font-medium">{formatBytes(perHour)} / ساعة</span>)}
        {row('هذه الجلسة', total(session))}
        {row('هذا الجهاز', total(device))}
        {account && row('حسابك (كل الأجهزة)', total(account))}
      </dl>

      <div className={bare ? 'flex items-end justify-between gap-3 border-t border-border/60 pt-3' : undefined}>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          محسوب من معدّل التلاوة — القياس الفعلي غير متاح من المتصفح.
          {isLoggedIn ? ' حسابك محفوظ على الخادم.' : ' السجل محفوظ على هذا الجهاز فقط لأنك غير مسجّل.'}
        </p>
        {bare && clearButton}
      </div>
    </>
  );

  if (bare) return <div className="space-y-4">{body}</div>;

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <HardDrive className="h-4 w-4 text-primary" />
            استهلاك البيانات
          </p>
          {clearButton}
        </div>
        {body}
      </CardContent>
    </Card>
  );
}
