import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '@/Lib/notify'
import type { TransitCity } from '@/Domain/transit/types'
import { canSaveCity, forgetCity, readSavedCity, saveCity } from '../_lib/savedCity'

export interface SavedCity {
  /** Undefined until the device has been asked, so the map waits for its source. */
  map: Blob | null | undefined
  available: boolean
  /** 0 to 1 while saving, null otherwise. */
  progress: number | null
  save: () => void
  forget: () => void
}

export function useSavedCity(city: TransitCity): SavedCity {
  const [map, setMap] = useState<Blob | null | undefined>(undefined)
  const [available, setAvailable] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const saving = useRef<AbortController | null>(null)

  useEffect(() => {
    let current = true
    setAvailable(canSaveCity(city.mapGroup))
    readSavedCity(city.mapGroup)
      .catch(() => null)
      .then((found) => {
        if (current) setMap(found)
      })
    return () => {
      current = false
      saving.current?.abort()
    }
  }, [city.mapGroup])

  const save = useCallback(() => {
    if (saving.current) return
    const abort = new AbortController()
    saving.current = abort
    setProgress(0)
    saveCity(city.id, city.mapGroup, setProgress, abort.signal)
      .then((saved) => {
        setMap(saved)
        notify.success('حُفظت المدينة، ويمكنك فتحها دون إنترنت')
      })
      .catch(() => {
        if (!abort.signal.aborted) notify.error('تعذر حفظ المدينة. تحقق من الاتصال ومساحة التخزين ثم أعد المحاولة')
      })
      .finally(() => {
        saving.current = null
        if (!abort.signal.aborted) setProgress(null)
      })
  }, [city.id, city.mapGroup])

  const forget = useCallback(() => {
    forgetCity(city.id, city.mapGroup)
      .then(() => {
        setMap(null)
        notify.success('حُذفت المدينة من جهازك')
      })
      .catch(() => notify.error('تعذر حذف المدينة من جهازك'))
  }, [city.id, city.mapGroup])

  return { map, available, progress, save, forget }
}
