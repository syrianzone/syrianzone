import type { ActivityLog } from '../../_types/admin'
import { Empty } from '../panel/parts'

const ACTIONS: Record<string, string> = {
  approved: 'قبول ونشر',
  rejected: 'رفض مسودة',
  disapproved: 'تعطيل خط',
  restored: 'تفعيل خط',
  hidden: 'إخفاء خط',
  admin_updated: 'تعديل بيانات',
  imported: 'استيراد خريطة',
  combined: 'دمج خطين',
  split: 'تقسيم خط',
  moved: 'نقل لمدينة',
  created: 'إنشاء',
  updated: 'تحديث',
  updated_via_draft: 'تعديل بمسودة',
  unpublished_for_edit: 'سحب للمراجعة',
  restored_after_reject: 'إعادة نشر',
  deleted: 'حذف خط',
}

export function Logs({ logs, loading, failed }: { logs: ActivityLog[]; loading: boolean; failed: boolean }) {
  if (loading) return <Empty>جاري التحميل…</Empty>
  if (failed) return <Empty>تعذر تحميل السجل. حدّث الصفحة للمحاولة من جديد.</Empty>
  if (logs.length === 0) return <Empty>لا عمليات في السجل بعد</Empty>

  return (
    <ol className="divide-y divide-border">
      {logs.map((log) => (
        <li key={log.id} className="px-4 py-3">
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-bold text-foreground">{ACTIONS[log.action] ?? log.action}</span>
            <time dateTime={log.created_at} className="shrink-0 text-xs text-muted-foreground">
              {new Date(log.created_at).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}
            </time>
          </p>
          <p className="mt-1 text-sm text-foreground">{log.description}</p>
          <p className="mt-1 text-xs text-muted-foreground">{log.user?.name ?? 'بلا اسم'}</p>
        </li>
      ))}
    </ol>
  )
}
