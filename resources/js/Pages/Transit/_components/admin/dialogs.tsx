import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/Components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/Components/ui/dialog'
import { Input } from '@/Components/ui/input'
import { Label } from '@/Components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select'
import { Textarea } from '@/Components/ui/textarea'
import type { TransitCity } from '@/Domain/transit/types'
import { apiErrorMessage } from '@/Lib/api'
import type { AdminActions } from '../../_hooks/useTransitAdmin'
import { transitApi } from '../../_lib/api'
import type { PublishedRoute, RouteStop } from '../../_types/admin'
import LineColorPicker from '../LineColorPicker'

interface FormDialogProps {
  title: string
  description: ReactNode
  confirm: string
  destructive?: boolean
  ready?: boolean
  busy: boolean
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}

/** Mounted only while open, so each opening starts from the line as it is now. */
function FormDialog({ title, description, confirm, destructive, ready = true, busy, onSubmit, onClose, children }: FormDialogProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready && !busy) onSubmit()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>إلغاء</Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={!ready || busy}>{confirm}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function TextField({ label, value, onChange, ltr, numeric }: { label: string; value: string; onChange: (value: string) => void; ltr?: boolean; numeric?: boolean }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} maxLength={255} dir={ltr || numeric ? 'ltr' : undefined} inputMode={numeric ? 'numeric' : undefined} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

function Choice({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (value: string) => void; options: Array<[string, string]>; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {/* In a form, Radix reports an empty value while its options load. */}
      <Select value={value} onValueChange={(next) => next && onChange(next)} disabled={disabled}>
        <SelectTrigger id={id}><SelectValue placeholder="اختر" /></SelectTrigger>
        <SelectContent>
          {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

const fareOf = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : null)
const fareIsValid = (text: string) => text.trim() === '' || fareOf(text) !== null
const FARE = 'الأجرة بالليرة الجديدة'

export function RejectDialog({ busy, onReject, onClose }: { busy: boolean; onReject: (reason: string | null) => void; onClose: () => void }) {
  const id = useId()
  const [reason, setReason] = useState('')
  return (
    <FormDialog title="رفض المسودة" description="يرى المساهم السبب مع نتيجة المراجعة." confirm="ارفض المسودة" destructive busy={busy} onSubmit={() => onReject(reason.trim() || null)} onClose={onClose}>
      <div className="space-y-1.5">
        <Label htmlFor={id}>السبب (اختياري)</Label>
        <Textarea id={id} rows={4} value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
    </FormDialog>
  )
}

interface RouteDialogProps {
  route: PublishedRoute
  actions: AdminActions
  onClose: () => void
}

export function EditDialog({ route, actions: { busy, run }, onClose }: RouteDialogProps) {
  const [nameAr, setNameAr] = useState(route.name_ar)
  const [nameEn, setNameEn] = useState(route.name_en ?? '')
  const [fare, setFare] = useState(route.price_new === null ? '' : String(route.price_new))
  const [color, setColor] = useState(route.color_index ?? 0)

  const save = async () => {
    const payload = { name_ar: nameAr.trim(), name_en: nameEn.trim() || null, color_index: color, price_new: fareOf(fare) }
    if (await run(() => transitApi.updateRoute(route.id, payload), 'حُفظت التعديلات')) onClose()
  }

  return (
    <FormDialog title="بيانات الخط" description={route.name_ar} confirm="احفظ" ready={nameAr.trim() !== '' && fareIsValid(fare)} busy={busy} onSubmit={save} onClose={onClose}>
      <TextField label="الاسم بالعربية" value={nameAr} onChange={setNameAr} />
      <TextField label="الاسم بالإنكليزية" value={nameEn} onChange={setNameEn} ltr />
      <TextField label={`${FARE} (فارغة إن لم تكن معروفة)`} value={fare} onChange={setFare} numeric />
      <LineColorPicker value={color} onChange={setColor} />
    </FormDialog>
  )
}

export function MoveDialog({ route, cities, actions: { busy, run }, onClose, onDone }: RouteDialogProps & { cities: TransitCity[]; onDone: () => void }) {
  const [city, setCity] = useState('')
  const move = async () => {
    if (await run(() => transitApi.moveRoute(route.id, city), 'نُقل الخط')) onDone()
  }
  return (
    <FormDialog title="نقل الخط إلى مدينة أخرى" description={`ينتقل ${route.name_ar} مع مواقفه، وتبقى المواقف المشتركة لخطوطها الأخرى.`} confirm="انقل الخط" ready={city !== ''} busy={busy} onSubmit={move} onClose={onClose}>
      <Choice label="المدينة" value={city} onChange={setCity} options={cities.filter((row) => row.id !== route.city_id).map((row) => [row.id, row.nameAr])} />
    </FormDialog>
  )
}

export function SplitDialog({ route, actions: { busy, run }, onClose, onDone }: RouteDialogProps & { onDone: () => void }) {
  const [stops, setStops] = useState<RouteStop[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [stop, setStop] = useState('')
  const [first, setFirst] = useState({ ar: `${route.name_ar} (القسم الأول)`, en: route.name_en ? `${route.name_en} (Part 1)` : '' })
  const [second, setSecond] = useState({ ar: `${route.name_ar} (القسم الثاني)`, en: route.name_en ? `${route.name_en} (Part 2)` : '' })

  useEffect(() => {
    let current = true
    transitApi.routeStops(route.id).then(
      (rows) => current && setStops(rows),
      (error) => current && setFailure(apiErrorMessage(error)),
    )
    return () => {
      current = false
    }
  }, [route.id])

  // A line cannot be cut at its own end.
  const between = stops?.slice(1, -1) ?? []
  const split = async () => {
    const payload = { route_id: route.id, split_stop_id: stop, name_a_ar: first.ar.trim(), name_a_en: first.en.trim() || null, name_b_ar: second.ar.trim(), name_b_en: second.en.trim() || null }
    if (await run(() => transitApi.splitRoute(payload), 'قُسم الخط')) onDone()
  }

  return (
    <FormDialog title="تقسيم الخط" description={`يصبح ${route.name_ar} خطين يلتقيان عند الموقف الذي تختاره.`} confirm="قسّم الخط" ready={stop !== '' && first.ar.trim() !== '' && second.ar.trim() !== ''} busy={busy} onSubmit={split} onClose={onClose}>
      {failure ? (
        <p role="alert" className="text-sm text-destructive">{failure}</p>
      ) : stops && between.length === 0 ? (
        <p className="text-sm text-muted-foreground">يحتاج التقسيم إلى موقف بين أول الخط وآخره، وهذا الخط بلا موقف كهذا.</p>
      ) : (
        <>
          <Choice label="موقف التقسيم" value={stop} onChange={setStop} disabled={!stops} options={between.map((row, index) => [row.id, `${index + 2}. ${row.name_ar}`])} />
          <TextField label="اسم القسم الأول" value={first.ar} onChange={(ar) => setFirst({ ...first, ar })} />
          <TextField label="اسمه بالإنكليزية" value={first.en} onChange={(en) => setFirst({ ...first, en })} ltr />
          <TextField label="اسم القسم الثاني" value={second.ar} onChange={(ar) => setSecond({ ...second, ar })} />
          <TextField label="اسمه بالإنكليزية" value={second.en} onChange={(en) => setSecond({ ...second, en })} ltr />
        </>
      )}
    </FormDialog>
  )
}

export function CombineDialog({ cities, routes, actions: { busy, run }, onClose }: { cities: TransitCity[]; routes: PublishedRoute[]; actions: AdminActions; onClose: () => void }) {
  const [city, setCity] = useState('')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [nameAr, setNameAr] = useState('')
  const [nameEn, setNameEn] = useState('')
  const [fare, setFare] = useState('')
  const options = routes.filter((route) => route.city_id === city && route.status === 'published').map((route): [string, string] => [route.id, route.name_ar])

  const combine = async () => {
    const payload = { route_a_id: first, route_b_id: second, name_ar: nameAr.trim(), name_en: nameEn.trim() || null, price: fareOf(fare) }
    if (await run(() => transitApi.combineRoutes(payload), 'دُمج الخطان')) onClose()
  }

  return (
    <FormDialog title="دمج خطين" description="يصبح الخطان خطاً واحداً يبدأ بالأول ويكمل بالثاني." confirm="ادمج الخطين" ready={first !== '' && second !== '' && first !== second && nameAr.trim() !== '' && fareIsValid(fare)} busy={busy} onSubmit={combine} onClose={onClose}>
      <Choice label="المدينة" value={city} onChange={(next) => { setCity(next); setFirst(''); setSecond('') }} options={cities.map((row) => [row.id, row.nameAr])} />
      <Choice label="الخط الأول" value={first} onChange={(next) => { setFirst(next); if (next === second) setSecond('') }} disabled={!city} options={options} />
      <Choice label="الخط الثاني" value={second} onChange={setSecond} disabled={!first} options={options.filter(([id]) => id !== first)} />
      <TextField label="اسم الخط الجديد بالعربية" value={nameAr} onChange={setNameAr} />
      <TextField label="اسمه بالإنكليزية" value={nameEn} onChange={setNameEn} ltr />
      <TextField label={`${FARE} (فارغة لتبقى كما هي)`} value={fare} onChange={setFare} numeric />
    </FormDialog>
  )
}
