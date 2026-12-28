import { parseHslToken } from '@/Lib/theme';
import type { Palette, Rgb } from './scene';

/** The scene's colours, from the stage's own tokens (`liberation.css`). */
export function readPalette(stage: Element): Palette {
    const style = getComputedStyle(stage);
    const token = (name: string): Rgb => {
        const color = parseHslToken(style.getPropertyValue(`--land-${name}`));
        if (!color) throw new Error(`The colour --land-${name} is missing.`);
        return [color.r / 255, color.g / 255, color.b / 255];
    };
    const pair = (name: string) => [token(`${name}-low`), token(`${name}-high`)] as const;
    return {
        free: pair('free'), held: pair('held'), sdf: pair('sdf'), rock: pair('rock'),
        fire: token('fire'), ember: token('ember'), gold: token('gold'), apart: token('apart'), way: token('way'),
        lamp: token('lamp'), stone: token('stone'), cloud: token('cloud'), air: token('air'),
        cast: [...token('cast'), Number(style.getPropertyValue('--land-cast-depth'))],
        day: token('day'), dawn: token('dawn'), dusk: token('dusk'), sky: token('sky'), nightSky: token('night-sky'),
        shine: Number(style.getPropertyValue('--land-shine')),
    };
}
