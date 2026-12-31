import { describe, expect, it } from 'vitest';
import { crossed, mapLabels, overlap } from './labels';
import { landLayout } from './land';
import { buildRoster, governorateIdOf, memberKey, type HouseMember } from './roster';
import { mapLayout, tileBox, type Spot } from './tiles';

const members = buildRoster(undefined).filter((member) => member.status === 'active');
const without = (id: string): HouseMember[] => {
    const leaving = members.findIndex((member) => governorateIdOf(member.governorate_ar) === id);
    return members.filter((_, i) => i !== leaving);
};
const plus = (id: string): HouseMember[] => {
    const one = members.find((member) => governorateIdOf(member.governorate_ar) === id) as HouseMember;
    return [...members, { ...one, member_number: 'new', name_ar: 'عضو جديد' }];
};

/** Names over a tile, names over a name, and governorates without a name. */
function clashes(sitting: readonly HouseMember[]): string[] {
    const map = mapLayout(sitting);
    const labels = Object.entries(mapLabels(map, sitting));
    const tiles = [...map.spots.values()].map(tileBox);
    return [
        ...Object.keys(map.areas).filter((id) => !labels.some(([other]) => other === id)).map((id) => `${id} has no name`),
        ...labels.filter(([, { box }]) => tiles.some((tile) => overlap(box, tile))).map(([id]) => `${id} covers a tile`),
        ...labels.filter(([id, { box }]) => labels.some(([other, label]) => other !== id && overlap(box, label.box))).map(([id]) => `${id} meets a name`),
    ];
}

describe('the names on the map', () => {
    it('stand clear of every tile and of each other', () => {
        expect(clashes(members)).toEqual([]);
    });

    it('stay clear when a governorate gains or loses a member', () => {
        const governorates = Object.keys(mapLayout(members).areas);
        expect(governorates.flatMap((id) => [...clashes(without(id)).map((clash) => `−1 ${id}: ${clash}`), ...clashes(plus(id)).map((clash) => `+1 ${id}: ${clash}`)])).toEqual([]);
    });

    it('are all there, on the map and on the land, after many members left', () => {
        const nameless = Array.from({ length: 12 }, (_, round) => {
            const order = members.map((member, i) => ({ member, at: Math.abs(Math.sin((i + 1) * 97.13 * (round + 1)) * 1e4) % 1 })).sort((a, b) => a.at - b.at);
            const sitting = order.slice(0, 203 - round).map(({ member }) => member);
            const map = mapLayout(sitting);
            return [map, landLayout(sitting, map)].flatMap((layout) => {
                const labels = mapLabels(layout, sitting);
                return Object.keys(map.areas).filter((id) => !labels[id]).map((id) => `${sitting.length} members: ${id}`);
            });
        });
        expect(nameless.flat()).toEqual([]);
    });

    it('gives a line only to Hama and Raqqa, and neither passes behind a tile', () => {
        const map = mapLayout(members);
        const labels = mapLabels(map, members);
        const lined = Object.entries(labels).flatMap(([id, { line }]) => (line ? [{ id, line }] : []));
        expect(lined.map(({ id }) => id).sort()).toEqual(['hama', 'raqqa']);
        const tiles = members.map((member) => ({ id: governorateIdOf(member.governorate_ar), box: tileBox(map.spots.get(memberKey(member)) as Spot) }));
        lined.forEach(({ id, line }) => expect(crossed(line, [], tiles.filter((tile) => tile.id !== id).map(({ box }) => box)), id).toBe(0));
    });
});
