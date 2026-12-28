import { describe, expect, it } from 'vitest';
import { pieces } from '@/Domain/museum/collection';
import { reach } from '../turntable';
import { closeOf, entrance, halls, HANGS, HIGH, roomFor, standOf, stops, swayOf, viewOf, WIDE } from './plan';

/** A laptop, a tablet held upright and a narrow phone. */
const SCREENS = [16 / 9, 0.75, 0.46];
const inside = ([x, y, z]: readonly number[], hall: number) => Math.abs(x) < WIDE / 2 && y > 0 && y < HIGH && z < halls[hall].from && z > halls[hall].to;

describe('the plan of the halls', () => {
    it('gives every piece one stop, in the order of its era', () => {
        expect(stops.flatMap(({ thing }) => thing?.piece ?? [])).toEqual(pieces);
        halls.forEach(({ index }) => expect(stops[entrance(index)]).toEqual({ hall: index }));
        expect(stops[0]).toEqual({ hall: -1 });
    });

    it('stands every piece under the ceiling and apart from its neighbours', () => {
        for (const { from, to, things } of halls) {
            for (const { piece, mid, tall, base } of things) {
                expect(mid[1] - tall / 2, piece.id).toBeGreaterThanOrEqual(0);
                expect(Math.max(mid[1], base + tall / 2) + tall / 2, piece.id).toBeLessThan(HIGH - 0.4);
                expect(mid[2], piece.id).toBeLessThan(from);
                expect(mid[2], piece.id).toBeGreaterThanOrEqual(to);
            }
            for (const side of [-1, 1]) {
                const row = things.filter(({ mid }) => Math.sign(mid[0]) === side).sort((a, b) => b.mid[2] - a.mid[2]);
                row.slice(1).forEach((thing, i) => expect(row[i].mid[2] - row[i].wide / 2 - (thing.mid[2] + thing.wide / 2), thing.piece.id).toBeGreaterThan(0.5));
            }
        }
    });

    it('never stands the visitor in a wall or on a piece, on any screen', () => {
        for (const aspect of SCREENS) {
            for (const { hall, thing } of stops.slice(1)) {
                const name = `${thing?.piece.id ?? hall} at ${aspect.toFixed(2)}`, { pos } = viewOf({ hall, thing }, aspect);
                expect(inside(pos, hall), name).toBe(true);
                for (const other of halls[hall].things.filter(({ kind }) => kind === 'plinth' || kind === 'case')) {
                    expect(Math.hypot(pos[0] - other.mid[0], pos[2] - other.mid[2]), `${name}, by ${other.piece.id}`).toBeGreaterThan(0.75);
                }
                if (thing) expect(inside(closeOf(thing, aspect).pos, hall), `${name}, close`).toBe(true);
            }
        }
    });

    it('keeps a turning piece out of its wall, its glass and its stand, however far it is turned', () => {
        for (const thing of halls.flatMap(({ things }) => things)) {
            const { piece, kind, wide, tall } = thing, name = piece.id, most = piece.outline ? Math.PI : Math.max(reach(piece), 2 * swayOf(thing)) + (kind === 'case' ? 0.54 : kind === 'plinth' ? 0.34 : 0);
            if (kind === 'frame' || kind === 'lamp') continue;
            const { side, deep } = standOf(thing), thick = piece.outline ? wide / 2 : ((piece.deep ?? 0.25) * tall) / 2;
            for (let turn = -most; turn <= most; turn += most / 12) {
                for (const lean of [-0.32, -0.1, 0, 0.1, 0.32]) {
                    const { out, up } = roomFor(thing, turn, lean), across = piece.outline ? wide / 2 : (wide / 2) * Math.abs(Math.sin(turn));
                    if (kind === 'relief') {
                        expect(HANGS + out - across - (tall / 2) * Math.abs(Math.sin(lean)), `${name} and its wall`).toBeGreaterThan(0);
                        continue;
                    }
                    expect(up - thick * Math.abs(Math.sin(lean)) + (tall / 2) * (1 - Math.cos(lean)), `${name} and its stand`).toBeGreaterThan(-1e-9);
                    expect(across, `${name} over the edge of its stand`).toBeLessThan(deep / 2);
                    expect(wide / 2).toBeLessThan(side / 2);
                }
            }
        }
    });
});
