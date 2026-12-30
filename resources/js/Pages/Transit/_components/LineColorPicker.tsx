import { Check } from 'lucide-react'
import { cn } from '@/Lib/utils'
import { ROUTE_COLOR_COUNT, ROUTE_PALETTE } from '../_lib/mapColors'

interface LineColorPickerProps {
  value: number
  onChange: (index: number) => void
  disabled?: boolean
}

export default function LineColorPicker({ value, onChange, disabled = false }: LineColorPickerProps) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-sm font-medium text-foreground">لون الخط على الخريطة</legend>
      <div className="flex flex-wrap gap-2">
        {ROUTE_PALETTE.map((color, index) => {
          const chosen = value % ROUTE_COLOR_COUNT === index
          return (
            <button
              key={color}
              type="button"
              aria-label={`اللون ${index + 1}`}
              aria-pressed={chosen}
              onClick={() => onChange(index)}
              style={{ backgroundColor: color }}
              className={cn(
                'flex size-9 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                chosen && 'ring-2 ring-foreground',
              )}
            >
              {chosen && <Check aria-hidden="true" className="size-4" />}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
