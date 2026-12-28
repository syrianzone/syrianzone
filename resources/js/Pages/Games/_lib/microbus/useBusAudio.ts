import { useEffect, useState } from 'react';
import { BusAudio } from './busAudio';

/** The sound of the bus while its page is there. Nothing is heard from a page behind another. */
export function useBusAudio(): BusAudio {
  const [audio] = useState(() => new BusAudio());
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
