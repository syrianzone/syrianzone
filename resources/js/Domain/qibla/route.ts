import { positionsBounds } from '@/Components/map/geo';
import { bearingBetween, KAABA, RADIANS, signedTurn, type Coordinates } from './bearing';

type Point = [lng: number, lat: number];

function splitAtDateLine(points: Point[]): Point[][] {
  const lines: Point[][] = [[points[0]]];
  let offset = 0;

  for (let i = 1; i < points.length; i += 1) {
    const [lng, lat] = points[i];
    const wrapped = lng - offset;
    if (Math.abs(wrapped) > 180) {
      const edge = Math.sign(wrapped) * 180;
      const [previousLng, previousLat] = points[i - 1];
      const fraction = (edge + offset - previousLng) / (lng - previousLng);
      const edgeLat = previousLat + fraction * (lat - previousLat);
      lines.at(-1)?.push([edge, edgeLat]);
      lines.push([[-edge, edgeLat]]);
      offset += edge * 2;
    }
    lines.at(-1)?.push([lng - offset, lat]);
  }

  return lines;
}

export function qiblaRoute(position: Coordinates) {
  const bearing = bearingBetween(position, KAABA);
  if (!bearing) return null;

  const startLat = position.lat * RADIANS;
  const heading = bearing.degrees * RADIANS;
  const points: Point[] = [[position.lng, position.lat]];
  const segments = Math.max(2, Math.ceil(bearing.distance / (2 * RADIANS)));

  for (let i = 1; i < segments; i += 1) {
    const distance = bearing.distance * i / segments;
    const lat = Math.asin(Math.sin(startLat) * Math.cos(distance) + Math.cos(startLat) * Math.sin(distance) * Math.cos(heading));
    const delta = Math.atan2(
      Math.sin(heading) * Math.sin(distance) * Math.cos(startLat),
      Math.cos(distance) - Math.sin(startLat) * Math.sin(lat),
    ) / RADIANS;
    const previous = points[i - 1][0];
    points.push([previous + signedTurn(previous, position.lng + delta), lat / RADIANS]);
  }

  const lastLng = points[points.length - 1][0];
  points.push([lastLng + signedTurn(lastLng, KAABA.lng), KAABA.lat]);
  return { lines: splitAtDateLine(points), bounds: positionsBounds(points) ?? undefined };
}
