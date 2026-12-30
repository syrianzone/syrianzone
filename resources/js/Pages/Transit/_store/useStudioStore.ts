import { create } from 'zustand'
import type { LngLat } from '../_lib/metric'
import {
  fromGeoJson,
  joinLine,
  nextKey,
  reversed,
  withLine,
  withStop,
  withStopMoved,
  type KnownStop,
  type StudioDoc,
  type StudioStop,
} from '../_lib/studio'
import type { StudioDraftPayload } from '../_types/admin'

/** What a press on the map does. */
export type StudioTool = 'look' | 'draw' | 'edit' | 'stops'

export interface StudioDetails {
  nameAr: string
  nameEn: string
  price: string
  notes: string
  colorIndex: number
}

/** The line being drawn right now, before it is finished and joins the document. */
export interface Pen {
  points: number
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  finish: () => void
}

/** Work kept through the sign-in redirect. The older shape had `id` and no `stopId`. */
export interface PendingStudio extends Partial<StudioDetails> {
  cityId?: string
  drawnLine?: LngLat[] | null
  stops?: Array<{ coordinates: LngLat; nameAr: string; stopId?: string | null }>
  editingDraftId?: number | null
  editingRouteId?: string | null
}

interface StudioFields {
  cityId: string
  doc: StudioDoc
  past: StudioDoc[]
  future: StudioDoc[]
  details: StudioDetails
  tool: StudioTool
  /** Whether drawing sticks to published lines. */
  snap: boolean
  pen: Pen | null
  /** The point of the line that was pressed last, while editing it. */
  vertex: number | null
  activeStop: number | null
  editingDraftId: number | null
  /** The published line this work replaces once approved. */
  editingRouteId: string | null
  submittedDraftId: number | null
  /** Counts openings of stored work, so the map moves to each once. */
  opened: number
}

interface StudioState extends StudioFields {
  setCity: (id: string) => void
  setTool: (tool: StudioTool) => void
  setSnap: (snap: boolean) => void
  setPen: (pen: Pen | null) => void
  setVertex: (index: number | null) => void
  setActiveStop: (key: number | null) => void
  setDetails: (fields: Partial<StudioDetails>) => void
  setLine: (line: LngLat[]) => void
  finishDrawing: (piece: LngLat[]) => void
  removeVertex: () => void
  clearLine: () => void
  reverse: () => void
  addStop: (at: LngLat) => void
  /** False when the stop is already on the line. */
  attachStop: (stop: KnownStop) => boolean
  moveStop: (key: number, to: LngLat) => void
  renameStop: (key: number, nameAr: string) => void
  raiseStop: (key: number) => void
  removeStop: (key: number) => void
  undo: () => void
  redo: () => void
  open: (draft: StudioDraftPayload, cityId: string) => void
  restore: (pending: PendingStudio) => void
  submitted: (draftId: number) => void
  resume: () => void
  reset: () => void
}

const HISTORY = 100

const blank: StudioFields = {
  cityId: '',
  doc: { line: null, stops: [] },
  past: [],
  future: [],
  details: { nameAr: '', nameEn: '', price: '', notes: '', colorIndex: 0 },
  tool: 'look',
  snap: true,
  pen: null,
  vertex: null,
  activeStop: null,
  editingDraftId: null,
  editingRouteId: null,
  submittedDraftId: null,
  opened: 0,
}

/** A drawing from history, with the names typed since: undo is about the map, not the text. */
function keepingNames(target: StudioDoc, current: StudioDoc): StudioDoc {
  const typed = new Map(current.stops.map((stop) => [stop.key, stop.nameAr]))
  return {
    ...target,
    stops: target.stops.map((stop): StudioStop => {
      const nameAr = typed.get(stop.key) ?? stop.nameAr
      return nameAr === stop.nameAr ? stop : { ...stop, nameAr, stopId: null }
    }),
  }
}

export const useStudioStore = create<StudioState>((set, get) => {
  const commit = (doc: StudioDoc, fields: Partial<StudioFields> = {}) =>
    set((state) => ({ doc, past: [...state.past, state.doc].slice(-HISTORY), future: [], vertex: null, ...fields }))

  return {
    ...blank,

    setCity: (cityId) => set({ cityId }),
    setTool: (tool) => set({ tool, vertex: null }),
    setSnap: (snap) => set({ snap }),
    setPen: (pen) => set({ pen }),
    setVertex: (vertex) => set({ vertex }),
    setActiveStop: (activeStop) => set({ activeStop }),
    setDetails: (fields) => set((state) => ({ details: { ...state.details, ...fields } })),

    setLine: (line) => commit(withLine(get().doc, line)),
    finishDrawing: (piece) => {
      const { doc } = get()
      commit(withLine(doc, doc.line ? joinLine(doc.line, piece) : piece), { tool: 'edit' })
    },
    removeVertex: () => {
      const { doc, vertex } = get()
      if (vertex === null || !doc.line || doc.line.length <= 2) return
      commit(withLine(doc, doc.line.filter((_, index) => index !== vertex)))
    },
    clearLine: () => commit({ ...get().doc, line: null }, { tool: 'draw' }),
    reverse: () => commit(reversed(get().doc)),

    addStop: (at) => {
      const { doc, key } = withStop(get().doc, { coordinates: at, nameAr: '', stopId: null })
      commit(doc, { activeStop: key })
    },
    attachStop: (stop) => {
      if (get().doc.stops.some((other) => other.stopId === stop.id)) return false
      const { doc, key } = withStop(get().doc, { coordinates: stop.coordinates, nameAr: stop.nameAr, stopId: stop.id })
      commit(doc, { activeStop: key })
      return true
    },
    moveStop: (key, to) => commit(withStopMoved(get().doc, key, to)),
    // Typing is not a step of its own in the history. A renamed published stop becomes a new one.
    renameStop: (key, nameAr) =>
      set(({ doc }) => ({ doc: { ...doc, stops: doc.stops.map((stop) => (stop.key === key ? { ...stop, nameAr, stopId: null } : stop)) } })),
    raiseStop: (key) => {
      const { doc } = get()
      const index = doc.stops.findIndex((stop) => stop.key === key)
      if (index < 1) return
      const stops = [...doc.stops]
      ;[stops[index - 1], stops[index]] = [stops[index], stops[index - 1]]
      commit({ ...doc, stops })
    },
    removeStop: (key) => commit({ ...get().doc, stops: get().doc.stops.filter((stop) => stop.key !== key) }),

    undo: () =>
      set(({ doc, past, future }) => {
        const previous = past.at(-1)
        return previous ? { doc: keepingNames(previous, doc), past: past.slice(0, -1), future: [doc, ...future], vertex: null } : {}
      }),
    redo: () =>
      set(({ doc, past, future }) =>
        future.length > 0 ? { doc: keepingNames(future[0], doc), past: [...past, doc], future: future.slice(1), vertex: null } : {},
      ),

    open: (draft, cityId) => {
      const { doc, colorIndex } = fromGeoJson(draft.geojson)
      set((state) => ({
        ...blank,
        cityId,
        doc,
        details: {
          nameAr: draft.name_ar ?? '',
          nameEn: draft.name_en ?? '',
          price: draft.price != null ? String(draft.price) : '',
          notes: draft.notes ?? '',
          colorIndex: colorIndex ?? draft.color_index ?? draft.colorIndex ?? 0,
        },
        editingDraftId: draft.is_published_route ? null : (draft.id ?? null),
        editingRouteId: draft.route_id ?? null,
        opened: state.opened + 1,
      }))
    },
    restore: ({ cityId, drawnLine, stops, editingDraftId, editingRouteId, ...details }) =>
      set((state) => ({
        ...blank,
        cityId: cityId ?? state.cityId,
        doc: {
          line: drawnLine ?? null,
          stops: (stops ?? []).map(({ coordinates, nameAr, stopId }) => ({ key: nextKey(), coordinates, nameAr, stopId: stopId ?? null })),
        },
        details: { ...blank.details, ...details },
        editingDraftId: editingDraftId ?? null,
        editingRouteId: editingRouteId ?? null,
        opened: state.opened + 1,
      })),
    submitted: (submittedDraftId) => set({ submittedDraftId, tool: 'look' }),
    // Changes after sending go to the draft that was sent, not into a second one.
    resume: () => set((state) => ({ submittedDraftId: null, editingDraftId: state.submittedDraftId ?? state.editingDraftId })),
    reset: () => set((state) => ({ ...blank, cityId: state.cityId, opened: state.opened })),
  }
})
