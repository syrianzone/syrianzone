import { useState } from 'react'
import { Link } from '@inertiajs/react'
import { CheckCircle2, EyeOff, GitBranch, GitMerge, MoveRight, Pencil, Trash2, XCircle } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { FilterChip } from '@/Components/ui/filter-chip'
import { Input } from '@/Components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select'
import type { TransitCity } from '@/Domain/transit/types'
import { normalizeArabic } from '@/Lib/arabic'
import { confirmDialog } from '@/Lib/confirm'
import type { AdminActions } from '../../_hooks/useTransitAdmin'
import { transitApi } from '../../_lib/api'
import { fareText, stopsText } from '../../_lib/words'
import type { PublishedRoute, RouteStatus } from '../../_types/admin'
import { Empty, LineMark, ViewHeader } from '../panel/parts'
import { CombineDialog, EditDialog, MoveDialog, SplitDialog } from './dialogs'
import { Facts, Row } from './parts'

const STATUS: Record<RouteStatus, string> = { published: 'منشور', disapproved: 'معطل', hidden: 'مخفي' }
const FILTERS = ['all', 'published', 'disapproved', 'hidden'] as const

interface RouteListProps {
  routes: PublishedRoute[]
  cities: TransitCity[]
  loading: boolean
  failed: boolean
  canEdit: boolean
  actions: AdminActions
  onOpen: (route: PublishedRoute) => void
}

export function RouteList({ routes, cities, loading, failed, canEdit, actions, onOpen }: RouteListProps) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('all')
  const [city, setCity] = useState('all')
  const [combining, setCombining] = useState(false)
  const words = normalizeArabic(query)
  const rows = routes.filter(
    (route) =>
      (status === 'all' || route.status === status) &&
      (city === 'all' || route.city_id === city) &&
      (!words || normalizeArabic(`${route.name_ar} ${route.name_en ?? ''}`).includes(words)),
  )

  return (
    <>
      <div className="space-y-3 border-b border-border p-4">
        <Input type="search" aria-label="ابحث باسم الخط" placeholder="اسم الخط" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((value) => (
            <FilterChip key={value} active={status === value} onClick={() => setStatus(value)}>
              {value === 'all' ? 'الكل' : STATUS[value]}
            </FilterChip>
          ))}
        </div>
        <div className="flex gap-2">
          <Select value={city} onValueChange={setCity}>
            <SelectTrigger aria-label="المدينة" className="flex-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المدن</SelectItem>
              {cities.map((row) => <SelectItem key={row.id} value={row.id}>{row.nameAr}</SelectItem>)}
            </SelectContent>
          </Select>
          {canEdit && (
            <Button type="button" variant="outline" onClick={() => setCombining(true)}>
              <GitMerge aria-hidden="true" />
              ادمج خطين
            </Button>
          )}
        </div>
      </div>
      {loading ? (
        <Empty>جاري التحميل…</Empty>
      ) : failed ? (
        <Empty>تعذر تحميل الخطوط. حدّث الصفحة للمحاولة من جديد.</Empty>
      ) : rows.length === 0 ? (
        <Empty>لا خطوط بهذه التصفية</Empty>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((route) => (
            <Row
              key={route.id}
              title={route.name_ar}
              colorIndex={route.color_index ?? 0}
              status={STATUS[route.status]}
              strong={route.status !== 'published'}
              facts={[route.city?.name_ar ?? route.city_id, stopsText(route.stops_count), fareText(route.price_new)]}
              onOpen={() => onOpen(route)}
            />
          ))}
        </ul>
      )}
      {combining && <CombineDialog cities={cities} routes={routes} actions={actions} onClose={() => setCombining(false)} />}
    </>
  )
}

interface RouteViewProps {
  route: PublishedRoute
  cities: TransitCity[]
  canEdit: boolean
  canDelete: boolean
  actions: AdminActions
  onBack: () => void
}

export function RouteView({ route, cities, canEdit, canDelete, actions, onBack }: RouteViewProps) {
  const { busy, run } = actions
  const [dialog, setDialog] = useState<'edit' | 'split' | 'move' | null>(null)
  const close = () => setDialog(null)
  const setStatus = (status: RouteStatus, done: string) => run(() => transitApi.updateRouteStatus(route.id, status), done)

  const remove = async () => {
    const ok = await confirmDialog({
      title: `حذف ${route.name_ar}؟`,
      description: 'يُحذف الخط ومساره ومواقفه التي لا يستخدمها خط آخر. لا يمكن التراجع عن ذلك.',
      confirmText: 'احذف الخط',
      destructive: true,
    })
    if (ok && (await run(() => transitApi.deleteRoute(route.id), 'حُذف الخط'))) onBack()
  }

  return (
    <>
      <ViewHeader title={route.name_ar} note={route.name_en && <span dir="ltr">{route.name_en}</span>} mark={<LineMark route={{ colorIndex: route.color_index ?? 0 }} />} onBack={onBack} />
      <Facts
        rows={[
          ['المدينة', route.city?.name_ar ?? route.city_id],
          ['الحالة', STATUS[route.status]],
          ['الأجرة', fareText(route.price_new) ?? 'غير محددة'],
          ['المواقف', stopsText(route.stops_count)],
        ]}
      />
      {canEdit && (
        <div className="grid grid-cols-2 gap-2 border-t border-border p-4">
          <Button asChild className="col-span-2">
            <Link href={`/transit/studio?edit=${route.id}`}>
              <Pencil aria-hidden="true" />
              عدّل المسار في الاستوديو
            </Link>
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setDialog('edit')}>
            <Pencil aria-hidden="true" />
            الاسم والأجرة واللون
          </Button>
          {route.status === 'published' ? (
            <Button variant="outline" disabled={busy} onClick={() => setStatus('disapproved', 'عُطّل الخط')}>
              <XCircle aria-hidden="true" />
              عطّل
            </Button>
          ) : (
            <Button variant="outline" disabled={busy} onClick={() => setStatus('published', 'نُشر الخط')}>
              <CheckCircle2 aria-hidden="true" />
              انشر
            </Button>
          )}
          {route.status !== 'hidden' && (
            <Button variant="outline" disabled={busy} onClick={() => setStatus('hidden', 'أُخفي الخط')}>
              <EyeOff aria-hidden="true" />
              أخفِ
            </Button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => setDialog('split')}>
            <GitBranch aria-hidden="true" />
            قسّم
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setDialog('move')}>
            <MoveRight aria-hidden="true" className="rtl:-scale-x-100" />
            انقل لمدينة
          </Button>
        </div>
      )}
      {canDelete && (
        <div className="border-t border-border p-4">
          <Button variant="ghost" className="w-full text-destructive" disabled={busy} onClick={remove}>
            <Trash2 aria-hidden="true" />
            احذف الخط
          </Button>
        </div>
      )}

      {dialog === 'edit' && <EditDialog route={route} actions={actions} onClose={close} />}
      {dialog === 'split' && <SplitDialog route={route} actions={actions} onClose={close} onDone={onBack} />}
      {dialog === 'move' && <MoveDialog route={route} cities={cities} actions={actions} onClose={close} onDone={onBack} />}
    </>
  )
}
