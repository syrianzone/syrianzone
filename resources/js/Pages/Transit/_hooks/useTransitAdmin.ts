import { useCallback, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { transitCities } from '@/Domain/transit/api'
import type { TransitCity } from '@/Domain/transit/types'
import { apiErrorMessage } from '@/Lib/api'
import { notify } from '@/Lib/notify'
import { transitApi } from '../_lib/api'
import type { ActivityLog, PublishedRoute } from '../_types/admin'

/** Everything an action may have changed: the queue, the lists, the log and the public map. */
const TOUCHED = ['admin-drafts', 'admin-routes', 'admin-route-logs', 'admin-route-geojson', 'mapData', 'routes']

export const useAdminCities = () => useQuery<TransitCity[]>({ queryKey: ['transit-cities'], queryFn: ({ signal }) => transitCities(signal), staleTime: 5 * 60_000 })

export const useAdminRoutes = (enabled: boolean) => useQuery<PublishedRoute[]>({ queryKey: ['admin-routes'], enabled, queryFn: () => transitApi.adminRoutes(), staleTime: 30_000 })

export const useAdminLogs = (enabled: boolean) => useQuery<ActivityLog[]>({ queryKey: ['admin-route-logs'], enabled, queryFn: () => transitApi.adminRouteLogs() })

/** A line's full drawing. The public map has only published lines. */
export const useRouteGeoJson = (routeId: string | null) =>
  useQuery<unknown>({ queryKey: ['admin-route-geojson', routeId], enabled: routeId !== null, queryFn: () => transitApi.routeGeoJson(routeId ?? '') })

export interface AdminActions {
  busy: boolean
  /** Do it, say so, and refresh what it touched. Null when it failed, which is already reported. */
  run: <T>(action: () => Promise<T>, done: string | ((result: T) => void)) => Promise<{ result: T } | null>
}

export function useAdminActions(): AdminActions {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  const run = useCallback<AdminActions['run']>(
    async (action, done) => {
      setBusy(true)
      try {
        const result = await action()
        if (typeof done === 'string') notify.success(done)
        else done(result)
        await Promise.all(TOUCHED.map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
        return { result }
      } catch (error) {
        notify.error(apiErrorMessage(error))
        return null
      } finally {
        setBusy(false)
      }
    },
    [queryClient],
  )

  return { busy, run }
}
