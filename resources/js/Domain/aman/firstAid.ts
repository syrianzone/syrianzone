import rawFirstAid from '../../../data/aman-first-aid.json';
import type { AmanFirstAidId, AmanFirstAidScenario } from './types';

export const AMAN_FIRST_AID: readonly AmanFirstAidScenario[] =
  rawFirstAid as AmanFirstAidScenario[];

const FIRST_AID_MAP = new Map<AmanFirstAidId, AmanFirstAidScenario>(
  AMAN_FIRST_AID.map((item) => [item.id, item]),
);

export function getAmanFirstAidById(id: AmanFirstAidId): AmanFirstAidScenario | undefined {
  return FIRST_AID_MAP.get(id);
}
