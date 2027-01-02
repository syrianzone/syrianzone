import { useState } from 'react'
import { useAuth } from '@/Contexts/AuthContext'
import { apiErrorMessage } from '@/Lib/api'
import { googleLoginHref } from '@/Lib/authRedirect'
import { notify } from '@/Lib/notify'
import { transitApi } from '../_lib/api'
import { toFeatureCollection } from '../_lib/studio'
import { useStudioStore } from '../_store/useStudioStore'
import { stashStudio } from './useStudioSession'

/** What stops the work from being sent, and where in the panel to fix it. */
export type StudioProblem = { field: 'line' | 'name' | 'price'; message: string }

export function studioProblem(): StudioProblem | null {
  const { doc, details } = useStudioStore.getState()
  if (!doc.line || doc.line.length < 2) return { field: 'line', message: 'ارسم مسار الخط على الخريطة أولاً' }
  if (!details.nameAr.trim()) return { field: 'name', message: 'اكتب اسم الخط بالعربية' }
  if (details.price.trim() && !/^\d+$/.test(details.price.trim())) return { field: 'price', message: 'اكتب الأجرة رقماً صحيحاً بلا كسور' }
  return null
}

export function useSubmitStudio(): { sending: boolean; submit: () => Promise<void> } {
  const { user } = useAuth()
  const [sending, setSending] = useState(false)

  const submit = async () => {
    if (!user) {
      if (!stashStudio()) {
        notify.error('تعذر حفظ ما رسمته قبل تسجيل الدخول. تحقق من إعدادات التخزين في المتصفح')
        return
      }
      window.location.href = googleLoginHref()
      return
    }

    const { cityId, doc, details, editingDraftId, editingRouteId, submitted } = useStudioStore.getState()
    setSending(true)
    try {
      const saved = await transitApi.saveStudioRoute(editingDraftId, {
        city_id: cityId,
        name_ar: details.nameAr.trim(),
        name_en: details.nameEn.trim() || null,
        price: details.price.trim() ? Number(details.price) : null,
        notes: details.notes.trim() || null,
        color_index: details.colorIndex,
        geojson: toFeatureCollection(doc, details.colorIndex),
        route_id: editingRouteId,
      })
      const id = saved.id ?? editingDraftId
      if (id !== null && id !== undefined) submitted(Number(id))
    } catch (error) {
      notify.error(apiErrorMessage(error))
    } finally {
      setSending(false)
    }
  }

  return { sending, submit }
}
