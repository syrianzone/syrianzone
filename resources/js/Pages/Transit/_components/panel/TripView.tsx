import { ArrowDownUp, Footprints, TriangleAlert } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { cn } from '@/Lib/utils'
import { useCity } from '../../_lib/city'
import { getRouteColor } from '../../_lib/mapColors'
import type { RideLeg, Trip } from '../../_lib/planner'
import { distanceText, fareText, ridesText } from '../../_lib/words'
import { useTransitStore, type End } from '../../_store/useTransitStore'
import { Empty, LineMark, ViewHeader } from './parts'
import { PlaceSearch, type Found } from './PlaceSearch'

const CHECK = 'تحقق من الاتجاه'

export function TripView() {
  const { location, trips, trip, loading } = useCity()
  const { from, to, picking, open, setEnd, swapEnds, pick, chooseTrip } = useTransitStore()

  const found = (end: End) => (result: Found) => {
    if (result.kind === 'map') pick(end)
    if (result.kind === 'place') setEnd(end, { coordinates: result.place.coordinates, label: result.place.nameAr })
    if (result.kind === 'spot') setEnd(end, { coordinates: result.coordinates, label: result.label })
    if (result.kind === 'me') {
      void (location.point ? Promise.resolve(location.point) : location.request()).then((point) => {
        if (point) setEnd(end, { coordinates: point, label: 'موقعي الحالي', mine: true })
      })
    }
  }

  return (
    <>
      <ViewHeader title="خطّط رحلة" onBack={() => open({ kind: 'lines' })} />
      <div className="flex items-center gap-2 px-4 pb-4">
        <div className="min-w-0 flex-1 space-y-2">
          <PlaceSearch ends label="نقطة الانطلاق" placeholder="من أين؟" value={from?.label} onFound={found('from')} />
          <PlaceSearch ends label="الوجهة" placeholder="إلى أين؟" value={to?.label} onFound={found('to')} />
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={swapEnds} disabled={!from && !to} aria-label="بدّل بين الانطلاق والوجهة">
          <ArrowDownUp aria-hidden="true" />
        </Button>
      </div>

      <div aria-live="polite">
        {picking && (
          <div className="flex items-center justify-between gap-3 border-t border-border bg-muted px-4 py-3 text-sm text-foreground">
            <span>اضغط على الخريطة لتحديد {picking === 'from' ? 'نقطة الانطلاق' : 'الوجهة'}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => pick(null)}>
              إلغاء
            </Button>
          </div>
        )}
        {from && to && loading && <Empty>جاري تحميل الخطوط…</Empty>}
        {trips?.length === 0 && <Empty>لم نجد خطاً منشوراً يصل بين النقطتين. جرّب نقطة أقرب إلى شارع رئيسي.</Empty>}
      </div>

      {trips && trips.length > 0 && (
        <ul className="divide-y divide-border border-y border-border" aria-label="خيارات الرحلة">
          {trips.map((option) => (
            <li key={option.id}>
              <Option trip={option} chosen={option.id === trip?.id} onChoose={() => chooseTrip(option.id)} />
              {option.id === trip?.id && <Steps trip={option} from={from?.label ?? ''} to={to?.label ?? ''} />}
            </li>
          ))}
        </ul>
      )}
      {trips && trips.length > 0 && (
        <p className="p-4 text-xs leading-relaxed text-muted-foreground">
          المسارات من مساهمات الأهالي، ومسافات المشي بخط مستقيم. لا مواعيد ثابتة للسرافيس، فلا نعرض وقتاً للوصول.
        </p>
      )}
    </>
  )
}

function Option({ trip, chosen, onChoose }: { trip: Trip; chosen: boolean; onChoose: () => void }) {
  const rides = trip.legs.filter((leg): leg is RideLeg => leg.kind === 'ride')
  const facts = [fareText(trip.fare) ?? (trip.rides > 0 ? 'الأجرة الكلية غير مؤكدة' : null), `مشي ${distanceText(trip.walkMeters)}`].filter(Boolean)

  return (
    <button
      type="button"
      aria-expanded={chosen}
      onClick={onChoose}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        chosen ? 'bg-muted' : 'hover:bg-muted/50',
      )}
    >
      <span className="flex shrink-0 items-center gap-1">
        {rides.length === 0 ? <Footprints aria-hidden="true" className="size-6 text-muted-foreground" /> : rides.map((leg, i) => <LineMark key={i} route={leg.route} className="size-6" />)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-foreground">{ridesText(trip.rides)}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{facts.join(' · ')}</span>
        {trip.checkDirection && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-foreground">
            <TriangleAlert aria-hidden="true" className="size-3.5" />
            {CHECK}
          </span>
        )}
      </span>
    </button>
  )
}

function Steps({ trip, from, to }: { trip: Trip; from: string; to: string }) {
  const open = useTransitStore((s) => s.open)
  return (
    <ol className="space-y-4 px-4 py-4">
      {trip.legs.map((leg, i) => {
        const last = i === trip.legs.length - 1
        if (leg.kind === 'walk') {
          const next = trip.legs[i + 1]
          const where = last ? to : next?.kind === 'ride' ? (next.boardPlace?.nameAr ?? 'مسار الخط') : ''
          return (
            <li key={i} className="flex gap-3 text-sm">
              <Footprints aria-hidden="true" className="mx-1 mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <p className="min-w-0 flex-1 text-foreground">
                امشِ نحو {distanceText(leg.meters)} {i === 0 && from ? `من ${from} ` : ''}إلى {where}
              </p>
            </li>
          )
        }
        return (
          <li key={i} className="flex gap-3 text-sm">
            <LineMark route={leg.route} />
            <div className="min-w-0 flex-1 border-s-4 ps-3" style={{ borderColor: getRouteColor(leg.route.colorIndex) }}>
              <button type="button" onClick={() => open({ kind: 'line', id: leg.route.id })} className="break-words text-start font-bold leading-snug text-foreground hover:underline">
                {leg.route.nameAr}
              </button>
              <p className="mt-1 text-muted-foreground">
                اصعد {leg.boardPlace ? `عند ${leg.boardPlace.nameAr}` : 'من أي نقطة على المسار'}، وانزل {leg.alightPlace ? `عند ${leg.alightPlace.nameAr}` : 'حيث تشير الخريطة'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{[distanceText(leg.meters), fareText(leg.route.priceNew) ?? 'أجرة غير مسجلة'].join(' · ')}</p>
              {leg.checkDirection && (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-foreground">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                  {CHECK}: رُسم هذا الخط بالاتجاه المعاكس. اسأل السائق قبل الصعود.
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
