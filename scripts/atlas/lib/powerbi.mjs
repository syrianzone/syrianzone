// A reader for a Power BI report published with "publish to web".
//
// These are the endpoints the public viewer itself calls, read with the
// report's resource key. They are undocumented, so every call checks what it
// gets and fails loudly; the atlas never talks to them at runtime, only the
// fetch scripts do, and they write a dated snapshot that is committed.
//
// No dependencies: Node's fetch and zlib only.

/** The resource key and tenant from a `https://app.powerbi.com/view?r=…` link. */
export function parseViewUrl(viewUrl) {
  const r = new URL(viewUrl).searchParams.get('r')
  if (!r) throw new Error(`Not a Power BI view link: ${viewUrl}`)
  const decoded = JSON.parse(Buffer.from(r, 'base64').toString('utf8'))
  if (typeof decoded.k !== 'string') throw new Error('The view link carries no resource key')

  return { key: decoded.k, tenant: decoded.t }
}

async function request(url, { key, method = 'GET', body } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(key ? { 'X-PowerBI-ResourceKey': key } : {}),
      ...(body ? { 'Content-Type': 'application/json;charset=UTF-8' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error(`${method} ${url} → HTTP ${response.status}`)

  return response
}

/** Opens the report: the API host, the model, the sections and the embedded files. */
export async function openReport(viewUrl) {
  const { key } = parseViewUrl(viewUrl)
  const html = await (await request(viewUrl)).text()
  const cluster = html.match(/resolvedClusterUri\s*=\s*'([^']+)'/)?.[1]
  if (!cluster) throw new Error('resolvedClusterUri not found in the viewer page')
  const api = cluster.replace('-redirect', '-api').replace(/\/$/, '')

  const explored = await (await request(`${api}/public/reports/${key}/modelsAndExploration?preferReadOnlySession=true`, { key })).json()
  const model = explored.models?.[0]
  const exploration = explored.exploration
  if (!model || !exploration) throw new Error('modelsAndExploration returned no model')

  return {
    key,
    api,
    modelId: model.id,
    datasetId: model.dbName,
    reportId: exploration.report?.objectId,
    title: exploration.report?.displayName,
    lastRefreshTime: model.LastRefreshTime,
    refreshable: model.refreshSchedule?.isRefreshable ?? null,
    sections: exploration.sections.map((section) => section.displayName.trim()),
    resources: exploration.resourcePackages.flatMap((pkg) =>
      pkg.resourcePackage.items.map((item) => ({ packageId: pkg.resourcePackage.id, name: item.name, path: item.path })),
    ),
  }
}

/** The tables of the model: for each, its columns (not its measures). */
export async function conceptualSchema(report) {
  const body = { modelIds: [report.modelId] }
  const schema = await (await request(`${report.api}/public/reports/conceptualschema`, { key: report.key, method: 'POST', body })).json()
  const entities = schema.schemas?.[0]?.schema?.Entities
  if (!Array.isArray(entities)) throw new Error('conceptualschema returned no entities')

  return Object.fromEntries(
    entities.map((entity) => [entity.Name, entity.Properties.filter((property) => property.Column).map((property) => property.Name)]),
  )
}

/** One embedded resource (the report's TopoJSON maps), as text. */
export async function resource(report, item) {
  const path = item.path.split('/').map(encodeURIComponent).join('/')

  return (await request(`${report.api}/public/reports/resourcePackage/${item.packageId}/${path}`, { key: report.key })).text()
}

const WINDOW = 30000

/** Bit `i` of a mask that may be wider than 32 bits (JavaScript's bitwise operators are not). */
function hasBit(mask, i) {
  return Math.floor(mask / 2 ** i) % 2 === 1
}

function semanticQuery(report, entity, select, binding) {
  return {
    version: '1.0.0',
    queries: [
      {
        Query: {
          Commands: [
            {
              SemanticQueryDataShapeCommand: {
                Query: { Version: 2, From: [{ Name: 't', Entity: entity, Type: 0 }], Select: select },
                Binding: binding,
              },
            },
          ],
        },
        QueryId: '',
        ApplicationContext: { DatasetId: report.datasetId, Sources: [{ ReportId: report.reportId }] },
      },
    ],
    cancelQueries: [],
    modelId: report.modelId,
  }
}

async function runQuery(report, body) {
  const json = await (await request(`${report.api}/public/reports/querydata?synchronous=true`, { key: report.key, method: 'POST', body })).json()
  const result = json.results?.[0]?.result
  const error = result?.data?.dsr?.DataShapes?.[0]?.['odata.error'] ?? json.error
  if (error) throw new Error(`querydata failed: ${JSON.stringify(error).slice(0, 400)}`)
  const ds = result?.data?.dsr?.DS?.[0]
  if (!ds) throw new Error(`querydata returned no data set: ${JSON.stringify(json).slice(0, 400)}`)

  return ds
}

/**
 * Every row of `columns` in `entity`. The query groups on all of them and
 * counts each group on `countColumn` (a column that is never null), and a row
 * that occurs n times is returned n times, so identical rows are not merged.
 * Fails when the window truncated the result.
 */
export async function queryTable(report, entity, columns, countColumn = null) {
  const select = columns.map((name) => ({ Column: { Expression: { SourceRef: { Source: 't' } }, Property: name }, Name: `t.${name}` }))
  if (countColumn) select.push(countAggregate(countColumn))
  const binding = {
    Primary: { Groupings: [{ Projections: select.map((_, index) => index) }] },
    DataReduction: { DataVolume: 3, Primary: { Window: { Count: WINDOW } } },
    Version: 1,
  }
  const ds = await runQuery(report, semanticQuery(report, entity, select, binding))
  if (ds.RT) throw new Error(`${entity}: more than ${WINDOW} rows; the window truncated the result`)

  return decodeRows(ds, columns, { counted: Boolean(countColumn), label: entity })
}

/**
 * Decodes a data set in Power BI's compressed DSR format into records:
 *   S  (first row) the schema; `DN` names the value dictionary of a column;
 *   C  the values present in this row, in order;
 *   R  bitmask: column i repeats the previous row's value;
 *   Ø  bitmask: column i is null;
 * and a string may be an index into `ValueDicts[DN]`. With `counted`, the
 * last column is each row's count and the row is repeated that many times.
 */
export function decodeRows(ds, columns, { counted = false, label = 'query' } = {}) {
  const width = counted ? columns.length + 1 : columns.length
  const dicts = ds.ValueDicts ?? {}
  const rows = ds.PH?.[0]?.DM0 ?? []
  const schema = rows[0]?.S
  if (rows.length && !schema) throw new Error(`${label}: the first row carries no schema`)

  const out = []
  let previous = new Array(width).fill(null)
  for (const row of rows) {
    const values = row.C ?? []
    const repeat = row.R ?? 0
    const nulls = row['Ø'] ?? 0
    const current = []
    let cursor = 0
    for (let i = 0; i < width; i++) {
      if (hasBit(repeat, i)) current.push(previous[i])
      else if (hasBit(nulls, i)) current.push(null)
      else {
        let value = values[cursor++]
        const dict = schema[i]?.DN
        if (dict && typeof value === 'number') value = dicts[dict][value]
        current.push(value ?? null)
      }
    }
    const record = Object.fromEntries(columns.map((name, i) => [name, current[i]]))
    const times = counted ? current[columns.length] : 1
    if (!Number.isInteger(times) || times < 1) throw new Error(`${label}: a row has no count`)
    for (let n = 0; n < times; n++) out.push({ ...record })
    previous = current
  }

  return out
}

function countAggregate(column) {
  return {
    Aggregation: { Expression: { Column: { Expression: { SourceRef: { Source: 't' } }, Property: column } }, Function: 5 },
    Name: `Count(t.${column})`,
  }
}

/** The number of rows in `entity`, counted on a column that is never null. */
export async function countRows(report, entity, column) {
  const select = [countAggregate(column)]
  const binding = { Primary: { Groupings: [{ Projections: [0] }] }, Version: 1 }
  const ds = await runQuery(report, semanticQuery(report, entity, select, binding))
  const value = ds.PH?.[0]?.DM0?.[0]?.M0

  if (typeof value !== 'number') throw new Error(`${entity}: no row count returned`)

  return value
}
