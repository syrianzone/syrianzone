import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '@/Lib/notify'
import { getGeo, GpsPermissionDeniedError, gpsAvailable, LOC_CHANGED_EVENT, resolveGps, setGeo } from '@/Domain/location/location'
import type { LngLat } from '../_lib/metric'

export type LocationStatus = 'idle' | 'loading' | 'available' | 'denied'

export interface UserLocation {
  point: LngLat | null
  status: LocationStatus
  /** Ask for a fix. Resolves to the point, or null when there is none. */
  request: () => Promise<LngLat | null>
}

/**
 * The point `Domain/location` already knows about. Transit does not own the
 * visitor's location: a fix resolved here or in the settings is one shared
 * point and every surface reads it.
 */
function stored(): LngLat | null {
  const geo = getGeo()
  return geo ? [geo.lon, geo.lat] : null
}

export function useUserLocation(): UserLocation {
  // Read after mount: the server has no stored point and hydration must match it.
  const [point, setPoint] = useState<LngLat | null>(null)
  const [status, setStatus] = useState<LocationStatus>('idle')
  const watch = useRef<number | null>(null)

  const stop = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    watch.current = null
  }, [])

  // Live updates for the dot. A failure is silent: the fix that started the
  // watch is on screen, and a refusal was reported by the request itself.
  const start = useCallback(() => {
    if (watch.current !== null || !gpsAvailable()) return
    watch.current = navigator.geolocation.watchPosition(
      (fix) => {
        setStatus('available')
        setPoint([fix.coords.longitude, fix.coords.latitude])
      },
      stop,
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 },
    )
  }, [stop])

  const request = useCallback(async () => {
    setStatus('loading')
    try {
      setGeo(await resolveGps())
      start()
      return stored()
    } catch (error) {
      // Only a refused permission is "denied"; a timeout stays retryable.
      setStatus(error instanceof GpsPermissionDeniedError ? 'denied' : 'idle')
      notify.error(error instanceof Error ? error.message : 'تعذر تحديد موقعك، تحقق من إذن الموقع في المتصفح')
      return null
    }
  }, [start])

  useEffect(() => {
    const sync = () => {
      const next = stored()
      setPoint(next)
      if (next) setStatus('available')
    }
    sync()
    window.addEventListener(LOC_CHANGED_EVENT, sync)
    return () => window.removeEventListener(LOC_CHANGED_EVENT, sync)
  }, [])

  // Only a visitor who already granted location is read on load, which shows no
  // prompt. Everyone else is asked when they press the button.
  useEffect(() => {
    if (!navigator.permissions?.query) return
    let cancelled = false
    navigator.permissions
      .query({ name: 'geolocation' })
      .then(async (permission) => {
        if (cancelled || permission.state !== 'granted') return
        setGeo(await resolveGps())
        if (!cancelled) start()
      })
      .catch(() => {
        // Unsupported permission name or no fix: nothing was on screen to explain.
      })
    return () => {
      cancelled = true
    }
  }, [start])

  useEffect(() => stop, [stop])

  return { point, status, request }
}
