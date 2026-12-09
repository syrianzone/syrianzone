import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EDGES,
  ENTITIES,
  ENTITY_BY_ID,
  START_ID,
  TARGETS,
  classifyEntity,
  computeConnectivity,
  getEdge,
  getNeighbors,
  getTargetsForDifficulty,
} from './graph';
import {
  applyGiveUp,
  applyGuess,
  applyHint,
  createRound,
  isHintAvailable,
  selectTarget,
} from './engine';
import { searchEntities } from './search';
import { renderShareMapDataUrl, unwrapSeaCrossingPoints } from './renderShareMap';
import type { WorldBundle } from './worldData';
import {
  JISR_STATS_KEY,
  createEmptyStats,
  readActiveView,
  readPrefs,
  readSavedRound,
  readStats,
  recordCompletedRound,
  rememberTargetSeen,
  resetSessionStorageCache,
  writeActiveView,
  writePrefs,
  writeSavedRound,
  writeStats,
} from './storage';

describe('Jisr geographic dataset & graph invariants', () => {
  it('enforces required geopolitical rules and entity taxonomy', () => {
    expect(START_ID).toBe('SY');
    expect(ENTITY_BY_ID.has('SY')).toBe(true);
    expect(ENTITY_BY_ID.has('PS')).toBe(true);
    expect(ENTITY_BY_ID.has('IL')).toBe(false);
    expect(ENTITY_BY_ID.has('TW')).toBe(true);
    expect(ENTITY_BY_ID.has('XK')).toBe(true);
    expect(ENTITY_BY_ID.has('CY')).toBe(true);
    expect(ENTITY_BY_ID.has('SO')).toBe(true);
    expect(ENTITY_BY_ID.has('EH')).toBe(false);
    expect(ENTITY_BY_ID.has('AQ')).toBe(false);

    for (const code of ['TW', 'XK', 'VA', 'TV']) {
      expect(ENTITY_BY_ID.get(code)?.isTerritory).toBe(false);
      expect(TARGETS[code]).toBeDefined();
    }

    expect(ENTITY_BY_ID.get('GL')?.isTerritory).toBe(true);
    for (const entity of ENTITIES.filter(({ isTerritory }) => isTerritory)) {
      expect(TARGETS[entity.id]).toBeUndefined();
    }
  });

  it('keeps the graph symmetric, loop-free, and 100% reachable from Syria', () => {
    const ids = new Set(ENTITIES.map((e) => e.id));
    expect(ids.size).toBe(ENTITIES.length);

    for (const edge of EDGES) {
      expect(edge.from).not.toBe(edge.to);
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
      expect(getNeighbors(edge.from)).toContain(edge.to);
      expect(getNeighbors(edge.to)).toContain(edge.from);
    }

    const visited = new Set<string>([START_ID]);
    const queue = [START_ID];
    for (let i = 0; i < queue.length; i += 1) {
      for (const nb of getNeighbors(queue[i])) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    expect(visited.size).toBe(ENTITIES.length);
  });

  it('verifies key land borders, purposeful bridges, and absence of redundant mainland sea links', () => {
    const syNeighbors = new Set(getNeighbors('SY'));
    for (const nb of ['TR', 'IQ', 'JO', 'LB', 'PS', 'CY']) {
      expect(syNeighbors.has(nb)).toBe(true);
      expect(TARGETS[nb]).toBeUndefined();
    }
    expect(getEdge('SY', 'CY')?.type).toBe('sea_short');
    expect(getEdge('TR', 'CY')?.type).toBe('sea_short');
    expect(getEdge('CV', 'BR')?.type).toBe('sea_virtual');
    expect(getEdge('SN', 'CV')?.type).toBe('sea_virtual');
    expect(getEdge('MA', 'MR')?.type).toBe('land');
    expect(getEdge('FR', 'GB')?.type).toBe('bridge');
    expect(getEdge('BH', 'SA')?.type).toBe('bridge');
    expect(getEdge('IT', 'MT')?.type).toBe('sea_short');
    expect(getEdge('RU', 'US')?.type).toBe('sea_short');
    expect(getEdge('ES', 'MA')?.type).toBe('sea_short');
    expect(getEdge('YE', 'DJ')?.type).toBe('sea_short');
    expect(getEdge('IT', 'MC')).toBeUndefined();
    expect(getEdge('FR', 'MC')?.type).toBe('land');
    expect(getEdge('NA', 'ZW')).toBeUndefined();
    expect(getEdge('BW', 'ZM')?.type).toBe('land');

    expect(getEdge('IR', 'AE')).toBeUndefined();
    expect(getEdge('IR', 'OM')).toBeUndefined();
    expect(getEdge('IT', 'GR')).toBeUndefined();
    expect(getEdge('IT', 'AL')).toBeUndefined();
    expect(getEdge('EG', 'SA')).toBeUndefined();
    expect(getEdge('EG', 'JO')).toBeUndefined();
  });

  it('classifies multiple equal-length optimal paths fairly and prunes dead ends', () => {
    // Palestine is on the shortest route to Egypt, Jordan adds one hop.
    expect(classifyEntity('EG', 'PS')).toBe('optimal');
    expect(classifyEntity('EG', 'JO')).toBe('alternative');
    expect(classifyEntity('EG', 'BH')).toBe('unrelated');
    expect(classifyEntity('EG', 'QA')).toBe('unrelated');

    expect(classifyEntity('HU', 'RO')).toBe('optimal');
    expect(classifyEntity('HU', 'RS')).toBe('optimal');

    // Enclaves off the route must not qualify through a path that doubles back.
    expect(classifyEntity('FR', 'DE')).toBe('optimal');
    expect(classifyEntity('FR', 'IT')).toBe('alternative');
    expect(classifyEntity('FR', 'CH')).toBe('alternative');
    expect(classifyEntity('FR', 'SM')).toBe('unrelated');
    expect(classifyEntity('FR', 'VA')).toBe('unrelated');
    expect(classifyEntity('FR', 'MC')).toBe('unrelated');
    expect(classifyEntity('FR', 'PT')).toBe('unrelated');
    expect(classifyEntity('FR', 'BH')).toBe('unrelated');

    expect(classifyEntity('BR', 'CV')).toBe('optimal');
    expect(classifyEntity('BR', 'SN')).toBe('optimal');
  });
});

describe('Jisr difficulty pools & target selection', () => {
  it('populates all three difficulties and boosts rare microstates in Hard mode', () => {
    const easy = getTargetsForDifficulty('easy');
    const medium = getTargetsForDifficulty('medium');
    const hard = getTargetsForDifficulty('hard');

    expect(easy).toContain('EG');
    expect(medium).toContain('DE');
    expect(hard).toEqual(expect.arrayContaining(['VA', 'TV', 'BR']));
    expect(TARGETS.TV.hardWeight).toBeGreaterThan(TARGETS.BR.hardWeight);
    expect(hard).not.toContain('EG');
  });

  it('avoids recently played targets', () => {
    const easy = getTargetsForDifficulty('easy');
    const recent = easy.slice(0, 15);
    for (let i = 0; i < 20; i += 1) {
      const picked = selectTarget('easy', recent, () => (i + 0.3) / 20);
      expect(recent).not.toContain(picked);
    }
  });
});

describe('Jisr gameplay engine, connectivity, scoring & hints', () => {
  it('supports out-of-order cluster building and updates connectivity when bridging a gap', () => {
    let round = createRound('easy', 'HU');
    const g1 = applyGuess(round, 'RO');
    expect(g1.accepted).toBe(true);
    expect(g1.newlyConnected).toEqual([]);
    expect(g1.mergedCluster).toBe(false);
    round = g1.round;

    const g2 = applyGuess(round, 'BG');
    expect(g2.accepted).toBe(true);
    expect(g2.newlyConnected).toEqual([]);
    round = g2.round;

    const conn1 = computeConnectivity(round.guesses.map((g) => g.id), 'HU');
    expect(conn1.disconnected.has('BG')).toBe(true);
    expect(conn1.disconnected.has('RO')).toBe(true);
    expect(conn1.reachedTarget).toBe(false);

    const g3 = applyGuess(round, 'TR');
    expect(g3.accepted).toBe(true);
    expect(g3.mergedCluster).toBe(true);
    expect(g3.newlyConnected).toContain('TR');
    expect(g3.newlyConnected).toContain('BG');
    expect(g3.newlyConnected).toContain('RO');
    expect(g3.round.won).toBe(true);
    expect(g3.round.winningPath).toEqual(['SY', 'TR', 'BG', 'RO', 'HU']);
  });

  it('scales scoring x1 / x2 / x4 and verifies route efficiency for Perfect Bridge bonus', () => {
    for (const [difficulty, score] of [['easy', 125], ['medium', 250], ['hard', 500]] as const) {
      const win = applyGuess(createRound(difficulty, 'EG'), 'PS').round;
      expect(win).toMatchObject({ won: true, perfectBridge: true, score });
    }

    // Guessing both optimal branches uses one extra step and forfeits the bonus.
    let round = createRound('easy', 'HU');
    for (const country of ['RO', 'RS', 'BG', 'TR']) {
      round = applyGuess(round, country).round;
    }
    expect(round.guesses.map(({ classification }) => classification)).toEqual([
      'optimal', 'optimal', 'optimal', 'optimal',
    ]);
    expect(round).toMatchObject({ won: true, perfectBridge: false, score: 100 });

    // Iceland's shortest playable route uses 6 intermediates via Greenland (optimalAll = 7);
    // an extra green branch guess (GE) must forfeit the Perfect Bridge bonus.
    let icelandClean = createRound('medium', 'IS');
    for (const country of ['TR', 'AZ', 'RU', 'US', 'CA', 'GL']) {
      icelandClean = applyGuess(icelandClean, country).round;
    }
    expect(icelandClean).toMatchObject({ won: true, perfectBridge: true, score: 250 });

    let icelandExtra = createRound('medium', 'IS');
    for (const country of ['TR', 'AZ', 'RU', 'US', 'CA', 'GE', 'GL']) {
      icelandExtra = applyGuess(icelandExtra, country).round;
    }
    expect(icelandExtra).toMatchObject({ won: true, perfectBridge: false, score: 200 });
  });

  it('never drops score below 0 and still allows winning & hints at score 0', () => {
    let round = createRound('easy', 'EG');
    for (const bad of ['BR', 'AR', 'CL', 'PE', 'CO']) {
      round = applyGuess(round, bad).round;
    }
    expect(round.score).toBe(0);
    expect(isHintAvailable(round)).toBe(true);

    const hinted = applyHint(round);
    expect(hinted.accepted).toBe(true);
    expect(hinted.guess?.viaHint).toBe(true);
    expect(hinted.round.score).toBe(0);
    expect(hinted.round.won).toBe(true);
  });

  it('offers consecutive hints from the start of a round and stops at a win', () => {
    const initial = createRound('hard', 'TV');
    expect(isHintAvailable(initial)).toBe(true);
    const first = applyHint(initial);
    expect(first).toMatchObject({
      accepted: true,
      guess: { classification: 'optimal', viaHint: true },
      round: { hintsUsed: 1, score: 280 },
    });

    let round = first.round;
    for (let step = 0; !round.won && step < 25; step += 1) {
      const hint = applyHint(round);
      expect(hint.accepted).toBe(true);
      round = hint.round;
    }
    expect(round.won).toBe(true);
    expect(isHintAvailable(round)).toBe(false);
    expect(applyHint(round).accepted).toBe(false);
  });

  it('handles surrender with 0 points, reveals optimal path from Syria, and locks further guesses', () => {
    const round = createRound('hard', 'TV');
    const surrendered = applyGiveUp(round);

    expect(surrendered.gaveUp).toBe(true);
    expect(surrendered.won).toBe(false);
    expect(surrendered.score).toBe(0);
    expect(surrendered.perfectBridge).toBe(false);
    expect(surrendered.revealedPath).not.toBeNull();
    expect(surrendered.revealedPath?.[0]).toBe('SY');
    expect(surrendered.revealedPath?.at(-1)).toBe('TV');
    expect(isHintAvailable(surrendered)).toBe(false);

    const afterGuess = applyGuess(surrendered, 'TR');
    expect(afterGuess.accepted).toBe(false);
  });
});

describe('Jisr Arabic & English smart search', () => {
  it('matches normalized Arabic, English, aliases, typos, and territories', () => {
    const opts = { targetId: 'JP', guessedIds: new Set<string>() };

    expect(searchEntities('المانيا', opts)[0]?.entity.id).toBe('DE');
    expect(searchEntities('Germany', opts)[0]?.entity.id).toBe('DE');
    expect(searchEntities('امريكا', opts)[0]?.entity.id).toBe('US');
    expect(searchEntities('بريطانيا', opts)[0]?.entity.id).toBe('GB');
    expect(searchEntities('Czech', opts)[0]?.entity.id).toBe('CZ');
    expect(searchEntities('سعودية', opts)[0]?.entity.id).toBe('SA');
    expect(searchEntities('المانا', opts).some((r) => r.entity.id === 'DE')).toBe(true);
    expect(searchEntities('Grmany', opts).some((r) => r.entity.id === 'DE')).toBe(true);
    expect(searchEntities('هونغ كونغ', opts)[0]?.entity.id).toBe('HK');
    expect(searchEntities('ماكاو', opts)[0]?.entity.id).toBe('MO');
    expect(searchEntities('غرينلاند', opts)[0]?.entity.id).toBe('GL');
    expect(searchEntities('سوريا', opts).some((r) => r.entity.id === 'SY')).toBe(false);
    expect(searchEntities('اليابان', opts).some((r) => r.entity.id === 'JP')).toBe(false);

    // Exact match for the excluded target must not fall back to another prefix-matched country.
    const nigerOpts = { targetId: 'NE', guessedIds: new Set<string>() };
    expect(searchEntities('Niger', nigerOpts)).toEqual([]);
    expect(searchEntities('Nigeria', nigerOpts)[0]?.entity.id).toBe('NG');
    const maliOpts = { targetId: 'ML', guessedIds: new Set<string>() };
    expect(searchEntities('مالي', maliOpts)).toEqual([]);
    expect(searchEntities('ماليزيا', maliOpts)[0]?.entity.id).toBe('MY');
  });
});

describe('Jisr local storage', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
    clear: () => mem.clear(),
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    get length() {
      return mem.size;
    },
  };

  beforeEach(() => {
    mem.clear();
    resetSessionStorageCache();
    vi.stubGlobal('window', { localStorage: mockStorage });
  });

  afterEach(() => {
    resetSessionStorageCache();
    vi.unstubAllGlobals();
  });

  it('persists round state, prefs (default 2D), and zero-score completed rounds', () => {
    expect(readPrefs().mapMode).toBe('2d');
    writePrefs({ mapMode: '3d', colorBlindMode: true });
    expect(readPrefs().mapMode).toBe('3d');
    expect(readPrefs().colorBlindMode).toBe(true);

    writeStats(createEmptyStats());
    let round = createRound('easy', 'EG');
    writeSavedRound(round);
    expect(readSavedRound()?.targetId).toBe('EG');

    for (const bad of ['BR', 'AR', 'CL', 'PE']) {
      round = applyGuess(round, bad).round;
    }
    round = applyGuess(round, 'PS').round;
    expect(round.won).toBe(true);
    expect(round.score).toBe(0);

    const s1 = recordCompletedRound(round);
    expect(s1.roundsCompleted).toBe(1);
    expect(s1.totalPoints).toBe(0);
    expect(s1.reachedTargets).toContain('EG');
    expect(recordCompletedRound(round)).toEqual(s1);
    expect(recordCompletedRound(applyGiveUp(createRound('easy', 'GR')))).toEqual(s1);
    expect(readStats()).toEqual(s1);

    expect(readActiveView()).toBe('lobby');
    writeActiveView('play');
    expect(readActiveView()).toBe('play');
    writeActiveView('lobby');
    expect(readActiveView()).toBe('lobby');
  });

  it('discards corrupt recentHistory entries while preserving valid ones and recovers from getItem errors', () => {
    const validEntry = {
      id: 'round-valid-1',
      difficulty: 'medium',
      targetId: 'DE',
      score: 200,
      guessesCount: 4,
      optimalSteps: 3,
      hintsUsed: 0,
      perfectBridge: false,
      finishedAt: 1700000000000,
    };
    mem.set(
      JISR_STATS_KEY,
      JSON.stringify({
        v: 1,
        recentHistory: [
          null,
          { ...validEntry, id: 'bad-diff', difficulty: 'impossible' },
          { ...validEntry, id: 'bad-target', targetId: 'ZZ' },
          { ...validEntry, id: 'bad-score', score: -5 },
          validEntry,
        ],
      }),
    );

    const stats = readStats();
    expect(stats.recentHistory).toEqual([validEntry]);

    vi.stubGlobal('window', {
      localStorage: {
        ...mockStorage,
        getItem: () => {
          throw new Error('SecurityError');
        },
      },
    });
    expect(readStats()).toEqual(createEmptyStats());
    expect(readPrefs().mapMode).toBe('2d');
    expect(readSavedRound()).toBeNull();
    expect(readActiveView()).toBe('lobby');
  });

  it('retains session preferences and statistics in memory when storage writes fail or storage is unavailable', () => {
    // Seed initial persisted state before writes start failing (e.g. full quota).
    writePrefs({ mapMode: '2d', colorBlindMode: false, difficulty: 'easy' });
    writeStats(createEmptyStats());

    vi.stubGlobal('window', {
      localStorage: {
        ...mockStorage,
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
    });

    const p1 = writePrefs({ colorBlindMode: true });
    expect(p1.colorBlindMode).toBe(true);
    const p2 = writePrefs({ mapMode: '3d' });
    expect(p2.mapMode).toBe('3d');
    expect(p2.colorBlindMode).toBe(true);
    expect(readPrefs()).toMatchObject({ mapMode: '3d', colorBlindMode: true });

    const won = applyGuess(createRound('easy', 'EG'), 'PS').round;
    const afterWin = recordCompletedRound(won);
    expect(afterWin.roundsCompleted).toBe(1);
    expect(afterWin.totalPoints).toBe(125);

    // Starting another round reads stats and updates recentTargets without losing the unpersisted win.
    const afterNextStart = rememberTargetSeen('easy', 'GR');
    expect(afterNextStart.roundsCompleted).toBe(1);
    expect(afterNextStart.totalPoints).toBe(125);
    expect(afterNextStart.reachedTargets).toContain('EG');
    expect(afterNextStart.recentTargets.easy[0]).toBe('GR');

    // Unavailable localStorage (private mode getter throwing) also keeps session state coherent.
    resetSessionStorageCache();
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('SecurityError');
      },
    });
    writePrefs({ colorBlindMode: true });
    expect(writePrefs({ difficulty: 'hard' })).toMatchObject({
      colorBlindMode: true,
      difficulty: 'hard',
    });
  });

  it('records optimalAll-based minimum steps for Iceland and ignores stale active rounds after completion', () => {
    writeStats(createEmptyStats());
    let round = createRound('medium', 'IS');
    writeSavedRound(round);
    for (const country of ['TR', 'AZ', 'RU', 'US', 'CA', 'GL']) {
      round = applyGuess(round, country).round;
    }
    expect(round.won).toBe(true);
    expect(round.perfectBridge).toBe(true);

    // Simulate terminal round write failing while stats persistence succeeds.
    const stats = recordCompletedRound(round);
    expect(stats.recentHistory[0]).toMatchObject({
      id: round.id,
      targetId: 'IS',
      guessesCount: 6,
      optimalSteps: TARGETS.IS.optimalAll - 1,
      perfectBridge: true,
    });

    // Reloading must not resume the stale in-progress snapshot of an already-completed round.
    resetSessionStorageCache();
    expect(readSavedRound()).toBeNull();
  });
});

describe('Jisr share map projection & antimeridian sea crossings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fits wide wrap-around routes inside the canvas without clipping endpoints', () => {
    const path = [
      'SY', 'TR', 'GE', 'RU', 'US', 'MX', 'GT', 'HN', 'NI', 'CR', 'PA',
      'CO', 'BR', 'CV', 'SN', 'MR', 'DZ', 'LY', 'EG',
    ];
    let round = createRound('medium', 'EG');
    round = {
      ...round,
      won: true,
      winningPath: path,
      guesses: path.slice(1, -1).map((id, idx) => ({
        id,
        classification: 'alternative',
        viaHint: false,
        penalty: 0,
        step: idx + 1,
      })),
    };

    const pinArcs: Array<{ x: number; y: number; r: number }> = [];
    const mockCtx = {
      scale: vi.fn(),
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      setLineDash: vi.fn(),
      strokeRect: vi.fn(),
      arc: vi.fn((x: number, y: number, r: number) => {
        if (Math.abs(r - 4.4) < 0.05) {
          pinArcs.push({ x, y, r });
        }
      }),
    };
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx,
      toDataURL: () => 'data:image/png;base64,ok',
    };
    vi.stubGlobal('document', {
      createElement: () => mockCanvas,
    });

    const emptyWorld: WorldBundle = {
      countries: { type: 'FeatureCollection', features: [] },
      microstates: { type: 'FeatureCollection', features: [] },
      disputedFills: { type: 'FeatureCollection', features: [] },
      seaBridges: { type: 'FeatureCollection', features: [] },
      bridgeAnchors: { type: 'FeatureCollection', features: [] },
    };

    const width = 308;
    const height = 196;
    const url = renderShareMapDataUrl({
      world: emptyWorld,
      round,
      width,
      height,
      isDark: false,
      dpr: 1,
    });

    expect(url).toBe('data:image/png;base64,ok');
    expect(pinArcs).toHaveLength(2);
    for (const pin of pinArcs) {
      expect(pin.x).toBeGreaterThan(0);
      expect(pin.x).toBeLessThan(width);
      expect(pin.y).toBeGreaterThan(0);
      expect(pin.y).toBeLessThan(height);
    }
  });

  it('stitches and unwraps every piece of an antimeridian MultiLineString sea crossing in both directions', () => {
    const entry = {
      from: 'FJ',
      to: 'WS',
      lines: [
        [[178.5, -16.5], [179.4, -15.9], [180.0, -15.5]],
        [[-180.0, -15.5], [-176.0, -14.8], [-172.4, -13.9]],
      ],
    };

    const forward = unwrapSeaCrossingPoints(entry, { id: 'FJ', x: 178.0 }, { id: 'WS', x: 187.6 });
    expect(forward).not.toBeNull();
    expect(forward!.length).toBe(5);
    expect(forward![0][0]).toBeCloseTo(178.5, 5);
    expect(forward![forward!.length - 1][0]).toBeCloseTo(187.6, 5);
    for (let i = 1; i < forward!.length; i += 1) {
      expect(Math.abs(forward![i][0] - forward![i - 1][0])).toBeLessThan(10);
    }

    const reversed = unwrapSeaCrossingPoints(entry, { id: 'WS', x: -172.4 }, { id: 'FJ', x: -182.0 });
    expect(reversed).not.toBeNull();
    expect(reversed!.length).toBe(5);
    expect(reversed![0][0]).toBeCloseTo(-172.4, 5);
    expect(reversed![reversed!.length - 1][0]).toBeCloseTo(-181.5, 5);
    for (let i = 1; i < reversed!.length; i += 1) {
      expect(Math.abs(reversed![i][0] - reversed![i - 1][0])).toBeLessThan(10);
    }
  });
});
