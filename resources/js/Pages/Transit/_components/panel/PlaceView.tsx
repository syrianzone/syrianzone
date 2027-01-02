import { ExternalLink } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { useCity } from '../../_lib/city'
import { linesText } from '../../_lib/words'
import { useTransitStore } from '../../_store/useTransitStore'
import { LineRow } from './LinesView'
import { Empty, ViewHeader } from './parts'

export function PlaceView({ id }: { id: string }) {
  const { city, places, routes, loading } = useCity()
  const { open, setEnd } = useTransitStore()
  // A link may name any stop of the place, not only the one it is known by.
  const place = places.find((p) => p.id === id || p.stopIds.includes(id))
  const back = () => open({ kind: 'lines' })

  if (!place) {
    return (
      <>
        <ViewHeader title={loading ? 'جاري التحميل…' : 'الموقف غير موجود'} onBack={back} />
        {!loading && <Empty>ربما أُزيل هذا الموقف أو تغيّر رابطه.</Empty>}
      </>
    )
  }

  const serving = routes.filter((route) => place.routeIds.includes(route.id))
  const end = { coordinates: place.coordinates, label: place.nameAr }
  const [lng, lat] = place.coordinates

  return (
    <>
      <ViewHeader title={place.nameAr} note={serving.length > 1 ? `موقف تبديل · ${linesText(serving.length)}` : linesText(serving.length)} onBack={back} />
      <div className="grid grid-cols-2 gap-2 px-4 pb-4">
        <Button type="button" onClick={() => setEnd('to', end)}>
          رحلة إلى هنا
        </Button>
        <Button type="button" variant="outline" onClick={() => setEnd('from', end)}>
          رحلة من هنا
        </Button>
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {serving.map((route) => (
          <LineRow key={route.id} route={route} cityId={city.id} />
        ))}
      </ul>
      <a
        href={`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${lat},${lng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 items-center gap-2 px-4 py-3 text-sm font-medium text-primary hover:underline"
      >
        <ExternalLink aria-hidden="true" className="size-4" />
        الطريق سيراً في خرائط Google
      </a>
    </>
  )
}
