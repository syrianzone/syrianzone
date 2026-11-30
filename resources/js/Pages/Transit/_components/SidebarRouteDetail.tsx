import { useEffect, useRef, useState } from 'react'
import { Navigation, ChevronRight, PencilLine, Plus } from 'lucide-react'
import { Link } from '@inertiajs/react'
import { useMapStore } from '../_store/useMapStore'
import { useAuth } from '@/Contexts/AuthContext'
import { SubmissionSignInPrompt } from '@/Components/auth/SubmissionSignInPrompt'
import { Button } from '@/Components/ui/button'
import { Card, CardContent } from '@/Components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog'
import { ScrollArea } from '@/Components/ui/scroll-area'
import { Separator } from '@/Components/ui/separator'
import { getRouteColor } from '../_lib/mapColors'
import type { RouteProperties } from '../_types'
import type { TransitCity } from '@/Domain/transit/types'

interface SidebarRouteDetailProps {
  route: RouteProperties
  city: TransitCity | undefined
  stops: any[]
}

function formatPriceAr(value: unknown): string {
  if (value == null) return '—'
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString('ar-SY-u-nu-latn') : '—'
}

export function SidebarRouteDetail({ route, city, stops }: SidebarRouteDetailProps) {
  const { setSelectedRouteId } = useMapStore()
  const { user } = useAuth()
  const [editAuthOpen, setEditAuthOpen] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Opening from a list card unmounts that card under focus: move focus to the
  // title of the visible copy, unless focus already sits elsewhere (e.g. the map).
  useEffect(() => {
    const title = titleRef.current
    if (!title || title.getClientRects().length === 0) return
    const active = document.activeElement
    if (active && active !== document.body) return
    title.focus({ preventScroll: true })
  }, [route?.id])

  if (!city || !route) return <div className="p-4 text-muted-foreground">المسار غير موجود</div>

  const handleBack = () => {
    setSelectedRouteId(null)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="p-4 shrink-0">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={handleBack} aria-label="رجوع للقائمة">
            <ChevronRight className="h-5 w-5" />
          </Button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white text-xs"
                style={{ backgroundColor: getRouteColor(route.colorIndex) }}
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="16" height="16" x="4" y="3" rx="2" />
                  <path d="M4 11h16" />
                  <path d="M8 15h.01" />
                  <path d="M16 15h.01" />
                  <path d="M6 19v2" />
                  <path d="M18 19v2" />
                </svg>
              </span>
              <h3 ref={titleRef} tabIndex={-1} className="font-bold text-foreground truncate focus:outline-none">{route.nameAr}</h3>
            </div>
            {route.nameEn && (
              <p className="text-xs text-muted-foreground mt-1 truncate">{route.nameEn}</p>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <Card className="p-2">
            <CardContent className="p-0">
              <p className="text-muted-foreground">سعر الركوب</p>
              <p className="font-bold text-primary">{formatPriceAr(route.priceNew)} ل.س</p>
            </CardContent>
          </Card>
          <Card className="p-2">
            <CardContent className="p-0">
              <p className="text-muted-foreground">المواقف</p>
              <p className="font-bold text-foreground">{stops.length} موقف</p>
            </CardContent>
          </Card>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2">
          {user ? (
            <Button asChild variant="outline" className="w-full gap-1.5" size="sm">
              <Link href={`/transit/studio?city=${encodeURIComponent(city.id)}&edit=${encodeURIComponent(route.id)}`}>
                <PencilLine className="h-4 w-4" aria-hidden="true" />
                <span>اقتراح تعديل المسار</span>
              </Link>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="w-full gap-1.5"
              size="sm"
              onClick={() => setEditAuthOpen(true)}
            >
              <PencilLine className="h-4 w-4" aria-hidden="true" />
              <span>اقتراح تعديل المسار</span>
            </Button>
          )}
          {user && (
            <Button asChild className="w-full gap-1.5" size="sm">
              <Link href={`/transit/studio?city=${encodeURIComponent(city.id)}`}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>إضافة مسار</span>
              </Link>
            </Button>
          )}
        </div>

        <Dialog open={editAuthOpen} onOpenChange={setEditAuthOpen}>
          <DialogContent dir="rtl" className="sm:max-w-lg">
            <DialogHeader className="text-start">
              <DialogTitle>اقتراح تعديل المسار</DialogTitle>
              <DialogDescription>
                عدّل خط المسار أو المواقف أو التعرفة في استوديو ترانزيت، وسيراجع المشرفون تعديلك قبل نشره.
              </DialogDescription>
            </DialogHeader>
            <SubmissionSignInPrompt
              message="سجّل الدخول لفتح هذا المسار في استوديو ترانزيت واقتراح تعديلاتك عليه."
              redirectPath={`/transit/studio?city=${encodeURIComponent(city.id)}&edit=${encodeURIComponent(route.id)}`}
              onCancel={() => setEditAuthOpen(false)}
            />
          </DialogContent>
        </Dialog>
      </div>

      <Separator />

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-muted-foreground">المواقف</h4>
            <span className="text-xs text-muted-foreground">{stops.length}</span>
          </div>

          {stops.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">لا توجد مواقف مسجلة لهذا الخط</p>
          ) : (
            <div className="space-y-2">
              {stops.map((stop, index) => (
                <a
                  key={stop.properties.id}
                  href={`https://www.google.com/maps/dir/?api=1&destination=${stop.geometry.coordinates[1]},${stop.geometry.coordinates[0]}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/30 hover:shadow-sm w-full"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                      {index + 1}
                    </span>
                    <div className="min-w-0 text-right">
                      <p className="text-sm font-medium text-foreground leading-snug break-words">{stop.properties.nameAr}</p>
                    </div>
                  </div>
                  <Navigation className="h-4 w-4 text-primary shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
