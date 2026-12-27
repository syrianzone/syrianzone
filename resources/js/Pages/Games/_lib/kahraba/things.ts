// What the family wants to run while there is power, and what each of them asks for.

export type RoomId = 'salon' | 'bed' | 'kitchen' | 'bath' | 'stairs' | 'balcony';

export const THING_IDS = ['phones', 'washer', 'kettle', 'heater', 'iron', 'lift', 'pump', 'battery', 'tv', 'fridge', 'dryer'] as const;
export type ThingId = (typeof THING_IDS)[number];

export interface Thing {
  name: string;
  /** Its name is a she, and so are the words about it. */
  she?: true;
  room: RoomId;
  /** What it draws. The breaker holds `LIMIT`. */
  amps: number;
  /** Seconds of power until it is done. */
  seconds: number;
  /** Strong current burns it. */
  delicate?: true;
  /** It works only while the town's water is on. */
  wet?: true;
  /** It stays on when it is done, and burns the shirt if nobody pulls it out. */
  minded?: true;
  /** The share it loses with each second without power. */
  cools?: number;
  /** The battery can run it in the dark. */
  small?: true;
}

export const LIMIT = 10;

export const THINGS: Readonly<Record<ThingId, Thing>> = {
  phones: { name: 'الموبايلات', she: true, room: 'salon', amps: 1, seconds: 14, small: true },
  tv: { name: 'التلفزيون', room: 'salon', amps: 1, seconds: 16, delicate: true, small: true },
  washer: { name: 'الغسالة', she: true, room: 'bath', amps: 4, seconds: 13 },
  heater: { name: 'القاظان', room: 'bath', amps: 5, seconds: 12 },
  kettle: { name: 'إبريق الشاي', room: 'kitchen', amps: 4, seconds: 6, cools: 0.05 },
  fridge: { name: 'البراد', room: 'kitchen', amps: 2, seconds: 14, delicate: true },
  iron: { name: 'المكوى', she: true, room: 'bed', amps: 4, seconds: 8, minded: true },
  dryer: { name: 'السشوار', room: 'bed', amps: 5, seconds: 8 },
  /** It hangs on the power of the building, not on ours. */
  lift: { name: 'الأسانسير', room: 'stairs', amps: 0, seconds: 7 },
  battery: { name: 'البطارية', she: true, room: 'stairs', amps: 3, seconds: 10 },
  pump: { name: 'الدينمو', room: 'balcony', amps: 3, seconds: 9, wet: true },
};

const WORDS = {
  burnt: ['احترق', 'احترقت'],
  done: ['خلص', 'خلصت'],
  /** Done, and still in the socket. */
  forgotten: ['خلص ولسّا موصول', 'خلصت ولسّا موصولة'],
  runs: ['شغّال', 'شغّالة'],
  waits: ['موصول', 'موصولة'],
  off: ['مطفي', 'مطفية'],
} as const;

/** How a thing is, in the word that agrees with its name. What burns with the iron is the shirt. */
export const wordFor = (id: ThingId, how: keyof typeof WORDS): string => (id === 'iron' && how === 'burnt' ? 'احترق القميص' : WORDS[how][THINGS[id].she ? 1 : 0]);

/** The neighbour's cable. */
export const CABLE = { amps: 2, seconds: 7 };
