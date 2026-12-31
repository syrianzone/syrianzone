import { useEffect, useState } from 'react';
import { readLargeCards, writeLargeCards } from './cardDisplay';

/** Whether every card is drawn as one big rank instead of pips, and the switch for it. */
export function useLargeCards(): [boolean, () => void] {
  const [large, setLarge] = useState(false);
  useEffect(() => setLarge(readLargeCards()), []);
  const toggle = () =>
    setLarge((value) => {
      writeLargeCards(!value);
      return !value;
    });
  return [large, toggle];
}
