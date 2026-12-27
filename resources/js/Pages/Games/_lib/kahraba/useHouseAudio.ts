import { useEffect, useState } from 'react';
import { HouseAudio } from './houseAudio';

/** The sound of the house while its page is there. Nothing is heard from a page behind another. */
export function useHouseAudio(): HouseAudio {
  const [audio] = useState(() => new HouseAudio());
  useEffect(() => {
    const onHide = (): void => {
      if (document.hidden) audio.hush();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      audio.stop();
    };
  }, [audio]);
  return audio;
}
