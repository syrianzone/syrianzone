import rawSimulator from '../../../data/aman-simulator.json';
import { SIMULATOR_STORAGE_KEY } from './storage';
import { AMAN_SIMULATOR_ROUND_SIZE } from './tracks';
import type {
  AmanSavedSimulatorRun,
  AmanSimulatorAnswerRecord,
  AmanSimulatorScenario,
} from './types';

export const AMAN_SIMULATOR_SCENARIOS: readonly AmanSimulatorScenario[] = (
  rawSimulator as AmanSimulatorScenario[]
)
  .slice()
  .sort((a, b) => a.order - b.order);

const SIMULATOR_MAP = new Map<string, AmanSimulatorScenario>(
  AMAN_SIMULATOR_SCENARIOS.map((scenario) => [scenario.id, scenario]),
);

export function getAmanSimulatorScenarioById(id: string): AmanSimulatorScenario | undefined {
  return SIMULATOR_MAP.get(id);
}

export function readSimulatorRun(): AmanSavedSimulatorRun | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SIMULATOR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AmanSavedSimulatorRun>;
    if (!Array.isArray(parsed.answers)) return null;

    const seenScenarios = new Set<string>();
    const validAnswers = parsed.answers.filter(
      (a): a is AmanSimulatorAnswerRecord => {
        if (
          !a ||
          typeof a.scenarioId !== 'string' ||
          !SIMULATOR_MAP.has(a.scenarioId) ||
          seenScenarios.has(a.scenarioId) ||
          typeof a.isSafe !== 'boolean' ||
          typeof a.riskImpact !== 'number'
        ) {
          return false;
        }
        seenScenarios.add(a.scenarioId);
        return true;
      },
    );

    const maxIndex = Math.max(0, AMAN_SIMULATOR_SCENARIOS.length - 1);
    const currentIndex =
      typeof parsed.currentIndex === 'number'
        ? Math.max(0, Math.min(maxIndex, Math.trunc(parsed.currentIndex)))
        : 0;
    const phase =
      parsed.phase === 'playing' || parsed.phase === 'feedback' || parsed.phase === 'results'
        ? parsed.phase
        : 'playing';

    return {
      currentIndex,
      answers: validAnswers,
      phase,
      resultSubmitted: Boolean(parsed.resultSubmitted),
    };
  } catch {
    return null;
  }
}

export function isResumableSimulatorRun(saved: AmanSavedSimulatorRun | null): boolean {
  if (!saved || saved.answers.length === 0) return false;
  if (saved.resultSubmitted || saved.phase === 'results') return false;
  if (saved.answers.length < AMAN_SIMULATOR_ROUND_SIZE) return true;
  return saved.answers.length === AMAN_SIMULATOR_ROUND_SIZE && saved.phase === 'feedback';
}

export function resolveSimulatorResumeTarget(saved: AmanSavedSimulatorRun): {
  index: number;
  phase: 'app' | 'feedback';
} {
  const maxIndex = Math.max(0, AMAN_SIMULATOR_SCENARIOS.length - 1);
  const clampedSavedIndex = Math.max(0, Math.min(maxIndex, saved.currentIndex));
  const scenarioAtSavedIndex = AMAN_SIMULATOR_SCENARIOS[clampedSavedIndex];
  const hasAnswerForSavedIndex =
    scenarioAtSavedIndex !== undefined &&
    saved.answers.some((entry) => entry.scenarioId === scenarioAtSavedIndex.id);

  if (saved.phase === 'feedback' && hasAnswerForSavedIndex) {
    return { index: clampedSavedIndex, phase: 'feedback' };
  }

  const firstUnansweredIndex = AMAN_SIMULATOR_SCENARIOS.findIndex(
    (scenario) => !saved.answers.some((entry) => entry.scenarioId === scenario.id),
  );

  if (firstUnansweredIndex >= 0) {
    return { index: firstUnansweredIndex, phase: 'app' };
  }

  return { index: maxIndex, phase: 'feedback' };
}
