import { create } from 'zustand'
import type { LngLat } from '../_lib/metric'

/** One end of a trip. `mine` marks the visitor's own location, which no URL may carry. */
export interface Endpoint {
  coordinates: LngLat
  label: string
  mine?: boolean
}

/** What the panel shows, and so what the map is about. */
export type View =
  | { kind: 'lines' }
  | { kind: 'line'; id: string }
  | { kind: 'place'; id: string }
  | { kind: 'nearby' }
  | { kind: 'trip' }

export type End = 'from' | 'to'

interface TransitState {
  view: View
  from: Endpoint | null
  to: Endpoint | null
  /** The end the next press on the map sets. */
  picking: End | null
  /** The chosen option of the planned trip. */
  tripId: string | null
  /** A searched address or landmark, pinned on the map. */
  spot: Endpoint | null
  open: (view: View) => void
  setEnd: (end: End, value: Endpoint | null) => void
  swapEnds: () => void
  pick: (end: End | null) => void
  chooseTrip: (id: string) => void
  setSpot: (spot: Endpoint | null) => void
  restore: (state: Pick<TransitState, 'view' | 'from' | 'to'>) => void
}

export const useTransitStore = create<TransitState>((set) => ({
  view: { kind: 'lines' },
  from: null,
  to: null,
  picking: null,
  tripId: null,
  spot: null,
  open: (view) => set({ view, picking: null, spot: null }),
  setEnd: (end, value) =>
    set({ [end]: value, picking: null, tripId: null, spot: null, view: { kind: 'trip' } } as Partial<TransitState>),
  swapEnds: () => set((s) => ({ from: s.to, to: s.from, tripId: null })),
  pick: (picking) => set({ picking }),
  chooseTrip: (tripId) => set({ tripId }),
  setSpot: (spot) => set({ spot }),
  restore: ({ view, from, to }) => set({ view, from, to, picking: null, tripId: null, spot: null }),
}))
