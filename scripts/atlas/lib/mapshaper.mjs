// A thin wrapper over mapshaper's Node API for the atlas geometry scripts.
// Only build scripts import it; mapshaper never reaches the bundle.

import mapshaper from 'mapshaper'

/**
 * Runs a mapshaper command line against in-memory files and returns every
 * file the commands write (`-o name.json`), parsed. Inputs may be objects or
 * JSON text.
 */
export async function runMapshaper(commands, inputs) {
  const files = Object.fromEntries(
    Object.entries(inputs).map(([name, value]) => [name, typeof value === 'string' ? value : JSON.stringify(value)]),
  )
  const output = await mapshaper.applyCommands(commands, files)

  return Object.fromEntries(Object.entries(output).map(([name, value]) => [name, JSON.parse(String(value))]))
}

/** A FeatureCollection from mapshaper output, which writes a bare geometry collection for attribute-free layers. */
export function featuresOf(output) {
  if (output.type === 'FeatureCollection') return output.features
  if (output.type === 'GeometryCollection') return output.geometries.map((geometry) => ({ type: 'Feature', properties: {}, geometry }))

  return [{ type: 'Feature', properties: {}, geometry: output }]
}
