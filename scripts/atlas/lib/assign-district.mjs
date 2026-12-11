// Assigns a lon/lat point to its official district, against the committed
// district polygons (storage/app/seed_data/atlas/districts.geojson, written by
// `build-geometry.mjs --districts`). One rule for every point the atlas places:
//
//   - inside exactly one district: that district;
//   - inside none: the nearest district, when it is within 2 km (a point on a
//     border, or on a coast or a frontier the simplified edge cuts off);
//   - otherwise, or inside more than one: no district, and the caller fails.
//
// Distances are measured on a local equirectangular projection around the
// point, which is exact to well under a metre at 2 km.

import { distanceToRings } from '../../lib/geo.mjs'
import { polygonIndex, polygonsOf } from './geometry.mjs'

export const NEAREST_WITHIN_KM = 2

const KM_PER_DEGREE_LAT = 110.574
const KM_PER_DEGREE_LON_AT_EQUATOR = 111.32

/** The box of a feature's outer rings, [minLon, minLat, maxLon, maxLat]. */
function boxOf(feature) {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [outer] of polygonsOf(feature.geometry)) {
    for (const [x, y] of outer) {
      box[0] = Math.min(box[0], x)
      box[1] = Math.min(box[1], y)
      box[2] = Math.max(box[2], x)
      box[3] = Math.max(box[3], y)
    }
  }

  return box
}

/**
 * An assigner over district features (`properties.id` is the district id).
 * `assign([lon, lat])` returns `{ id, match: 'inside' | 'nearest', km }`, or
 * `{ id: null, reason }` when the rule above assigns nothing.
 */
export function districtAssigner(geojson, { nearestWithinKm = NEAREST_WITHIN_KM } = {}) {
  const features = geojson.features
  const index = polygonIndex(features)
  const boxes = features.map(boxOf)

  /** Distance in km from a point to a feature's edges. */
  const kmTo = ([lon, lat], feature) => {
    const kx = KM_PER_DEGREE_LON_AT_EQUATOR * Math.cos((lat * Math.PI) / 180)
    const local = ([x, y]) => [(x - lon) * kx, (y - lat) * KM_PER_DEGREE_LAT]
    const rings = polygonsOf(feature.geometry).flatMap((polygon) => polygon.map((ring) => ring.map(local)))

    return distanceToRings([0, 0], rings)
  }

  return {
    assign(point, { governorate = null } = {}) {
      const [lon, lat] = point
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || (lon === 0 && lat === 0)) return { id: null, reason: 'no coordinates' }
      const allowed = (feature) => governorate === null || feature.properties.governorate === governorate

      const hits = index.lookup(point).filter(allowed)
      if (hits.length === 1) return { id: hits[0].properties.id, match: 'inside', km: 0 }
      if (hits.length > 1) return { id: null, reason: `inside ${hits.map((f) => f.properties.id).join(' and ')}` }

      // A margin of 2 km in degrees, generous at Syria's latitudes.
      const margin = nearestWithinKm / 80
      let best = null
      features.forEach((feature, i) => {
        if (!allowed(feature)) return
        const [minX, minY, maxX, maxY] = boxes[i]
        if (lon < minX - margin || lon > maxX + margin || lat < minY - margin || lat > maxY + margin) return
        const km = kmTo(point, feature)
        if (!best || km < best.km) best = { id: feature.properties.id, km }
      })
      if (best && best.km <= nearestWithinKm) return { id: best.id, match: 'nearest', km: Math.round(best.km * 1000) / 1000 }

      const scope = governorate === null ? 'district' : `district of ${governorate}`

      return { id: null, reason: best ? `${best.km.toFixed(1)} km from ${best.id}, the nearest ${scope}` : `far from every ${scope}` }
    },
  }
}
