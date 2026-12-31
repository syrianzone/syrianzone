import { useEffect, useRef } from 'react';
import { playSound, type GameSound, type Moment } from './gameSounds';

type Trigger = string | number | boolean | null | undefined;

/**
 * Play a sound when `trigger` changes to something. What is already on the
 * table when the page opens stays silent, and so does a value going away.
 */
export function useSoundOn(trigger: Trigger, sound: GameSound, moment?: Moment): void {
  const seen = useRef(trigger);
  useEffect(() => {
    if (Object.is(seen.current, trigger)) return;
    seen.current = trigger;
    if (trigger) playSound(sound, moment);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the change is the event; the sound is how it is told
  }, [trigger]);
}
