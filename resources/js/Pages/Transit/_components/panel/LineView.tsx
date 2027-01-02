import { useMemo, useState } from 'react'
import { Link } from '@inertiajs/react'
import { PencilLine } from 'lucide-react'
import { SubmissionSignInPrompt } from '@/Components/auth/SubmissionSignInPrompt'
import { Button } from '@/Components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/Components/ui/dialog'
import { useAuth } from '@/Contexts/AuthContext'
import { useCity } from '../../_lib/city'
import { getRouteColor } from '../../_lib/mapColors'
import { placesAlong } from '../../_lib/order'
import { lineDirection } from '../../_lib/planner'
import { fareText, linesText, stopsText } from '../../_lib/words'
import { useTransitStore } from '../../_store/useTransitStore'
import { Empty, LineMark, ViewHeader } from './parts'

export function LineView({ id }: { id: string }) {
  const { city, routes, lines, places, loading } = useCity()
  const open = useTransitStore((s) => s.open)
  const { user } = useAuth()
  const [asking, setAsking] = useState(false)

  const feature = lines.features.find((f) => f.properties.id === id)
  const route = routes.find((r) => r.id === id) ?? feature?.properties
  const stops = useMemo(
    () => placesAlong(feature?.geometry ?? null, places.filter((place) => place.routeIds.includes(id))),
    [feature, places, id],
  )
  const back = () => open({ kind: 'lines' })

  if (!route) {
    return (
      <>
        <ViewHeader title="الخط غير موجود" onBack={back} />
        <Empty>ربما أُزيل هذا الخط أو تغيّر رابطه.</Empty>
      </>
    )
  }

  const studio = `/transit/studio?city=${encodeURIComponent(route.cityId ?? city.id)}&edit=${encodeURIComponent(route.id)}`
  const color = getRouteColor(route.colorIndex)

  return (
    <>
      <ViewHeader title={route.nameAr} note={route.nameEn && route.nameEn !== route.nameAr ? <span dir="auto">{route.nameEn}</span> : undefined} mark={<LineMark route={route} />} onBack={back} />

      <dl className="grid grid-cols-3 divide-x divide-border border-y border-border text-center">
        {[
          ['الأجرة', fareText(route.priceNew) ?? 'غير مسجلة'],
          ['المواقف', loading ? '…' : stopsText(stops.length)],
          ['الاتجاه', lineDirection(route.nameAr) === 'one-way' ? 'باتجاه واحد' : 'غير محدد'],
        ].map(([term, value]) => (
          <div key={term} className="px-2 py-3">
            <dt className="text-xs text-muted-foreground">{term}</dt>
            <dd className="mt-0.5 text-sm font-bold text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      {stops.length > 0 ? (
        <ol className="py-2">
          {stops.map((place, i) => (
            <li key={place.id} className="relative">
              <span
                aria-hidden="true"
                className="absolute start-[1.4375rem] w-1"
                style={{ backgroundColor: color, top: i === 0 ? '50%' : 0, bottom: i === stops.length - 1 ? '50%' : 0 }}
              />
              <button
                type="button"
                onClick={() => open({ kind: 'place', id: place.id })}
                className="relative flex min-h-11 w-full items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="ms-0.5 size-4 shrink-0 rounded-full border-[3px] border-foreground bg-card" />
                <span className="min-w-0 flex-1 break-words text-sm text-foreground">{place.nameAr}</span>
                {place.routeIds.length > 1 && <span className="shrink-0 text-xs text-muted-foreground">تبديل مع {linesText(place.routeIds.length - 1)}</span>}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        !loading && <Empty>لا مواقف مسجلة لهذا الخط. يمكنك الصعود على امتداد مساره المرسوم على الخريطة.</Empty>
      )}

      <div className="border-t border-border p-4">
        {user ? (
          <Button asChild variant="outline" className="w-full">
            <Link href={studio}>
              <PencilLine aria-hidden="true" />
              اقترح تعديلاً
            </Link>
          </Button>
        ) : (
          <Button type="button" variant="outline" className="w-full" onClick={() => setAsking(true)}>
            <PencilLine aria-hidden="true" />
            اقترح تعديلاً
          </Button>
        )}
      </div>

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent dir="rtl" className="sm:max-w-lg">
          <DialogHeader className="text-start">
            <DialogTitle>اقترح تعديلاً على الخط</DialogTitle>
            <DialogDescription>عدّل المسار أو المواقف أو الأجرة في استوديو ترانزيت، ويراجع المشرفون تعديلك قبل نشره.</DialogDescription>
          </DialogHeader>
          <SubmissionSignInPrompt message="سجّل الدخول لفتح هذا الخط في استوديو ترانزيت." redirectPath={studio} onCancel={() => setAsking(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
