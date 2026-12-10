// Geometry helpers for the atlas data scripts: TopoJSON decoding and a
// point-in-polygon index over lon/lat features. Projected drawing helpers live
// in `scripts/lib/geo.mjs`.

import { insidePolygon } from '../../lib/geo.mjs'

/** The features of one TopoJSON object, as GeoJSON features (quantized arcs decoded). */
export function topoFeatures(topology, objectName = Object.keys(topology.objects)[0]) {
  const { scale = [1, 1], translate = [0, 0] } = topology.transform ?? {}
  const arcs = topology.arcs.map((arc) => {
    let x = 0
    let y = 0

    return arc.map(([dx, dy]) => {
      if (topology.transform) {
        x += dx
        y += dy

        return [x * scale[0] + translate[0], y * scale[1] + translate[1]]
      }

      return [dx, dy]
    })
  })
  const arcOf = (index) => (index < 0 ? [...arcs[~index]].reverse() : arcs[index])
  const ring = (indexes) => {
    const points = []
    for (const index of indexes) {
      const arc = arcOf(index)
      points.push(...(points.length ? arc.slice(1) : arc))
    }

    return points
  }
  const geometry = (g) => {
    if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.arcs.map(ring) }
    if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.arcs.map((polygon) => polygon.map(ring)) }

    return null
  }

  return topology.objects[objectName].geometries.map((g) => ({ type: 'Feature', properties: g.properties ?? {}, geometry: geometry(g) }))
}

/** The polygons of a Polygon or MultiPolygon geometry, each as [outer, ...holes]. */
export function polygonsOf(geometry) {
  if (!geometry) return []

  return geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]
}

/** Planar area of a ring in square degrees (shoelace), positive. */
function ringArea(ring) {
  let sum = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])

  return Math.abs(sum) / 2
}

/** Approximate area in km² of a lon/lat geometry (equirectangular at each polygon's latitude). */
export function areaKm2(geometry) {
  let total = 0
  for (const [outer, ...holes] of polygonsOf(geometry)) {
    const lat = outer.reduce((sum, [, y]) => sum + y, 0) / outer.length
    const km2 = 111.32 * 111.32 * Math.cos((lat * Math.PI) / 180)
    total += (ringArea(outer) - holes.reduce((sum, hole) => sum + ringArea(hole), 0)) * km2
  }

  return total
}

/**
 * A point-in-polygon index over lon/lat features: a coarse grid of cells, each
 * holding the polygons whose bounding box touches it.
 */
export function polygonIndex(features, cell = 0.1) {
  const items = []
  const grid = new Map()
  features.forEach((feature, featureIndex) => {
    for (const polygon of polygonsOf(feature.geometry)) {
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const [x, y] of polygon[0]) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
      const item = { featureIndex, polygon, box: [minX, minY, maxX, maxY] }
      items.push(item)
      for (let gx = Math.floor(minX / cell); gx <= Math.floor(maxX / cell); gx++) {
        for (let gy = Math.floor(minY / cell); gy <= Math.floor(maxY / cell); gy++) {
          const key = `${gx}:${gy}`
          if (!grid.has(key)) grid.set(key, [])
          grid.get(key).push(item)
        }
      }
    }
  })

  return {
    /** The features containing a [lon, lat] point (usually one; more where the source overlaps). */
    lookup(point) {
      const hits = new Set()
      for (const item of grid.get(`${Math.floor(point[0] / cell)}:${Math.floor(point[1] / cell)}`) ?? []) {
        const [minX, minY, maxX, maxY] = item.box
        if (point[0] < minX || point[0] > maxX || point[1] < minY || point[1] > maxY) continue
        if (insidePolygon(point, item.polygon)) hits.add(item.featureIndex)
      }

      return [...hits].map((index) => features[index])
    },
  }
}
