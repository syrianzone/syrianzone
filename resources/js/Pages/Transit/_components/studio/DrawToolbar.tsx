import { useEffect, type ReactNode } from 'react'
import { Check, Magnet, MapPin, Pencil, Redo2, Spline, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { cn } from '@/Lib/utils'
import { pointsText } from '../../_lib/words'
import { useStudioStore, type StudioTool } from '../../_store/useStudioStore'

const HINTS: Record<StudioTool, string> = {
  look: '',
  draw: 'اضغط على الخريطة نقطة بعد نقطة، باتجاه سير السرفيس',
  edit: 'اسحب أي نقطة لتعديل الخط، واسحب نقطة صغيرة لإضافة أخرى',
  stops: 'اضغط على الخط لإضافة موقف، أو على موقف موجود لاستخدامه',
}

function Tool({ label, children, ...props }: { label: string; children: ReactNode; disabled?: boolean; pressed?: boolean; onClick: () => void }) {
  const { pressed, ...button } = props
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} aria-pressed={pressed} className={cn('size-10', pressed && 'bg-accent text-accent-foreground')} {...button}>
      {children}
    </Button>
  )
}

/** The drawing tools, over the map they act on. */
export default function DrawToolbar() {
  const { doc, past, future, tool, snap, pen, vertex, setTool, setSnap, undo, redo, removeVertex } = useStudioStore()
  const hasLine = doc.line !== null
  // While a line is being drawn its own points are what undo takes back.
  const penBusy = tool === 'draw' && pen !== null && (pen.points > 0 || pen.canRedo)
  const canUndo = penBusy ? pen.canUndo : past.length > 0
  const canRedo = penBusy ? pen.canRedo : future.length > 0
  const back = penBusy ? pen.undo : undo
  const forward = penBusy ? pen.redo : redo

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable="true"]')
      if (typing || !(event.ctrlKey || event.metaKey)) return
      const key = event.key.toLowerCase()
      const again = key === 'y' || (key === 'z' && event.shiftKey)
      if (!again && key !== 'z') return
      event.preventDefault()
      if (again ? canRedo : canUndo) (again ? forward : back)()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canUndo, canRedo, back, forward])

  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
      <div role="toolbar" aria-label="أدوات الرسم" className="pointer-events-auto flex items-center gap-0.5 rounded-xl border border-border bg-card p-1 shadow-sm">
        <Tool label={hasLine ? 'واصل الرسم من طرف الخط' : 'ارسم الخط'} pressed={tool === 'draw'} onClick={() => setTool(tool === 'draw' ? 'look' : 'draw')}>
          <Pencil aria-hidden="true" />
        </Tool>
        <Tool label="عدّل نقاط الخط" pressed={tool === 'edit'} disabled={!hasLine} onClick={() => setTool(tool === 'edit' ? 'look' : 'edit')}>
          <Spline aria-hidden="true" />
        </Tool>
        <Tool label="أضف المواقف" pressed={tool === 'stops'} onClick={() => setTool(tool === 'stops' ? 'look' : 'stops')}>
          <MapPin aria-hidden="true" />
        </Tool>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        <Tool label="تراجع" disabled={!canUndo} onClick={back}>
          <Undo2 aria-hidden="true" className="rtl:-scale-x-100" />
        </Tool>
        <Tool label="أعد" disabled={!canRedo} onClick={forward}>
          <Redo2 aria-hidden="true" className="rtl:-scale-x-100" />
        </Tool>
        <Tool label="التصق بالخطوط الموجودة" pressed={snap} onClick={() => setSnap(!snap)}>
          <Magnet aria-hidden="true" />
        </Tool>
      </div>

      <p role="status" className={cn('rounded-lg bg-card px-3 py-1.5 text-center text-xs text-foreground shadow-sm', !HINTS[tool] && 'sr-only')}>
        {HINTS[tool]}
      </p>

      {tool === 'draw' && pen && pen.points >= 2 && (
        <Button type="button" size="sm" className="pointer-events-auto" onClick={pen.finish}>
          <Check aria-hidden="true" />
          أنهِ الرسم ({pointsText(pen.points)})
        </Button>
      )}
      {tool === 'edit' && vertex !== null && (
        <Button type="button" size="sm" variant="destructive" className="pointer-events-auto" disabled={(doc.line?.length ?? 0) <= 2} onClick={removeVertex}>
          <Trash2 aria-hidden="true" />
          احذف النقطة
        </Button>
      )}
    </div>
  )
}
