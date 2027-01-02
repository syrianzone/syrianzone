import { useEffect, useRef } from 'react'
import { ArrowUp, Trash2 } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { Input } from '@/Components/ui/input'
import { getRouteColor } from '../../_lib/mapColors'
import { useStudioStore } from '../../_store/useStudioStore'

/** The stops in riding order. Pressing one on the map brings its name here. */
export default function StopList() {
  const { doc, activeStop, details, setActiveStop, renameStop, raiseStop, removeStop } = useStudioStore()
  const list = useRef<HTMLOListElement>(null)

  useEffect(() => {
    if (activeStop === null) return
    const input = list.current?.querySelector<HTMLInputElement>(`[data-stop="${activeStop}"]`)
    if (!input || input === document.activeElement) return
    input.scrollIntoView({ block: 'nearest' })
    // A published stop has its name; only a new one is waiting for it.
    if (!input.value) input.focus({ preventScroll: true })
  }, [activeStop])

  if (doc.stops.length === 0) {
    return <p className="text-sm text-muted-foreground">لا مواقف بعد. يمكن إرسال الخط من دونها.</p>
  }

  return (
    <ol ref={list} className="space-y-2">
      {doc.stops.map((stop, index) => (
        <li key={stop.key} className="flex items-start gap-1">
          <span
            aria-hidden="true"
            className="me-1 mt-2 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
            style={{ backgroundColor: getRouteColor(details.colorIndex) }}
          >
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <Input
              data-stop={stop.key}
              aria-label={`اسم الموقف ${index + 1}`}
              value={stop.nameAr}
              maxLength={255}
              placeholder="اسم الموقف كما يعرفه الناس"
              onFocus={() => setActiveStop(stop.key)}
              onChange={(event) => renameStop(stop.key, event.target.value)}
            />
            {stop.stopId && <p className="mt-1 text-xs text-muted-foreground">موقف موجود، يتشارك فيه أكثر من خط</p>}
          </div>
          <Button type="button" variant="ghost" size="icon" disabled={index === 0} aria-label={`قدّم الموقف ${index + 1}`} onClick={() => raiseStop(stop.key)}>
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={`احذف الموقف ${index + 1}`} onClick={() => removeStop(stop.key)}>
            <Trash2 aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ol>
  )
}
