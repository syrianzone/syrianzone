import rawChecklists from '../../../data/aman-checklist.json';
import type { AmanChecklist, AmanChecklistId } from './types';

export const AMAN_CHECKLISTS: readonly AmanChecklist[] = rawChecklists as AmanChecklist[];

const CHECKLIST_MAP = new Map<AmanChecklistId, AmanChecklist>(
  AMAN_CHECKLISTS.map((checklist) => [checklist.id, checklist]),
);

export function getAmanChecklistById(id: AmanChecklistId): AmanChecklist | undefined {
  return CHECKLIST_MAP.get(id);
}
