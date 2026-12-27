import { oneOf, type Chance } from '../microbus/chance';

/** What the two dice show, as they lie on the board. */
export type Throw = readonly [number, number];

const FACES = [1, 2, 3, 4, 5, 6] as const;

export const throwDie = (random: Chance = Math.random): number => oneOf(FACES, random);
export const throwDice = (random: Chance = Math.random): Throw => [throwDie(random), throwDie(random)];

/** Every throw there is, once, and how often it comes out of thirty-six. */
export const THROWS: readonly { dice: Throw; often: number }[] = FACES.flatMap((a) =>
  FACES.filter((b) => b <= a).map((b) => ({ dice: [a, b] as const, often: a === b ? 1 : 2 })),
);

// The numbers of the board, as they are called over it from Damascus to Aleppo. The larger is said first.
const CALLED = ['', 'يك', 'دو', 'سه', 'جهار', 'بنج', 'شيش'];
const TWICE = ['', 'هب يك', 'دوبارة', 'دوسة', 'درجي', 'دبش', 'دوشيش'];

/** What is called out for a throw. */
export function callOf([a, b]: Throw): string {
  if (a === b) return TWICE[a];
  const [large, small] = a > b ? [a, b] : [b, a];
  // Six and five have a name of their own.
  return large === 6 && small === 5 ? 'شيش بيش' : `${CALLED[large]} ${CALLED[small]}`;
}
