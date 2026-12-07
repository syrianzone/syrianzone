import rawGraph from '../../_data/jisr-graph.json';
import type {
  Classification,
  Difficulty,
  JisrEdge,
  JisrEntity,
  JisrGraphData,
  JisrTargetMeta,
} from './types';

export const GRAPH_DATA = rawGraph as unknown as JisrGraphData;
export const WORLD_GEOJSON_URL = GRAPH_DATA.worldUrl;
export const START_ID = GRAPH_DATA.startId;
export const ENTITIES: readonly JisrEntity[] = GRAPH_DATA.entities;
export const EDGES: readonly JisrEdge[] = GRAPH_DATA.edges;
export const TARGETS: Readonly<Record<string, JisrTargetMeta>> = GRAPH_DATA.targets;

export const ENTITY_BY_ID: ReadonlyMap<string, JisrEntity> = new Map(
  ENTITIES.map((e) => [e.id, e]),
);

const ADJ_MAP = new Map<string, string[]>();
const SOV_ADJ_MAP = new Map<string, string[]>();
const EDGE_BY_KEY = new Map<string, JisrEdge>();

for (const entity of ENTITIES) {
  ADJ_MAP.set(entity.id, []);
  SOV_ADJ_MAP.set(entity.id, []);
}

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

for (const edge of EDGES) {
  ADJ_MAP.get(edge.from)?.push(edge.to);
  ADJ_MAP.get(edge.to)?.push(edge.from);
  EDGE_BY_KEY.set(edgeKey(edge.from, edge.to), edge);
  const fromEnt = ENTITY_BY_ID.get(edge.from);
  const toEnt = ENTITY_BY_ID.get(edge.to);
  if (fromEnt && toEnt && !fromEnt.isTerritory && !toEnt.isTerritory) {
    SOV_ADJ_MAP.get(edge.from)?.push(edge.to);
    SOV_ADJ_MAP.get(edge.to)?.push(edge.from);
  }
}

export function getNeighbors(id: string): readonly string[] {
  return ADJ_MAP.get(id) ?? [];
}

export function getSovereignNeighbors(id: string): readonly string[] {
  return SOV_ADJ_MAP.get(id) ?? [];
}

export function getEdge(a: string, b: string): JisrEdge | undefined {
  return EDGE_BY_KEY.get(edgeKey(a, b));
}

export function getTargetsForDifficulty(difficulty: Difficulty): string[] {
  return Object.entries(TARGETS)
    .filter(([, meta]) => meta.tiers.includes(difficulty))
    .map(([id]) => id);
}

/**
 * O(1) lookup of a precomputed entity classification for a target round.
 * Computed at build time using dual-graph optimality (G_sov U G_all) and
 * exact shortest simple-path pruning (eliminating dead ends).
 */
export function classifyEntity(targetId: string, entityId: string): Classification {
  const target = TARGETS[targetId];
  const entity = ENTITY_BY_ID.get(entityId);
  if (!target || !entity) return 'unrelated';
  const ch = target.cls[entity.idx];
  if (ch === 'g') return 'optimal';
  if (ch === 'y') return 'alternative';
  return 'unrelated';
}

export interface ConnectivitySnapshot {
  /** All discovered entities (always includes START_ID) currently connected to Syria. */
  connectedToSyria: Set<string>;
  /** Discovered entities not yet connected to Syria. */
  disconnected: Set<string>;
  /** Whether Syria is now connected to `targetId` through discovered entities. */
  reachedTarget: boolean;
  /** Shortest discovered path `[START_ID, ..., targetId]` once won, or null. */
  winningPath: string[] | null;
  /** Number of distinct connected components among discovered entities (excluding Syria's). */
  detachedClusterCount: number;
}

/**
 * Compute live connectivity from Syria through the currently discovered entities.
 * `discoveredIds` contains the guessed entity IDs (START_ID is always implicitly discovered).
 */
export function computeConnectivity(
  discoveredIds: Iterable<string>,
  targetId: string,
): ConnectivitySnapshot {
  const active = new Set<string>(discoveredIds);
  active.add(START_ID);

  // BFS from START_ID through active nodes; also track parent pointers to reconstruct winningPath
  const connected = new Set<string>([START_ID]);
  const parent = new Map<string, string | null>([[START_ID, null]]);
  const queue: string[] = [START_ID];
  let reachedTarget = false;
  let targetPredecessor: string | null = null;

  for (let head = 0; head < queue.length; head += 1) {
    const u = queue[head];
    for (const v of getNeighbors(u)) {
      if (v === targetId) {
        if (!reachedTarget) {
          reachedTarget = true;
          targetPredecessor = u;
        }
        continue;
      }
      if (!active.has(v) || connected.has(v)) continue;
      connected.add(v);
      parent.set(v, u);
      queue.push(v);
    }
  }

  let winningPath: string[] | null = null;
  if (reachedTarget && targetPredecessor !== null) {
    const path: string[] = [targetId];
    let cur: string | null = targetPredecessor;
    while (cur !== null) {
      path.push(cur);
      cur = parent.get(cur) ?? null;
    }
    path.reverse();
    winningPath = path;
  }

  const disconnected = new Set<string>();
  for (const id of active) {
    if (!connected.has(id)) disconnected.add(id);
  }

  // Count detached clusters
  const visitedDetached = new Set<string>();
  let detachedClusterCount = 0;
  for (const id of disconnected) {
    if (visitedDetached.has(id)) continue;
    detachedClusterCount += 1;
    const q = [id];
    visitedDetached.add(id);
    for (let h = 0; h < q.length; h += 1) {
      for (const nb of getNeighbors(q[h])) {
        if (disconnected.has(nb) && !visitedDetached.has(nb)) {
          visitedDetached.add(nb);
          q.push(nb);
        }
      }
    }
  }

  return {
    connectedToSyria: connected,
    disconnected,
    reachedTarget,
    winningPath,
    detachedClusterCount,
  };
}

function bfsDistMap(startId: string, sovereignOnly: boolean): Map<string, number> {
  const dist = new Map<string, number>([[startId, 0]]);
  const q: string[] = [startId];
  for (let h = 0; h < q.length; h += 1) {
    const u = q[h];
    const d = (dist.get(u) ?? 0) + 1;
    const nbs = sovereignOnly ? getSovereignNeighbors(u) : getNeighbors(u);
    for (const v of nbs) {
      if (!dist.has(v)) {
        dist.set(v, d);
        q.push(v);
      }
    }
  }
  return dist;
}

/**
 * Return one canonical shortest sovereign path `[START_ID, ..., targetId]`
 * for post-round educational comparison on the victory screen.
 */
export function getSampleOptimalPath(targetId: string): string[] {
  const parent = new Map<string, string | null>([[START_ID, null]]);
  const q: string[] = [START_ID];
  for (let h = 0; h < q.length; h += 1) {
    const u = q[h];
    if (u === targetId) break;
    for (const v of getSovereignNeighbors(u)) {
      if (!parent.has(v)) {
        parent.set(v, u);
        q.push(v);
      }
    }
  }
  if (!parent.has(targetId)) return [START_ID, targetId];
  const path: string[] = [];
  let cur: string | null = targetId;
  while (cur !== null) {
    path.push(cur);
    cur = parent.get(cur) ?? null;
  }
  path.reverse();
  return path;
}

/**
 * Pick the most helpful undiscovered optimal entity for a Hint.
 *
 * Strategy:
 * 1. Prefer sovereign optimal entities (so hints never force dependent territories
 *    unless genuinely required).
 * 2. Prioritize an entity that immediately closes a gap (touches the Syria-connected
 *    component AND either touches the target or a disconnected discovered cluster).
 * 3. Next, prefer an optimal entity directly adjacent to the Syria-connected frontier,
 *    closest to the target.
 * 4. Next, prefer an optimal entity touching a disconnected discovered cluster or target.
 * 5. Fallback to any remaining optimal undiscovered entity (guaranteed non-null while
 *    the round is still un-won).
 */
export function pickSmartHint(
  targetId: string,
  discoveredIds: Iterable<string>,
): string | null {
  const targetMeta = TARGETS[targetId];
  if (!targetMeta) return null;

  const discovered = new Set<string>(discoveredIds);
  const { connectedToSyria, disconnected, reachedTarget } = computeConnectivity(
    discovered,
    targetId,
  );
  if (reachedTarget) return null;

  const distToTargetSov = bfsDistMap(targetId, true);
  const distToTargetAll = bfsDistMap(targetId, false);
  const distFromSySov = bfsDistMap(START_ID, true);

  // Collect all undiscovered optimal candidates
  const allOptimal: string[] = [];
  const sovOptimal: string[] = [];
  for (const entity of ENTITIES) {
    if (entity.id === START_ID || entity.id === targetId) continue;
    if (discovered.has(entity.id)) continue;
    if (targetMeta.cls[entity.idx] !== 'g') continue;
    allOptimal.push(entity.id);
    if (!entity.isTerritory) {
      const ds = distFromSySov.get(entity.id);
      const dt = distToTargetSov.get(entity.id);
      if (ds !== undefined && dt !== undefined && ds + dt === targetMeta.optimalSov) {
        sovOptimal.push(entity.id);
      }
    }
  }

  const pool = sovOptimal.length > 0 ? sovOptimal : allOptimal;
  if (pool.length === 0) {
    // Edge case: player somehow discovered every optimal node without connecting (e.g. only missing a non-optimal bridge).
    // Find shortest path from Syria to target using fewest undiscovered nodes, and reveal its first undiscovered node.
    return findFallbackBridgeHint(targetId, discovered);
  }

  let bestId: string | null = null;
  let bestScore = -Infinity;

  for (const id of pool) {
    const nbs = getNeighbors(id);
    let touchesSyriaComp = false;
    let touchesDetached = false;
    let touchesTarget = false;
    for (const nb of nbs) {
      if (connectedToSyria.has(nb)) touchesSyriaComp = true;
      if (disconnected.has(nb)) touchesDetached = true;
      if (nb === targetId) touchesTarget = true;
    }

    const dToT = distToTargetAll.get(id) ?? 99;
    let score = 0;
    if (touchesSyriaComp && touchesTarget) score += 10000;
    else if (touchesSyriaComp && touchesDetached) score += 5000;
    else if (touchesSyriaComp) score += 2000;
    else if (touchesDetached && touchesTarget) score += 1500;
    else if (touchesDetached || touchesTarget) score += 800;

    // Tie-break: closer to target is more immediately actionable
    score -= dToT * 10;

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }

  return bestId;
}

function findFallbackBridgeHint(
  targetId: string,
  discovered: Set<string>,
): string | null {
  // 0-1 BFS from START_ID to targetId where discovered nodes have cost 0 and undiscovered have cost 1
  const dist = new Map<string, number>([[START_ID, 0]]);
  const parent = new Map<string, string | null>([[START_ID, null]]);
  const deque: string[] = [START_ID];

  while (deque.length > 0) {
    const u = deque.shift()!;
    if (u === targetId) break;
    const du = dist.get(u) ?? 0;
    for (const v of getNeighbors(u)) {
      const cost = v === targetId || v === START_ID || discovered.has(v) ? 0 : 1;
      const nd = du + cost;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        parent.set(v, u);
        if (cost === 0) deque.unshift(v);
        else deque.push(v);
      }
    }
  }

  let cur = parent.get(targetId) ?? null;
  let candidate: string | null = null;
  while (cur !== null && cur !== START_ID) {
    if (!discovered.has(cur)) candidate = cur;
    cur = parent.get(cur) ?? null;
  }
  return candidate;
}
