import type maplibregl from 'maplibre-gl'

export const ARROW = 'transit-arrow'

/**
 * The direction chevron, white over the line's own colour, drawn here because
 * the basemap ships no sprite. A style swap drops images, so every layer that
 * uses it calls this when it attaches.
 */
export function ensureArrow(map: maplibregl.Map): void {
  if (map.hasImage(ARROW)) return
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return
  context.strokeStyle = '#ffffff'
  context.lineWidth = 5
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(11, 7)
  context.lineTo(21, 16)
  context.lineTo(11, 25)
  context.stroke()
  map.addImage(ARROW, context.getImageData(0, 0, size, size), { pixelRatio: 2 })
}

/** Remove what a layer component added; the map may already be gone. */
export function detach(map: maplibregl.Map, layers: readonly string[], sources: readonly string[]): void {
  try {
    for (const id of layers) if (map.getLayer(id)) map.removeLayer(id)
    for (const id of sources) if (map.getSource(id)) map.removeSource(id)
  } catch {
    // The map was removed before its layers.
  }
}
