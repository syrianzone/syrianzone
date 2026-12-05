import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMFORT_MODE_KEY,
  readComfortMode,
  writeComfortMode,
} from '@/Domain/aman/content';

const COMFORT_CHANGE_EVENT = 'sz-aman-comfort-change';

/**
 * Shared SSR-safe Comfort Mode hook for all Aman pages.
 * Hydrates from localStorage after mount and stays synced across components via custom events.
 */
export function useComfortMode(): {
  comfortMode: boolean;
  setComfortMode: (enabled: boolean) => void;
  toggleComfortMode: () => void;
} {
  const [comfortMode, setComfortModeState] = useState(false);
  const comfortModeRef = useRef(false);

  useEffect(() => {
    const initial = readComfortMode();
    comfortModeRef.current = initial;
    setComfortModeState(initial);

    const onCustomChange = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      const next = typeof detail === 'boolean' ? detail : readComfortMode();
      comfortModeRef.current = next;
      setComfortModeState(next);
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== COMFORT_MODE_KEY) return;
      const next = readComfortMode();
      comfortModeRef.current = next;
      setComfortModeState(next);
    };

    window.addEventListener(COMFORT_CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(COMFORT_CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setComfortMode = useCallback((enabled: boolean) => {
    writeComfortMode(enabled);
    comfortModeRef.current = enabled;
    setComfortModeState(enabled);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<boolean>(COMFORT_CHANGE_EVENT, { detail: enabled }),
      );
    }
  }, []);

  const toggleComfortMode = useCallback(() => {
    setComfortMode(!comfortModeRef.current);
  }, [setComfortMode]);

  return { comfortMode, setComfortMode, toggleComfortMode };
}
