import { describe, expect, it } from 'vitest';
import geometry from '../../../../data/atlas-map.json';
import { MILESTONES, NOT_DRAWN, OPERATORS, STATS } from './facts';
import { MEASURE_ORDER, UNITS, VALUES, compareUnits, placeOf } from './measures';
import { LINKS } from './network';
import { CHECKED_ON, DATASETS, REPORT_ORDER, SOURCES, citationNumber, reportOf, type DatasetId, type SourceId } from './sources';

type Cited = { sources?: readonly SourceId[]; datasets?: readonly DatasetId[] };
const FACTS: Cited[] = [...LINKS, ...OPERATORS, ...MILESTONES, ...STATS, NOT_DRAWN];

describe('the telecom facts', () => {
    it('cite at least one source each', () => {
        for (const fact of FACTS) expect((fact.sources?.length ?? 0) + (fact.datasets?.length ?? 0), JSON.stringify(fact)).toBeGreaterThan(0);
    });

    it('use every report listed', () => {
        const used = new Set(FACTS.flatMap((fact) => fact.sources ?? []));
        expect(Object.keys(SOURCES).filter((id) => !used.has(id as SourceId))).toEqual([]);
    });

    it('number the sources from 1, datasets first, reports newest first', () => {
        const ids = [...DATASETS.map((dataset) => dataset.id), ...REPORT_ORDER];
        expect(ids.map(citationNumber)).toEqual(ids.map((_, index) => index + 1));
        const dates = REPORT_ORDER.map((id) => reportOf(id).date);
        expect(dates).toEqual([...dates].sort().reverse());
        expect(dates[0] <= CHECKED_ON).toBe(true);
    });

    it('date a link no later than its newest report', () => {
        for (const link of LINKS) {
            if (link.asOf === null) continue;
            expect(link.sources.map((id) => reportOf(id).date).sort().at(-1), link.id).toBe(link.asOf);
        }
    });

    it('place every link on the map', () => {
        const governorates = new Set(geometry.governorates.map((shape) => shape.id));
        for (const link of LINKS) {
            expect(link.governorates.every((id) => governorates.has(id)), link.id).toBe(true);
            expect(Boolean(link.path) !== Boolean(link.places), link.id).toBe(true);
        }
    });
});

describe('the telecom measures', () => {
    it('put the best first: high speed, short latency, no figure last', () => {
        for (const measure of MEASURE_ORDER) {
            const ids = UNITS.filter((unit) => unit.level === 'district').map((unit) => unit.id).sort((a, b) => compareUnits(measure, a, b));
            const values = ids.map((id) => VALUES[measure][id]);
            const known = values.filter((value) => value !== undefined);
            expect(values.slice(0, known.length)).toEqual(known);
            expect(known).toEqual([...known].sort((a, b) => (measure.endsWith('latency') ? a - b : b - a)));
        }
    });

    it('rank a unit within its level', () => {
        const damascus = UNITS.find((unit) => unit.id === 'gov:damascus')!;
        expect(placeOf('mobile_download', damascus)).toEqual({ rank: 1, of: 14 });
    });
});
