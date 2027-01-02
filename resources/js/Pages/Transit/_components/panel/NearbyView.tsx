import { useMemo } from 'react'
import { LocateFixed } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { useCity } from '../../_lib/city'
import { getRouteColor } from '../../_lib/mapColors'
import { metersBetween } from '../../_lib/metric'
import { distanceText, linesText } from '../../_lib/words'
import { useTransitStore } from '../../_store/useTransitStore'
import { Empty, ViewHeader } from './parts'

const REACH_M = 1000
const LIMIT = 15

/** Lines and stops around the visitor, from the data on the page: it works offline. */
export function NearbyView() {
  const { location, places, network, routes, loading } = useCity()
  const open = useTransitStore((s) => s.open)
  const { point, status, request } = location

  const near = useMemo(() => {
    if (!point) return null
    const lines = new Map<string, number>()
    network?.lines.forEach((line) => {
      for (let i = line.start; i <= line.end; i++) {
        const meters = metersBetween(point, network.points[i])
        if (meters <= REACH_M && meters < (lines.get(line.route.id) ?? Infinity)) lines.set(line.route.id, meters)
      }
    })
    return {
      lines: [...lines].sort((a, b) => a[1] - b[1]).slice(0, LIMIT),
      places: places
        .map((place) => ({ place, meters: metersBetween(point, place.coordinates) }))
        .filter(({ meters }) => meters <= REACH_M)
        .sort((a, b) => a.meters - b.meters)
        .slice(0, LIMIT),
    }
  }, [point, places, network])

  return (
    <>
      <ViewHeader title="قريب مني" note={near ? `ضمن ${distanceText(REACH_M)} من موقعك` : undefined} onBack={() => open({ kind: 'lines' })} />
      {!near && (
        <div className="space-y-3 px-4 py-6 text-center text-sm text-muted-foreground">
          <p>
            {status === 'denied'
              ? 'الوصول إلى موقعك مرفوض. اسمح به من إعدادات المتصفح ثم أعد المحاولة.'
              : 'حدّد موقعك لنعرض أقرب الخطوط والمواقف إليك. يبقى موقعك على جهازك.'}
          </p>
          <Button type="button" onClick={() => void request()} disabled={status === 'loading'}>
            <LocateFixed aria-hidden="true" />
            {status === 'loading' ? 'جاري تحديد موقعك…' : 'حدّد موقعي'}
          </Button>
        </div>
      )}
      {near && near.lines.length === 0 && near.places.length === 0 && !loading && <Empty>لا خطوط ولا مواقف قريبة من موقعك في هذه الخريطة.</Empty>}

      {near && near.lines.length > 0 && (
        <section className="border-t border-border" aria-label="خطوط قريبة">
          <h3 className="px-4 pb-1 pt-4 text-xs font-bold text-muted-foreground">خطوط تمر قربك</h3>
          <ul className="divide-y divide-border">
            {near.lines.map(([id, meters]) => {
              const route = routes.find((r) => r.id === id)
              return route ? (
                <li key={id}>
                  <NearRow title={route.nameAr} meters={meters} color={getRouteColor(route.colorIndex)} onOpen={() => open({ kind: 'line', id })} />
                </li>
              ) : null
            })}
          </ul>
        </section>
      )}
      {near && near.places.length > 0 && (
        <section className="border-t border-border" aria-label="مواقف قريبة">
          <h3 className="px-4 pb-1 pt-4 text-xs font-bold text-muted-foreground">مواقف قريبة</h3>
          <ul className="divide-y divide-border">
            {near.places.map(({ place, meters }) => (
              <li key={place.id}>
                <NearRow title={place.nameAr} note={linesText(place.routeIds.length)} meters={meters} onOpen={() => open({ kind: 'place', id: place.id })} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function NearRow({ title, note, meters, color, onOpen }: { title: string; note?: string; meters: number; color?: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-11 w-full items-stretch gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {color && <span aria-hidden="true" className="w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-bold leading-snug text-foreground">{title}</span>
        {note && <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>}
      </span>
      <span className="shrink-0 self-center text-xs tabular-nums text-muted-foreground">{distanceText(meters)}</span>
    </button>
  )
}
