import type { ReactNode } from 'react'
import { cn } from '@/Lib/utils'
import { getRouteColor } from '../../_lib/mapColors'

interface RowProps {
  title: string
  facts: ReactNode[]
  colorIndex: number | null
  status: string
  /** The states that need someone's attention are set in the text colour, the rest step back. */
  strong?: boolean
  note?: string | null
  onOpen: () => void
}

export function Row({ title, facts, colorIndex, status, strong = false, note, onOpen }: RowProps) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-stretch gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="w-1 shrink-0 rounded-full" style={{ backgroundColor: getRouteColor(colorIndex) }} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words text-sm font-bold leading-snug text-foreground">{title}</span>
            <span className={cn('shrink-0 text-xs', strong ? 'font-bold text-foreground' : 'text-muted-foreground')}>{status}</span>
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">{facts.filter(Boolean).join(' · ')}</span>
          {note && <span className="mt-1 block text-xs text-destructive">{note}</span>}
        </span>
      </button>
    </li>
  )
}

export function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border p-4 text-sm">
      {rows.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{name}</dt>
          <dd className="mt-0.5 break-words font-bold text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
