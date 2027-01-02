import { useEffect, useRef } from 'react'
import { usePage } from '@inertiajs/react'
import { useAuth } from '@/Contexts/AuthContext'
import type { TransitCity } from '@/Domain/transit/types'
import { canModule } from '@/Lib/capabilities'
import { notify } from '@/Lib/notify'
import { transitApi } from '../_lib/api'
import { hasGaps, openingCity } from '../_lib/studio'
import { useStudioStore, type PendingStudio } from '../_store/useStudioStore'
import type { StudioDraftPayload } from '../_types/admin'

const PENDING = 'transit:studio:pending'

/** Keep the work through the sign-in redirect. False when the browser stores nothing. */
export function stashStudio(): boolean {
  const { cityId, doc, details, editingDraftId, editingRouteId } = useStudioStore.getState()
  const pending: PendingStudio = {
    cityId,
    drawnLine: doc.line,
    stops: doc.stops.map(({ coordinates, nameAr, stopId }) => ({ coordinates, nameAr, stopId })),
    ...details,
    editingDraftId,
    editingRouteId,
  }
  try {
    localStorage.setItem(PENDING, JSON.stringify(pending))
    return true
  } catch {
    return false
  }
}

function takePending(): PendingStudio | null {
  try {
    const raw = localStorage.getItem(PENDING)
    if (raw) localStorage.removeItem(PENDING)
    return raw ? (JSON.parse(raw) as PendingStudio) : null
  } catch {
    return null
  }
}

/** `?edit=` is a draft's id, always a number, or a published line's, which may be one. */
async function load(id: string): Promise<StudioDraftPayload | null> {
  const draft = /^\d+$/.test(id) ? await transitApi.studioRoute(id).catch(() => null) : null
  return draft ?? transitApi.studioRouteFromRoute(id).catch(() => null)
}

export interface StudioSession {
  /** The cities this person may draw in. */
  cities: TransitCity[]
  city: TransitCity | null
  /** The governorates a scoped editor is held to, by name. Null when unrestricted. */
  scope: string[] | null
}

/** Which city the studio is on and what work it opens with. */
export function useStudioSession(): StudioSession {
  const page = usePage<{ cities: TransitCity[] }>()
  const all = page.props.cities ?? []
  const query = new URLSearchParams(page.url.split('?')[1] ?? '')
  const editId = query.get('edit')
  const wanted = query.get('city')

  const { user, allowedTransitCities } = useAuth()
  const allowed = canModule(user?.effective_permissions, 'transit') ? allowedTransitCities() : null
  const cities = all.filter((city) => city.status === 'active' && city.bounds !== null && (allowed === null || allowed.includes(city.id)))

  const cityId = useStudioStore((state) => state.cityId)
  const restored = useRef<string | null>(null)

  useEffect(() => {
    const pending = takePending()
    if (!pending) return
    useStudioStore.getState().restore({ ...pending, cityId: cities.some((city) => city.id === pending.cityId) ? pending.cityId : undefined })
    restored.current = String(pending.editingDraftId ?? pending.editingRouteId ?? '')
    notify.success('استعدنا ما رسمته، ويمكنك إرساله الآن')
    // Mount only: this is what the visit before the sign-in left behind.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!editId || restored.current === editId) return
    const { editingDraftId, editingRouteId } = useStudioStore.getState()
    // The store outlives a visit inside the site: this work may be open already.
    if (String(editingDraftId) === editId || (editingDraftId === null && editingRouteId === editId)) return

    let current = true
    void load(editId).then((draft) => {
      if (!current) return
      if (!draft) {
        notify.error('تعذر فتح الخط للتعديل')
      } else if (!cities.some((city) => city.id === draft.city_id)) {
        // Never open it under a city it does not belong to: sending would move it there.
        notify.error(allowed ? 'هذا الخط خارج المحافظات المسموح لك بها' : 'لا خريطة لمدينة هذا الخط بعد')
      } else if (hasGaps(draft.geojson)) {
        notify.error('مسار هذا الخط من أجزاء منفصلة، ولا يمكن تعديله في الاستوديو')
      } else {
        useStudioStore.getState().open(draft, String(draft.city_id))
      }
    })
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId])

  const known = cities.map((city) => city.id)
  const asked = editId ? null : wanted
  const first = known[0]
  useEffect(() => {
    // The store as it is now: the effects above may have just opened stored work.
    const { cityId: current, setCity } = useStudioStore.getState()
    setCity(openingCity(known, { asked, current, restored: restored.current !== null }))
    // Only the visit decides: choosing another city must not return here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, first])

  return {
    cities,
    city: cities.find((city) => city.id === cityId) ?? null,
    scope: allowed === null ? null : allowed.map((id) => all.find((city) => city.id === id)?.nameAr ?? id),
  }
}
