import { useCallback, useEffect, useRef, useState } from 'react';
import { adhkarDateKey, dhikrId, type AdhkarPeriod } from './meta';
import {
  ADHKAR_PREFS_KEY,
  ADHKAR_PROGRESS_KEY,
  applyDhikrIncrement,
  applyDhikrReset,
  applyPeriodReset,
  DEFAULT_ADHKAR_PREFS,
  readAdhkarPrefs,
  readAdhkarProgress,
  writeAdhkarPrefs,
  writeAdhkarProgress,
  type AdhkarReaderPrefs,
  type DailyAdhkarProgress,
} from './progress';

export interface UseAdhkarProgressResult {
  progress: DailyAdhkarProgress;
  ready: boolean;
  storageError: boolean;
  prefs: AdhkarReaderPrefs;
  increment: (period: AdhkarPeriod, order: number, maximum: number, step?: number) => DailyAdhkarProgress;
  resetOne: (period: AdhkarPeriod, order: number) => DailyAdhkarProgress;
  resetAll: (period: AdhkarPeriod) => DailyAdhkarProgress;
  updatePrefs: (patch: Partial<AdhkarReaderPrefs>) => void;
}

export function useAdhkarProgress(options?: { onDayChange?: () => void }): UseAdhkarProgressResult {
  const onDayChange = options?.onDayChange;
  // Server-safe initial state: no window/localStorage access before mount.
  const [progress, setProgress] = useState<DailyAdhkarProgress>({ date: '', counts: {} });
  const progressRef = useRef<DailyAdhkarProgress>(progress);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [prefs, setPrefs] = useState<AdhkarReaderPrefs>(DEFAULT_ADHKAR_PREFS);

  useEffect(() => {
    let activeDay = adhkarDateKey(Date.now());

    const syncFromStorage = () => {
      const { progress: saved, storageAvailable } = readAdhkarProgress(Date.now());
      progressRef.current = saved;
      setProgress(saved);
      setStorageError(!storageAvailable);
      setReady(true);
    };

    syncFromStorage();
    setPrefs(readAdhkarPrefs());

    const checkDayRollover = () => {
      const today = adhkarDateKey(Date.now());
      if (today === activeDay) return;
      activeDay = today;
      onDayChange?.();
      syncFromStorage();
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === ADHKAR_PROGRESS_KEY) {
        syncFromStorage();
      } else if (event.key === ADHKAR_PREFS_KEY) {
        setPrefs(readAdhkarPrefs());
      }
    };

    const timer = window.setInterval(() => {
      if (!document.hidden) checkDayRollover();
    }, 60_000);
    document.addEventListener('visibilitychange', checkDayRollover);
    window.addEventListener('focus', checkDayRollover);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkDayRollover);
      window.removeEventListener('focus', checkDayRollover);
      window.removeEventListener('storage', handleStorage);
    };
  }, [onDayChange]);

  const commit = useCallback((next: DailyAdhkarProgress): DailyAdhkarProgress => {
    progressRef.current = next;
    setProgress(next);
    const ok = writeAdhkarProgress(next);
    setStorageError(!ok);
    return next;
  }, []);

  const increment = useCallback(
    (period: AdhkarPeriod, order: number, maximum: number, step = 1): DailyAdhkarProgress => {
      const id = dhikrId(period, order);
      const next = applyDhikrIncrement(progressRef.current, id, maximum, Date.now(), step);
      return commit(next);
    },
    [commit],
  );

  const resetOne = useCallback(
    (period: AdhkarPeriod, order: number): DailyAdhkarProgress => {
      const id = dhikrId(period, order);
      const next = applyDhikrReset(progressRef.current, id, Date.now());
      return commit(next);
    },
    [commit],
  );

  const resetAll = useCallback(
    (period: AdhkarPeriod): DailyAdhkarProgress => {
      const next = applyPeriodReset(progressRef.current, period, Date.now());
      return commit(next);
    },
    [commit],
  );

  const updatePrefs = useCallback((patch: Partial<AdhkarReaderPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeAdhkarPrefs(next);
      return next;
    });
  }, []);

  return {
    progress,
    ready,
    storageError,
    prefs,
    increment,
    resetOne,
    resetAll,
    updatePrefs,
  };
}
