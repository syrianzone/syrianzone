import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { BusFront, CircleDot, Landmark, Loader2, LocateFixed, MapPin, Search, X } from 'lucide-react'
import { Input } from '@/Components/ui/input'
import { cn } from '@/Lib/utils'
import { transitApi } from '../../_lib/api'
import { useCity } from '../../_lib/city'
import type { LngLat } from '../../_lib/metric'
import { searchLines, searchPlaces } from '../../_lib/search'
import { linesText } from '../../_lib/words'
import type { StopPlace } from '../../_types'

export type Found =
  | { kind: 'line'; id: string }
  | { kind: 'place'; place: StopPlace }
  | { kind: 'spot'; coordinates: LngLat; label: string }
  | { kind: 'me' }
  | { kind: 'map' }

interface Row {
  key: string
  group: string
  icon: ReactNode
  title: string
  note?: string
  found: Found
}

interface PlaceSearchProps {
  label: string
  placeholder: string
  onFound: (found: Found) => void
  /** Offer lines too: the city search does, an end of a trip does not. */
  lines?: boolean
  /** Offer «موقعي» and picking on the map before anything is typed. */
  ends?: boolean
  /** The chosen end, shown while the field is not being edited. */
  value?: string
  className?: string
}

/**
 * One search field for the city page and for both ends of a trip. Lines and
 * stops come from the data already on the page; landmarks are asked from the
 * geocoder when there is a connection.
 */
export function PlaceSearch({ label, placeholder, onFound, lines = false, ends = false, value = '', className }: PlaceSearchProps) {
  const { city, routes, places, stopNames } = useCity()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(false)
  const [active, setActive] = useState(0)
  const [spots, setSpots] = useState<Row[]>([])
  const [asking, setAsking] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const base = useId()
  const text = query.trim()

  useEffect(() => {
    setSpots([])
    if (text.length < 3) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      setAsking(true)
      try {
        const { places: found } = await transitApi.geocoderPois(text, city.id, abort.signal)
        if (abort.signal.aborted) return
        setSpots(
          found.map((p, i) => ({
            key: `spot:${i}`,
            group: 'أماكن',
            icon: <Landmark aria-hidden="true" className="size-4 text-muted-foreground" />,
            title: p.name,
            // The district tells two places of one name apart.
            note: [p.category, [p.district, p.city].filter(Boolean).join('، ') || p.address].filter(Boolean).join(' · '),
            found: { kind: 'spot', coordinates: [p.lng, p.lat], label: p.name },
          })),
        )
      } catch {
        // Landmarks are an extra on top of our own lines and stops, which have
        // already answered. Offline, there are simply none.
      } finally {
        if (!abort.signal.aborted) setAsking(false)
      }
    }, 350)
    return () => {
      clearTimeout(timer)
      abort.abort()
      setAsking(false)
    }
  }, [text, city.id])

  const rows = useMemo<Row[]>(() => {
    if (!text) {
      if (!ends) return []
      return [
        { key: 'me', group: '', icon: <LocateFixed aria-hidden="true" className="size-4 text-primary" />, title: 'موقعي الحالي', found: { kind: 'me' } },
        { key: 'map', group: '', icon: <CircleDot aria-hidden="true" className="size-4 text-primary" />, title: 'اختر على الخريطة', found: { kind: 'map' } },
      ]
    }
    const lineRows: Row[] = lines
      ? searchLines(routes, text).map((r) => ({
          key: `line:${r.id}`,
          group: 'خطوط',
          icon: <BusFront aria-hidden="true" className="size-4 text-muted-foreground" />,
          title: r.nameAr,
          found: { kind: 'line', id: r.id },
        }))
      : []
    const placeRows: Row[] = searchPlaces(places, stopNames, text).map(({ place, alias }) => ({
      key: `place:${place.id}`,
      group: 'مواقف',
      icon: <MapPin aria-hidden="true" className="size-4 text-muted-foreground" />,
      title: place.nameAr,
      note: [alias, linesText(place.routeIds.length)].filter(Boolean).join(' · '),
      found: { kind: 'place', place },
    }))
    return [...lineRows, ...placeRows, ...spots]
  }, [text, ends, lines, routes, places, stopNames, spots])

  useEffect(() => setActive(0), [text])

  const open = editing && (rows.length > 0 || (text.length > 0 && !asking))
  const choose = (row: Row | undefined) => {
    if (!row) return
    setQuery('')
    setEditing(false)
    input.current?.blur()
    onFound(row.found)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (open) event.stopPropagation()
      setQuery('')
      setEditing(false)
      return
    }
    if (!open || rows.length === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      choose(rows[active])
    }
  }

  return (
    <div className={cn('relative', className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={input}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${base}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[active] ? `${base}-${active}` : undefined}
        autoComplete="off"
        value={editing ? query : value}
        placeholder={editing && value ? value : placeholder}
        onChange={(event) => {
          setQuery(event.target.value)
          setEditing(true)
        }}
        onFocus={() => setEditing(true)}
        onClick={() => setEditing(true)}
        onBlur={() => {
          setEditing(false)
          setQuery('')
        }}
        onKeyDown={onKeyDown}
        className="h-11 ps-9 pe-9"
      />
      {asking ? (
        <Loader2 aria-hidden="true" className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
      ) : (
        query && (
          <button
            type="button"
            aria-label="مسح البحث"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setQuery('')}
            className="absolute end-1.5 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )
      )}

      {open && (
        <div
          // Keep focus in the field: its blur is what closes the list.
          onMouseDown={(event) => event.preventDefault()}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          <ul id={`${base}-list`} role="listbox" aria-label={label}>
            {rows.map((row, i) => (
              <li key={row.key} role="presentation">
                {row.group && row.group !== rows[i - 1]?.group && (
                  <div aria-hidden="true" className="px-2 pb-1 pt-2 text-xs font-bold text-muted-foreground">
                    {row.group}
                  </div>
                )}
                <div
                  id={`${base}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onClick={() => choose(row)}
                  onMouseMove={() => setActive(i)}
                  className={cn('flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-start', i === active && 'bg-accent text-accent-foreground')}
                >
                  {row.icon}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm leading-snug">{row.title}</span>
                    {row.note && <span className="block truncate text-xs text-muted-foreground">{row.note}</span>}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {rows.length === 0 && <p className="p-3 text-center text-sm text-muted-foreground">لا توجد نتائج، جرّب اسماً مختلفاً</p>}
          {spots.length > 0 && <p className="px-2 pb-1 pt-2 text-xs text-muted-foreground">بيانات الأماكن: © مساهمو OpenStreetMap</p>}
        </div>
      )}
    </div>
  )
}
