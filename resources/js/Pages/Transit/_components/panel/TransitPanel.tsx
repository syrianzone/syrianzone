import { useEffect, useRef } from 'react'
import { useTransitStore } from '../../_store/useTransitStore'
import { LinesView } from './LinesView'
import { LineView } from './LineView'
import { NearbyView } from './NearbyView'
import { PlaceView } from './PlaceView'
import { TripView } from './TripView'

export function TransitPanel() {
  const view = useTransitStore((s) => s.view)
  const lastLine = useRef<string | null>(null)
  useEffect(() => {
    if (view.kind === 'line') lastLine.current = view.id
  }, [view])

  switch (view.kind) {
    case 'line':
      return <LineView id={view.id} />
    case 'place':
      return <PlaceView id={view.id} />
    case 'nearby':
      return <NearbyView />
    case 'trip':
      return <TripView />
    default:
      return <LinesView returnTo={lastLine.current} />
  }
}
