import { expect, it } from 'vitest';
import file from '../../../data/atlas-top-towns.json';
import { districts } from '../../../data/atlas-districts.json';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import { topTowns } from './topTowns';

it('knows the atlas units by their own ids', () => {
  for (const { id } of GOVERNORATES) expect(topTowns(`gov:${id}`).length, id).toBeGreaterThan(0);
  const ids = new Set(districts.map(({ id }) => `dist:${id}`));
  for (const unit of Object.keys(file.units)) expect(unit.startsWith('gov:') || ids.has(unit), unit).toBe(true);
  expect(topTowns('dist:idlib/al-mara')[0]).toEqual({ code: 'C3985', name: 'معرة النعمان', returned: 44061 });
  expect(topTowns('dist:nowhere')).toEqual([]);
});
