// What a night is about, and so what the family needs before the moon goes down.
import { shuffle } from '@/Domain/games/cards';
import type { Chance } from '../microbus/chance';
import { NEWS, type News, type Pace } from './levels';
import { LIMIT, THINGS, THING_IDS, type ThingId } from './things';

export interface Story {
  title: string;
  /** The first is what the title is about. */
  wants: readonly [ThingId, ...ThingId[]];
}

const STORIES: readonly Story[] = [
  { title: 'الغسيل صار جبل!', wants: ['washer', 'pump', 'heater', 'iron'] },
  { title: 'العرس الليلة!', wants: ['iron', 'dryer', 'heater', 'phones', 'lift'] },
  { title: 'المباراة الليلة!', wants: ['tv', 'kettle', 'phones', 'fridge'] },
  { title: 'جايينا ضيوف!', wants: ['kettle', 'fridge', 'lift', 'iron'] },
  { title: 'الدوام بكرا بكّير!', wants: ['iron', 'heater', 'phones', 'washer'] },
  { title: 'بكرا الفحص!', wants: ['phones', 'kettle', 'iron', 'heater'] },
  { title: 'تعزيلة البيت!', wants: ['washer', 'pump', 'heater', 'fridge'] },
  { title: 'آخر حلقة الليلة!', wants: ['tv', 'kettle', 'fridge', 'phones'] },
  { title: 'المسافر رجع!', wants: ['lift', 'heater', 'kettle', 'phones', 'washer'] },
  { title: 'الخزان فاضي!', wants: ['pump', 'heater', 'washer', 'kettle'] },
  { title: 'عيد ميلاد تيتة!', wants: ['kettle', 'tv', 'lift', 'dryer'] },
  { title: 'جايين يخطبوا!', wants: ['iron', 'dryer', 'kettle', 'lift', 'fridge'] },
  { title: 'المونة بالبراد!', wants: ['fridge', 'kettle', 'pump', 'phones'] },
  { title: 'بكرا العيد!', wants: ['washer', 'iron', 'dryer', 'heater', 'kettle'] },
];

/** The things that come with each news. */
const BRINGS: Record<News, readonly ThingId[]> = {
  plug: ['phones', 'washer'],
  breaker: ['kettle', 'heater'],
  iron: ['iron'],
  lift: ['lift'],
  pump: ['pump'],
  battery: ['battery', 'tv'],
  surge: ['fridge'],
  neighbour: [],
  dryer: ['dryer'],
};

export interface Night {
  title: string;
  /** In the order of the bar. */
  needs: readonly ThingId[];
  /** Seconds until the moon is down. */
  seconds: number;
  /** Whether there is a battery in the house. */
  battery: boolean;
}

const known = (met: number): ThingId[] => NEWS.slice(0, met).flatMap((news) => BRINGS[news]);

/** The first night is a quiet one. */
export const FIRST: Story = { title: 'أول ليلة!', wants: ['phones', 'washer'] };

/** The stories that can be told with what has been met. */
export const storiesOf = ({ met }: Pick<Pace, 'met'>): Story[] => STORIES.filter(({ wants: [about] }) => known(met).includes(about));

/** The least time all of it takes: as long as the longest, or as the breaker lets through. */
export function leastTime(needs: readonly ThingId[]): number {
  const longest = Math.max(...needs.map((id) => THINGS[id].seconds));
  const drawn = needs.reduce((sum, id) => sum + THINGS[id].amps * THINGS[id].seconds, 0);
  return Math.max(longest, drawn / (LIMIT * 0.8));
}

const middle = ([from, to]: readonly [number, number]): number => (from + to) / 2;

export function nightOf({ met, news, needs: count, slack, ...pace }: Pace, story: Story, random: Chance): Night {
  const all = known(met);
  const needed = (ids: readonly ThingId[]): ThingId[] => ids.filter((id) => id !== 'battery');
  const here = needed(all);
  const first = news ? needed(BRINGS[news]) : [];
  const [about, ...rest] = story.wants;
  const wanted = shuffle(rest.filter((id) => here.includes(id)), random);
  const needs = [...new Set([...first, about, ...wanted, ...shuffle(here, random)])].slice(0, count);
  const share = middle(pace.stays) / (middle(pace.stays) + middle(pace.away));
  // The town's water keeps its own hours.
  const water = needs.includes('pump') ? 8 : 0;
  return {
    title: story.title,
    needs: THING_IDS.filter((id) => needs.includes(id)),
    seconds: (leastTime(needs) * slack) / share + water + middle(pace.away),
    battery: all.includes('battery'),
  };
}
