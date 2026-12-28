import { createDeal, seeded, type Deal } from './solitaire';

// Which deals can be won. Not every Klondike deal can, and nothing on the
// table says so. Every number from 0 to 4095 makes one deal (`seeded`), and a
// solver tried each of them (`solitaireSolver.testing.ts`): the ones it found a
// way through have their bit set here, 2,580 of them.

const PROVEN =
  '8/xV0Of6S82RLjtoVf/bz7B5qtGb5Bx59q6dv/rjkott0e8P/9aNHzFf8H5/vn9NeR+Tt+9Lv9m1q7T562y6/s9+6567FefX' +
  'NQDp6e7kveliZXzfWl34v2peVO+7n9aarVbcEzZ/09G6FrGZx/t7pTdyLy/+//19S5/xg9dQv/+/uurmZKsp5C/O//3nxZf4' +
  'Le2/0JffyU36uY/nq857Kcvelf9mVd/zR/X3e8ffTH1/5Hvz7h9tmXvV8vlkfDdFWCe593hk7Xd/v89V6bGdur2n6D+n+ytz' +
  '99unL8xu98SPW3b98x3g/r19ZcxjHaL3Tmu7rfep7+/17mGXZVyfOp+nOJ4Hr9Q/oW3ru6anBcZvnf80Pv/+3u7Jo8Wu7tf7' +
  'g+nO3P3l/xTgZfYGWVXs2uBI6HbXuR6Y+denpx7I59Lsr1DmCcdxOP/Hhbr56vFt5HZW5p7r/ntt1rtle/tYN3jw6FWWmhDY' +
  'tf9bZns6GJffbT/vXOzeP8+f6vLiH/493+vXZk1Kif1p9VrF/j/Lvf3tbNX2nWiXebk1/YVxZ/3+C4sb6TtLRvXGTp//1y97' +
  'lrL/9VLwe+fPxugTfP/3CvOXzdZ9mnf7ra5tyfqTBu97XGnth/89ln2Ptuv+IyPrvGvM1/r/j987aX9hr/n66N67SR46r7zO' +
  'd63PLoW3Zb8=';

/** The numbers of the deals known to have a way through. */
export const WINNABLE: readonly number[] = Array.from(atob(PROVEN), (byte, at) =>
  [0, 1, 2, 3, 4, 5, 6, 7].filter((bit) => (byte.charCodeAt(0) >> bit) & 1).map((bit) => at * 8 + bit),
).flat();

export const dealNumbered = (number: number): Deal => createDeal(seeded(number));

/** Any winnable deal but the one just played. */
export function anyDeal(not?: number): number {
  const at = Math.floor(Math.random() * WINNABLE.length);
  return WINNABLE[at] === not ? WINNABLE[(at + 1) % WINNABLE.length] : WINNABLE[at];
}
