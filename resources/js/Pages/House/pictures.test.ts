import { describe, expect, it } from 'vitest';
import { generationsLayout, NARROW_FRAME, WIDE_FRAME } from './generations';
import { crossed, mapLabels, overlap } from './labels';
import { landLayout } from './land';
import { buildRoster, governorateIdOf, isSitting, memberKey, type HouseMember } from './roster';
import { SEAT } from './shapes';
import { honeycomb } from './sharePicture';
import { COLUMN, gap, hallLayout, HALF_WIDTH, mapLayout, RADIUS, tileBox, type Layout, type Spot } from './tiles';

const members = buildRoster(undefined).filter(isSitting);

const narrowest = (spots: readonly Spot[]): number => Math.min(...spots.flatMap((a, i) => spots.slice(i + 1).map((b) => gap(a, b) / Math.min(a.scale ?? 1, b.scale ?? 1))));

function picturesOf(sitting: readonly HouseMember[]): Record<string, Layout> {
    const map = mapLayout(sitting);
    const groups = ['انتخابات', 'تعيين'].map((method) => sitting.filter((member) => member.selection_method === method));
    const ages = (year: number | null) => ({ wide: generationsLayout(sitting, { ...WIDE_FRAME, width: map.width, height: map.height }, year), narrow: generationsLayout(sitting, NARROW_FRAME, year) });
    return {
        map,
        land: landLayout(sitting, map),
        hall: hallLayout(groups, map),
        ages: ages(null).wide,
        'ages with the reader': ages(1986).wide,
        'ages on a phone': ages(1986).narrow,
    };
}

describe('the space between two hexagons', () => {
    it('is measured across their sides, not from corner to corner', () => {
        expect(gap({ x: 0, y: 0 }, { x: 2 * HALF_WIDTH + 3, y: 0 })).toBeCloseTo(3);
        expect(gap({ x: 0, y: 0 }, { x: 0, y: 2 * RADIUS })).toBeCloseTo(0);
        expect(gap({ x: 0, y: 0, scale: 2 }, { x: 2 * HALF_WIDTH, y: 0 })).toBeCloseTo(-HALF_WIDTH);
    });
});

describe('every picture of the Assembly', () => {
    const pictures = picturesOf(members);

    it.each(Object.keys(pictures))('%s: everyone once, with space around every hexagon', (name) => {
        const { spots } = pictures[name];
        expect(members.every((member) => spots.has(memberKey(member)))).toBe(true);
        expect(narrowest([...spots.values()])).toBeGreaterThan(2);
    });

    it.each(Object.keys(pictures))('%s: every hexagon inside the drawing', (name) => {
        const { spots, width, height } = pictures[name];
        const out = [...spots].filter(([, { x, y, scale = 1 }]) => x < HALF_WIDTH * scale - 0.01 || x > width - HALF_WIDTH * scale + 0.01 || y < RADIUS * scale - 0.01 || y > height - RADIUS * scale + 0.01);
        expect(out).toEqual([]);
    });

    it('land: every name outside the borders, apart from the others', () => {
        const land = landLayout(members, mapLayout(members));
        const labels = Object.entries(mapLabels(land, members));
        expect(labels).toHaveLength(14);
        const strips = Object.values(land.ground).flat();
        expect(labels.filter(([, { box }]) => strips.some((strip) => overlap(box, strip))).map(([id]) => id)).toEqual([]);
        expect(labels.filter(([, { box }]) => land.beam.some((strip) => overlap(box, strip))).map(([id]) => id)).toEqual(['damascus']);
        expect(labels.filter(([id, { box }]) => labels.some(([other, label]) => other !== id && overlap(box, label.box))).map(([id]) => id)).toEqual([]);
        expect(labels.filter(([, { line }]) => line).map(([id]) => id)).toEqual(['rural-damascus', 'hama']);
        const tiles = [...land.spots.values()].map(tileBox);
        expect(labels.flatMap(([id, { line }]) => (line && crossed(line, [], tiles) ? [id] : []))).toEqual([]);
    });

    it('land: every hexagon wholly inside its governorate\'s borders', () => {
        const { spots, ground } = landLayout(members, mapLayout(members));
        const over = members.filter((member) => {
            const { x, y, scale = 1 } = spots.get(memberKey(member)) as Spot;
            const strips = ground[governorateIdOf(member.governorate_ar) as string];
            return SEAT.some(([dx, dy]) => !strips.some(({ left, right, top, bottom }) => overlap({ left, right, top, bottom }, { left: x + dx * scale, right: x + dx * scale, top: y + dy * scale, bottom: y + dy * scale })));
        });
        expect(over.map((member) => member.name_ar)).toEqual([]);
    });

    it('land: room for everyone, however few the table holds', () => {
        const one = [...new Map(members.map((member) => [governorateIdOf(member.governorate_ar), member])).values()];
        [...one.map((member) => [member]), one].forEach((few) => {
            const { spots, width } = landLayout(few, mapLayout(few));
            expect(spots.size).toBe(few.length);
            spots.forEach(({ scale = 1 }) => expect((scale * COLUMN) / width).toBeGreaterThan(0.005));
        });
    });

    it('keeps its spaces when a governorate gains or loses a member', () => {
        const governorates = [...new Set(members.map((member) => governorateIdOf(member.governorate_ar)))];
        governorates.forEach((id) => {
            const own = members.filter((member) => governorateIdOf(member.governorate_ar) === id);
            [members.filter((member) => member !== own[0]), [...members, { ...own[0], member_number: 'new' }]].forEach((sitting) => {
                expect(narrowest([...mapLayout(sitting).spots.values()]), `${id} ${sitting.length}`).toBeGreaterThan(2);
            });
        });
    });

    it('keeps its spaces in a picture to share, for any number of members', () => {
        [2, 5, 7, 9, 10, 15, 16, 17, 18, 47].forEach((count) => expect(narrowest(honeycomb(count, 952, 748)), String(count)).toBeGreaterThan(2));
    });
});
