import type { Level } from './levels';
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

// The 1,015 of them that forgive the most. Following the game's own hints wins
// every one, and somebody who does so three times in four, and anything at all the
// fourth time, still wins about nine of ten; over all the proven deals, one of two.
const FORGIVING =
  'QzwQEAJKQoCRADgAAAjYBCBhooCQAAhBIIQEobAjgAshgY0KEhQNFyABEBRFJjkBMBEQkgIAJ5kRqQDI4UAonMAMIASoEQGB' +
  'FAAJyCBAAGEiJFBMUFwYKSIQAAgynBQaKUBcAjAaQ0GYAIEBQMghATNSCQAE+KREAAkhgAAAPCs8iAhCAAkoQAKIUREGBZEQ' +
  'BCAeAJKIAUGCAICAKEppAEjAgfgERUogQMRwGgMDBFQGQAkioAJomAnEUHlkCAEAQCIgZnBABQEJrAYUQSCQGDCkyDGhqwkh' +
  'p8IFIMQghAAMA3bYwwFgGJRMAEAhBABiSCsQpISAQAvhBgAEIAACEA4iKIQHgIQyIGnjEACBBIAlhBwADDEQQgoAA0WATgDI' +
  'AmGMQDQkIhAgIKQCAFRgAmAAgHTDkAAAmdOkgACAQUBIhUCkAABhGIDBAYJw4sAFoDAGIBDgDAAIArogAMAINUAQQAECghBY' +
  'oaVARBoACJQAAAVMBAjQJImNiIIACsAYQuHRAgFCiXgIAEgAghCBIOAIABEQEQARQREEIAVAAQCAAoMIgQhLROCCDg94QA8g' +
  'gqLxoEIwY0dEwgAScDMhCGCCRIBQEGZxBSBBCBqRAIVCAAgAgeYAAAAPpiEUASApkAFAVoClCEMQIVJgqNkggAwCSBAQCrQO' +
  'AIAJAASnRbI=';

// The 2,046 of them a way was found through with the stock giving three cards at a
// time. The careless player from above wins about one of six.
const BY_THREES =
  's/wVkCZ6S82RDDloVfvbTbB5qtADZBh54q4EP+rjkAtt0e8Pv9aNHzFd8Hpbuj9IeR+StOdJv5k1q7SZ4Wg43Md+6R67FefV' +
  'NQBJye6kMehCYTjPWlwYuwpcVC07jtKarVZcAzZf01G6BLCRwrp7pSZyLyn8/r19Cx3xA8cQv/G2uurmZIgp4A9O3WWHhBfQ' +
  'JS250JJeCUW6MIPjKso6KcvUkf8mVc/xAfTna8fbTHx1ZHnxaB1oGXPV8ulkXDZBSCagZ3hkrWVfvsdF4LGdOLmm4DKg+ytj' +
  '98unJ0RqpwSNUnb90w1AmrR4ZUxBDIBWTmuJrZOp5sJ1ZmCHQByeOg+lOJYHr9QfoU3Jk6ajBcQvHL00Pv/0zqbJg0WuzkP7' +
  'gunK3Bzl/hDgZbQEWFVIWOBISHbXuB4Y+NOlhxyAZ9BELFCmCcdxCHPGhKrYotFt4HZW4orpuntN0johQZNYN0jw6FWSmgBY' +
  'tf9SZjsqCJaDbDrrWGjWPs2fynLiHf4J3+nTYk1Kid1o9UrEgDbJCO3pZFGmmUiXabkl6YVhZv1eA4sL6RtKQlSGTp9Zxy96' +
  'BrLz5VJwe+fHwugTbKP3CvOTzZZ5GmdbrKhtyXqTAKdYGAjoh+89lm2Ptqv+IyPqPGmM19I/hB47aWthrfn64Nq7SRoyo7zE' +
  'c4DNKoC1RZo=';

const numbersOf = (bits: string): readonly number[] =>
  Array.from(atob(bits), (byte, at) => [0, 1, 2, 3, 4, 5, 6, 7].filter((bit) => (byte.charCodeAt(0) >> bit) & 1).map((bit) => at * 8 + bit)).flat();

/** The numbers of the deals known to have a way through. */
export const WINNABLE: readonly number[] = numbersOf(PROVEN);

/** The deals of each level. */
export const DEALS: Record<Level, readonly number[]> = { easy: numbersOf(FORGIVING), medium: WINNABLE, hard: numbersOf(BY_THREES) };

/** The cards of a number are the same at every level; only at the hard one do they leave the stock by threes. */
export const dealNumbered = (number: number, level: Level = 'medium'): Deal => ({ ...createDeal(seeded(number)), ...(level === 'hard' && { by: 3 as const }) });

/** Any deal of this level but the one just played. */
export function anyDeal(level: Level, not?: number): number {
  const numbers = DEALS[level];
  const at = Math.floor(Math.random() * numbers.length);
  return numbers[at] === not ? numbers[(at + 1) % numbers.length] : numbers[at];
}
