import { useEffect, useRef } from 'react'
import { Link } from '@inertiajs/react'
import { ArrowRight, Download, LocateFixed, Plus, Route as RouteIcon, Trash2 } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { useAuth } from '@/Contexts/AuthContext'
import { governorateByAnyName } from '@/Domain/geography/governorates'
import { formatNumber } from '@/Lib/number'
import { formatGregorianSyrianShort } from '@/Lib/syrian-date'
import { useCity } from '../../_lib/city'
import { getRouteColor } from '../../_lib/mapColors'
import { fareText, linesText, stopsText } from '../../_lib/words'
import { useTransitStore } from '../../_store/useTransitStore'
import type { RouteProperties } from '../../_types'
import { Empty } from './parts'
import { PlaceSearch } from './PlaceSearch'

export function LineRow({ route, cityId }: { route: RouteProperties; cityId: string }) {
  const open = useTransitStore((s) => s.open)
  const facts = [route.stopsCount === undefined ? null : stopsText(route.stopsCount), fareText(route.priceNew)].filter(Boolean)

  return (
    <li>
      {/* A real link, so a line can be opened in a new tab and found by search engines. */}
      <a
        href={`/transit/city/${cityId}?route=${encodeURIComponent(route.id)}`}
        data-line={route.id}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
          event.preventDefault()
          open({ kind: 'line', id: route.id })
        }}
        className="flex items-stretch gap-3 px-4 py-3 text-start no-underline transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="w-1 shrink-0 rounded-full" style={{ backgroundColor: getRouteColor(route.colorIndex) }} />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-bold leading-snug text-foreground">{route.nameAr}</span>
          {facts.length > 0 && <span className="mt-1 block text-xs text-muted-foreground">{facts.join(' · ')}</span>}
        </span>
      </a>
    </li>
  )
}

export function LinesView({ returnTo }: { returnTo: string | null }) {
  const { city, cities, routes, lastUpdated } = useCity()
  const { open, setSpot } = useTransitStore()
  const { user } = useAuth()
  const root = useRef<HTMLDivElement>(null)

  // Back from a line: its row takes the focus the closed view left on <body>.
  useEffect(() => {
    if (!returnTo || (document.activeElement && document.activeElement !== document.body)) return
    root.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(returnTo)}"]`)?.focus()
    // Mount only: a later list update must not pull focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const governorate = governorateByAnyName(city.id) ?? governorateByAnyName(city.nameAr)
  const sections =
    city.mapGroup.length > 1
      ? city.mapGroup.map((id) => ({
          id,
          nameAr: cities.find((c) => c.id === id)?.nameAr ?? id,
          routes: routes.filter((r) => r.cityId === id),
        }))
      : [{ id: city.id, nameAr: null, routes }]

  return (
    <div ref={root}>
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-2">
          <Button variant="ghost" size="icon" asChild className="-ms-2 -mt-1.5 shrink-0">
            <Link href="/transit" aria-label="كل المحافظات">
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold leading-snug text-foreground">{city.mapGroupLabel ?? city.nameAr}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {linesText(routes.length)}
              {lastUpdated ? ` · آخر تحديث ${formatGregorianSyrianShort(lastUpdated)}` : ''}
            </p>
          </div>
        </div>

        <PlaceSearch
          lines
          label="ابحث عن خط أو موقف أو مكان"
          placeholder="خط، موقف، أو مكان"
          onFound={(found) => {
            if (found.kind === 'line') open({ kind: 'line', id: found.id })
            if (found.kind === 'place') open({ kind: 'place', id: found.place.id })
            if (found.kind === 'spot') setSpot({ coordinates: found.coordinates, label: found.label })
          }}
        />
        <SpotActions />

        <div className="grid grid-cols-2 gap-2">
          <Button type="button" onClick={() => open({ kind: 'trip' })}>
            <RouteIcon aria-hidden="true" />
            خطّط رحلة
          </Button>
          <Button type="button" variant="outline" onClick={() => open({ kind: 'nearby' })}>
            <LocateFixed aria-hidden="true" />
            قريب مني
          </Button>
        </div>
      </div>

      {sections.map((section) =>
        section.routes.length === 0 ? null : (
          <section key={section.id} aria-label={section.nameAr ? `خطوط ${section.nameAr}` : 'الخطوط'} className="border-t border-border">
            {section.nameAr && (
              <h3 className="px-4 pb-1 pt-4 text-xs font-bold text-muted-foreground">
                {section.nameAr} · {linesText(section.routes.length)}
              </h3>
            )}
            <ul className="divide-y divide-border">
              {section.routes.map((route) => (
                <LineRow key={route.id} route={route} cityId={city.id} />
              ))}
            </ul>
          </section>
        ),
      )}
      {routes.length === 0 && <Empty>لا توجد خطوط منشورة هنا بعد</Empty>}

      <SaveCity />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border p-4 text-sm">
        {user && (
          <Link href={`/transit/studio?city=${city.id}`} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
            <Plus aria-hidden="true" className="size-4" />
            أضف خطاً
          </Link>
        )}
        {governorate && (
          <Link href={`/governorates/${governorate.id}`} className="font-medium text-primary hover:underline">
            عن محافظة {governorate.nameAr}
          </Link>
        )}
      </div>
    </div>
  )
}

/** A searched landmark has no page of its own; what it is for is a trip. */
function SpotActions() {
  const { spot, setSpot, setEnd } = useTransitStore()
  if (!spot) return null
  return (
    <div className="rounded-md bg-muted p-3">
      <p className="break-words text-sm font-bold text-foreground">{spot.label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => setEnd('to', spot)}>
          رحلة إلى هنا
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setEnd('from', spot)}>
          رحلة من هنا
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setSpot(null)}>
          إخفاء
        </Button>
      </div>
    </div>
  )
}

/** Keep the city's map, lines and planner on the device. */
function SaveCity() {
  const { city, saved } = useCity()
  if (!saved.available && !saved.map) return null

  return (
    <div className="flex items-center justify-between gap-3 border-t border-border p-4">
      <div className="min-w-0 text-sm">
        <p className="font-bold text-foreground">{saved.map ? 'محفوظة على جهازك' : 'استخدمها دون إنترنت'}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {saved.progress !== null
            ? `جاري الحفظ… ${Math.round(saved.progress * 100)}%`
            : saved.map
              ? `${formatNumber(saved.map.size / 1_000_000, 1)} ميغابايت`
              : `خريطة ${city.mapGroupLabel ?? city.nameAr} وخطوطها ومخطط الرحلات`}
        </p>
      </div>
      {saved.map ? (
        <Button type="button" variant="outline" size="sm" onClick={saved.forget}>
          <Trash2 aria-hidden="true" />
          احذفها
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={saved.save} disabled={saved.progress !== null}>
          <Download aria-hidden="true" />
          احفظ المدينة
        </Button>
      )}
    </div>
  )
}
