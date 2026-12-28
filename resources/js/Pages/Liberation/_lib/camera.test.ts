import { describe, expect, it } from 'vitest';
import { LAND_BOX } from '@/Domain/liberation/clock';
import { CAMERA } from '@/Domain/liberation/story';
import { AT_REST, dragged, onScreen, viewMatrix, type Hand, type View } from './camera';

const MIDDLE = [LAND_BOX[0] + LAND_BOX[2] / 2, LAND_BOX[1] + LAND_BOX[3] / 2] as const;
const CORNERS = [[-250, 180], [-240, -40], [-120, -150], [60, -190], [250, -230], [240, -60], [0, 0], [-60, 130], [90, 90]] as const;

function where(view: View, hand: Hand, [width, height]: readonly [number, number], [x, y]: readonly [number, number]) {
    const seen = { ...view, far: view.far * hand.zoom, pitch: view.pitch + hand.pitch, turn: view.turn + hand.turn };
    const at = onScreen(viewMatrix(seen, MIDDLE, width / height, [hand.x, hand.y]), x, 0, y);
    if (!at) throw new Error('behind the eye');
    return { x: at.x * width, y: at.y * height };
}

describe('the camera', () => {
    it('puts the point it looks at in the middle, and a slide moves it', () => {
        const view = { x: MIDDLE[0], y: MIDDLE[1], far: 900, pitch: 50, turn: 20 };
        expect(where(view, AT_REST, [1000, 800], [0, 0])).toEqual({ x: expect.closeTo(500), y: expect.closeTo(400) });
        expect(where(view, { ...AT_REST, x: 0.5, y: 0.5 }, [1000, 800], [0, 0])).toEqual({ x: expect.closeTo(750), y: expect.closeTo(200) });
    });

    it.each([['laptop', [1366, 704]], ['phone', [390, 780]]] as const)('moves the land with the hand on a %s, never against it', (_, screen) => {
        for (const view of [CAMERA[0], CAMERA[CAMERA.length - 1]]) {
            for (const [dx, dy] of [[80, 0], [-80, 0], [0, 60], [0, -60]]) {
                const hand = dragged(AT_REST, dx, dy, screen[0], screen[1]);
                for (const corner of CORNERS) {
                    const [from, to] = [where(view, AT_REST, screen, corner), where(view, hand, screen, corner)];
                    const along = dx ? (to.x - from.x) * Math.sign(dx) : (to.y - from.y) * Math.sign(dy);
                    expect(along, `${corner} by ${dx},${dy}`).toBeGreaterThan(-1);
                }
            }
        }
    });

    it('keeps a long drag within reach', () => {
        const hand = dragged(AT_REST, 9000, -9000, 1000, 800);
        expect(Math.abs(hand.x)).toBeLessThan(1);
        expect(Math.abs(hand.y)).toBeLessThan(1);
        expect(hand.pitch).toBeGreaterThanOrEqual(-40);
    });
});
