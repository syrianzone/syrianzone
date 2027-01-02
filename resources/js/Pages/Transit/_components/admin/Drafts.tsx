import { useState } from 'react'
import { Link, router } from '@inertiajs/react'
import { CheckCircle2, Pencil, XCircle } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { FilterChip } from '@/Components/ui/filter-chip'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select'
import { transitAdminApi } from '@/Domain/transit/api'
import type { DraftStatus } from '@/Domain/transit/types'
import { normalizeFeatureCollection } from '@/Components/map/geo'
import { notify } from '@/Lib/notify'
import { formatNumber } from '@/Lib/number'
import { formatGregorianSyrianShort } from '@/Lib/syrian-date'
import type { AdminActions } from '../../_hooks/useTransitAdmin'
import { fareText, stopsText } from '../../_lib/words'
import type { Draft } from '../../_types/admin'
import LineColorPicker from '../LineColorPicker'
import { Empty, LineMark, ViewHeader } from '../panel/parts'
import { RejectDialog } from './dialogs'
import { Facts, Row } from './parts'

const STATUS: Record<DraftStatus, string> = { pending: 'قيد الانتظار', approved: 'مقبول', rejected: 'مرفوض' }
const FILTERS = ['all', 'pending', 'approved', 'rejected'] as const

export interface DraftFilter {
  status: (typeof FILTERS)[number]
  city: string
}

const stopCount = (draft: Draft) => normalizeFeatureCollection(draft.geojson).features.filter((feature) => feature.geometry.type === 'Point').length

function matching(drafts: Draft[], filter: DraftFilter): Draft[] {
  return drafts
    .filter((draft) => (filter.status === 'all' || draft.status === filter.status) && (filter.city === 'all' || draft.city_id === filter.city))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

/** The draft to open after this one is decided: the next one down, else the first still waiting. */
export function nextPending(drafts: Draft[], filter: DraftFilter, decided: number): Draft | null {
  const queue = matching(drafts, filter)
  const after = queue.slice(queue.findIndex((draft) => draft.id === decided) + 1)
  return after.find((draft) => draft.status === 'pending') ?? queue.find((draft) => draft.status === 'pending' && draft.id !== decided) ?? null
}

interface DraftListProps {
  drafts: Draft[]
  loading: boolean
  failed: boolean
  filter: DraftFilter
  onFilter: (filter: DraftFilter) => void
  onOpen: (draft: Draft) => void
}

export function DraftList({ drafts, loading, failed, filter, onFilter, onOpen }: DraftListProps) {
  const rows = matching(drafts, filter)
  const cities = [...new Map(drafts.map((draft) => [draft.city_id, draft.city?.name_ar ?? draft.city_id]))]

  return (
    <>
      <div className="space-y-3 border-b border-border p-4">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((status) => (
            <FilterChip key={status} active={filter.status === status} onClick={() => onFilter({ ...filter, status })}>
              {status === 'all' ? 'الكل' : `${STATUS[status]} ${formatNumber(drafts.filter((draft) => draft.status === status).length)}`}
            </FilterChip>
          ))}
        </div>
        {cities.length > 1 && (
          <Select value={filter.city} onValueChange={(city) => onFilter({ ...filter, city })}>
            <SelectTrigger aria-label="المدينة"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المدن</SelectItem>
              {cities.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
      {loading ? (
        <Empty>جاري التحميل…</Empty>
      ) : failed ? (
        <Empty>تعذر تحميل المسودات. حدّث الصفحة للمحاولة من جديد.</Empty>
      ) : rows.length === 0 ? (
        <Empty>لا مسودات بهذه التصفية</Empty>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((draft) => (
            <Row
              key={draft.id}
              title={draft.name_ar}
              colorIndex={draft.color_index}
              status={STATUS[draft.status]}
              strong={draft.status === 'pending'}
              facts={[
                draft.route_id && 'تعديل على خط منشور',
                draft.city?.name_ar ?? draft.city_id,
                draft.user?.name ?? 'بلا اسم',
                stopsText(stopCount(draft)),
                formatGregorianSyrianShort(draft.created_at),
              ]}
              note={draft.status === 'rejected' ? draft.rejection_reason : null}
              onOpen={() => onOpen(draft)}
            />
          ))}
        </ul>
      )}
    </>
  )
}

interface DraftViewProps {
  draft: Draft
  color: number
  onColor: (index: number) => void
  can: { approve: boolean; reject: boolean; edit: boolean }
  actions: AdminActions
  onBack: () => void
  onDecided: (draft: Draft) => void
}

export function DraftView({ draft, color, onColor, can, actions, onBack, onDecided }: DraftViewProps) {
  const { busy, run } = actions
  const [rejecting, setRejecting] = useState(false)
  const pending = draft.status === 'pending'

  const approve = async () => {
    const done = await run(
      () => transitAdminApi.approveDraft(draft.id, color),
      ({ route }) =>
        notify.success('نُشر الخط على الخريطة', route && { duration: 8000, action: { label: 'اعرضه', onClick: () => router.visit(`/transit/city/${route.city_id}?route=${route.id}`) } }),
    )
    if (done) onDecided(draft)
  }

  return (
    <>
      <ViewHeader title={draft.name_ar} note={draft.name_en && <span dir="ltr">{draft.name_en}</span>} mark={<LineMark route={{ colorIndex: color }} />} onBack={onBack} />
      <Facts
        rows={[
          ['المدينة', draft.city?.name_ar ?? draft.city_id],
          ['المساهم', draft.user?.name ?? 'بلا اسم'],
          ['الأجرة', fareText(draft.price) ?? 'غير محددة'],
          ['المواقف', stopsText(stopCount(draft))],
          ...(draft.route_id ? [['يعدّل خط', draft.linked_route?.name_ar ?? draft.route_id] as [string, string]] : []),
        ]}
      />
      {draft.notes && <p className="whitespace-pre-line border-t border-border p-4 text-sm text-foreground">{draft.notes}</p>}

      <div className="space-y-4 border-t border-border p-4">
        {pending && can.approve && <LineColorPicker value={color} onChange={onColor} disabled={busy} />}
        {pending && (can.approve || can.reject) ? (
          <div className="flex gap-2">
            {can.approve && (
              <Button className="flex-1" disabled={busy} onClick={approve}>
                <CheckCircle2 aria-hidden="true" />
                {draft.route_id ? 'اقبل التعديل' : 'اقبل وانشر'}
              </Button>
            )}
            {can.reject && (
              <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setRejecting(true)}>
                <XCircle aria-hidden="true" />
                ارفض
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {pending ? 'لا تملك صلاحية مراجعة مسودات هذه المحافظة.' : draft.status === 'approved' ? 'قُبلت هذه المسودة ونُشرت.' : `رُفضت هذه المسودة${draft.rejection_reason ? `: ${draft.rejection_reason}` : '.'}`}
          </p>
        )}
        {can.edit && (
          <Button variant="outline" className="w-full" asChild>
            <Link href={`/transit/studio?edit=${draft.id}`}>
              <Pencil aria-hidden="true" />
              عدّل في الاستوديو
            </Link>
          </Button>
        )}
      </div>

      {rejecting && (
        <RejectDialog
          busy={busy}
          onClose={() => setRejecting(false)}
          onReject={async (reason) => {
            if (!(await run(() => transitAdminApi.rejectDraft(draft.id, reason), 'رُفضت المسودة'))) return
            setRejecting(false)
            onDecided(draft)
          }}
        />
      )}
    </>
  )
}
