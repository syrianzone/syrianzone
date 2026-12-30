import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowRight, BusFront } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { cn } from '@/Lib/utils'
import { getRouteColor } from '../../_lib/mapColors'
import type { RouteProperties } from '../../_types'

/** The line's own colour with its icon: how a line is recognised between panel and map. */
export function LineMark({ route, className }: { route: Pick<RouteProperties, 'colorIndex'>; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-full text-white', className)}
      style={{ backgroundColor: getRouteColor(route.colorIndex) }}
    >
      <BusFront className="size-4" />
    </span>
  )
}

/**
 * The head of a view opened over the line list. Opening moves focus to its
 * title, because the control that opened it is gone from the page.
 */
export function ViewHeader({ title, note, mark, onBack }: { title: string; note?: ReactNode; mark?: ReactNode; onBack: () => void }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const active = document.activeElement
    if (active && active !== document.body) return
    ref.current?.focus({ preventScroll: true })
  }, [title])

  return (
    <div className="flex items-start gap-2 p-4">
      <Button variant="ghost" size="icon" onClick={onBack} aria-label="رجوع" className="-ms-2 -mt-1.5 shrink-0">
        <ArrowRight aria-hidden="true" />
      </Button>
      {mark}
      <div className="min-w-0 flex-1">
        <h2 ref={ref} tabIndex={-1} className="break-words font-bold leading-snug text-foreground focus:outline-none">
          {title}
        </h2>
        {note && <div className="mt-1 text-xs text-muted-foreground">{note}</div>}
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-muted-foreground">{children}</div>
}
