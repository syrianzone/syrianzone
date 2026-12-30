import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from '@inertiajs/react'
import { ArrowLeftRight, ArrowRight, MapPin, Pencil, RotateCcw, Send } from 'lucide-react'
import { Button } from '@/Components/ui/button'
import { Input } from '@/Components/ui/input'
import { Label } from '@/Components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select'
import { Textarea } from '@/Components/ui/textarea'
import { useAuth } from '@/Contexts/AuthContext'
import { confirmDialog } from '@/Lib/confirm'
import { studioProblem, useSubmitStudio, type StudioProblem } from '../../_hooks/useSubmitStudio'
import type { StudioSession } from '../../_hooks/useStudioSession'
import { distanceText, stopsText } from '../../_lib/words'
import { metersBetween } from '../../_lib/metric'
import { useStudioStore } from '../../_store/useStudioStore'
import LineColorPicker from '../LineColorPicker'
import StopList from './StopList'

function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  )
}

interface StudioPanelProps {
  session: StudioSession
  /** The published line the drawing mostly repeats, if any. */
  twin: string | null
}

export default function StudioPanel({ session, twin }: StudioPanelProps) {
  const store = useStudioStore()
  const { doc, details, cityId, editingDraftId, editingRouteId, submittedDraftId, setDetails, setTool, setCity } = store
  const { user } = useAuth()
  const { sending, submit } = useSubmitStudio()
  const [problem, setProblem] = useState<StudioProblem | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const id = useId()
  const home = cityId ? `/transit/city/${cityId}` : '/transit'
  const editing = editingDraftId !== null || editingRouteId !== null

  if (submittedDraftId !== null) return <Sent home={home} draftId={submittedDraftId} />

  const send = (event: FormEvent) => {
    event.preventDefault()
    const found = studioProblem()
    setProblem(found)
    if (!found) {
      void submit()
      return
    }
    if (found.field === 'line') setTool('draw')
    form.current?.querySelector<HTMLElement>(`[data-field="${found.field}"]`)?.focus()
  }

  const startOver = async () => {
    const ok = await confirmDialog({
      title: 'بدء خط جديد؟',
      description: 'يُحذف ما رسمته وكتبته هنا ولم ترسله.',
      confirmText: 'احذف وابدأ',
      destructive: true,
    })
    if (ok) store.reset()
  }

  const length = doc.line ? doc.line.slice(1).reduce((sum, point, index) => sum + metersBetween(doc.line![index], point), 0) : 0
  const wrong = (field: StudioProblem['field']) => (problem?.field === field ? problem.message : null)
  const error = (field: StudioProblem['field']) =>
    wrong(field) && (
      <p id={`${id}-${field}-error`} role="alert" className="text-sm text-destructive">
        {wrong(field)}
      </p>
    )
  const describe = (field: StudioProblem['field']) => ({ 'aria-invalid': wrong(field) !== null, 'aria-describedby': wrong(field) ? `${id}-${field}-error` : undefined })

  return (
    <form ref={form} onSubmit={send} noValidate>
      <div className="flex items-start gap-2 p-4">
        <Button variant="ghost" size="icon" asChild className="-ms-2 -mt-1.5 shrink-0">
          <Link href={home} aria-label="العودة إلى خريطة المدينة">
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold leading-snug text-foreground">{editing ? 'تعديل خط' : 'إضافة خط'}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">يراجع المشرفون ما ترسله قبل نشره على الخريطة.</p>
        </div>
      </div>

      <div className="space-y-1.5 px-4 pb-4">
        <Label htmlFor={`${id}-city`}>المدينة</Label>
        {/* An edit belongs to its line's city; the server refuses to move it. */}
        {/* In a form, Radix reports an empty value while its options load. */}
        <Select value={cityId} onValueChange={(value) => value && setCity(value)} disabled={editingRouteId !== null}>
          <SelectTrigger id={`${id}-city`}>
            <SelectValue placeholder="اختر المدينة" />
          </SelectTrigger>
          <SelectContent>
            {session.cities.map((city) => (
              <SelectItem key={city.id} value={city.id}>{city.nameAr}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {session.scope && <p className="text-xs text-muted-foreground">محافظاتك: {session.scope.join('، ')}</p>}
      </div>

      <Section title="المسار" note={doc.line ? distanceText(length) : null}>
        {doc.line ? (
          <>
            {twin && (
              <p role="status" className="text-sm text-foreground">
                يكاد هذا المسار يطابق خط <strong>{twin}</strong> المنشور. تأكد أنه خط آخر قبل إرساله.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={store.reverse}>
                <ArrowLeftRight aria-hidden="true" />
                اعكس الاتجاه
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={store.clearLine}>
                <RotateCcw aria-hidden="true" />
                أعد رسمه
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">ارسم الطريق الذي يسلكه السرفيس من أول الخط إلى آخره.</p>
            <Button type="button" data-field="line" onClick={() => setTool('draw')} {...describe('line')}>
              <Pencil aria-hidden="true" />
              ارسم على الخريطة
            </Button>
            {error('line')}
          </>
        )}
      </Section>

      <Section title="المواقف" note={doc.stops.length > 0 ? stopsText(doc.stops.length) : 'اختياري'}>
        <StopList />
        <Button type="button" variant="outline" size="sm" onClick={() => setTool('stops')}>
          <MapPin aria-hidden="true" />
          أضف من الخريطة
        </Button>
      </Section>

      <Section title="التفاصيل">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name`}>اسم الخط بالعربية</Label>
          <Input
            id={`${id}-name`}
            data-field="name"
            required
            maxLength={255}
            value={details.nameAr}
            placeholder="باب توما - برامكة"
            onChange={(event) => setDetails({ nameAr: event.target.value })}
            {...describe('name')}
          />
          {error('name')}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name-en`}>الاسم بالإنكليزية (اختياري)</Label>
          <Input id={`${id}-name-en`} dir="ltr" maxLength={255} value={details.nameEn} onChange={(event) => setDetails({ nameEn: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-price`}>الأجرة بالليرة الجديدة (اختياري)</Label>
          <Input
            id={`${id}-price`}
            data-field="price"
            inputMode="numeric"
            dir="ltr"
            value={details.price}
            onChange={(event) => setDetails({ price: event.target.value })}
            {...describe('price')}
          />
          {error('price')}
        </div>
        <LineColorPicker value={details.colorIndex} onChange={(colorIndex) => setDetails({ colorIndex })} />
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-notes`}>ملاحظات للمراجعين (اختياري)</Label>
          <Textarea id={`${id}-notes`} rows={2} maxLength={5000} value={details.notes} onChange={(event) => setDetails({ notes: event.target.value })} />
        </div>
      </Section>

      <div className="space-y-3 border-t border-border p-4">
        {!user && <p className="text-sm text-muted-foreground">يلزم تسجيل الدخول لإرسال الخط. نحفظ ما رسمته حتى تعود.</p>}
        <Button type="submit" className="w-full" disabled={sending}>
          <Send aria-hidden="true" className="rtl:-scale-x-100" />
          {sending ? 'جاري الإرسال…' : user ? (editing ? 'أرسل التعديل' : 'أرسل الخط') : 'سجّل الدخول وأرسل'}
        </Button>
        {(doc.line || doc.stops.length > 0 || details.nameAr) && (
          <Button type="button" variant="ghost" size="sm" className="w-full" onClick={startOver}>
            ابدأ خطاً جديداً
          </Button>
        )}
      </div>
    </form>
  )
}

function Sent({ home, draftId }: { home: string; draftId: number }) {
  const { cityId, editingRouteId, resume, reset } = useStudioStore()
  const { canInCity } = useAuth()
  // Only an editor's own change takes the published line off the map while it waits.
  const hidden = editingRouteId !== null && canInCity('transit.edit_routes', cityId)

  return (
    <div className="space-y-4 p-4">
      <div>
        <h2 tabIndex={-1} ref={(heading) => heading?.focus()} className="font-bold text-foreground focus:outline-none">
          وصلنا الخط، شكراً لك
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          رقم المساهمة {draftId}. {hidden ? 'أُخفي الخط من الخريطة حتى تُراجع التعديلات.' : 'يظهر على الخريطة بعد أن يراجعه المشرفون.'}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Button type="button" onClick={reset}>أضف خطاً آخر</Button>
        <Button type="button" variant="outline" onClick={resume}>عدّل ما أرسلته</Button>
        <Button asChild variant="ghost">
          <Link href={home}>العودة إلى خريطة المدينة</Link>
        </Button>
      </div>
    </div>
  )
}
