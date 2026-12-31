import { useCallback, useEffect, useState } from 'react';
import { notify } from '@/Lib/notify';
import {
  MAX_PERSONAL_DATES, STORAGE_KEY, decodeState, emptyState, mergeStates, parseState, type WheelState,
} from './yearWheel';

const HASH = /^#d=([\w-]+)$/;

function read(): WheelState {
  try {
    return parseState(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return emptyState();
  }
}

function write(state: WheelState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    notify.error('تعذّر الحفظ في هذا المتصفح. ستضيع مواعيدك عند إغلاق الصفحة.');
  }
}

function sharedInUrl(): WheelState | null {
  const match = HASH.exec(window.location.hash);
  if (!match) return null;
  try {
    return decodeState(match[1]);
  } catch {
    notify.error('رابط المشاركة غير مكتمل');
    return null;
  }
}

// Inertia keeps the page in history.state, so it is passed on.
const clearHash = () =>
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);

/**
 * The visitor's wheel, kept on this device, or the one a shared link opened.
 * A shared wheel is never saved: only `keepShared` adds its dates.
 */
export function useYearWheel() {
  // The server knows neither, so the first render shows the plain wheel.
  const [own, setOwn] = useState<WheelState>(emptyState);
  const [shared, setShared] = useState<WheelState | null>(null);

  useEffect(() => {
    const loadHash = () => setShared(sharedInUrl());
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) setOwn(read());
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage and the URL hash exist only in the browser
    setOwn(read());
    loadHash();
    window.addEventListener('hashchange', loadHash);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('hashchange', loadHash);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  /** Apply an atomic update against the latest stored wheel, avoiding stale-tab overwrites. */
  const updateOwn = useCallback((updater: (current: WheelState) => WheelState) => {
    const current = read();
    const next = updater(current);
    if (next !== current) {
      write(next);
    }
    setOwn(next);
  }, []);

  const update = useCallback((patch: Partial<WheelState>) => {
    if (shared) {
      setShared((current) => (current ? { ...current, ...patch } : current));
      return;
    }
    updateOwn((current) => ({ ...current, ...patch }));
  }, [shared, updateOwn]);

  const leaveShared = useCallback(() => {
    clearHash();
    setShared(null);
  }, []);

  const keepShared = useCallback(() => {
    if (!shared) return;
    let mergedLength = 0;
    updateOwn((current) => {
      const next = mergeStates(current, shared);
      mergedLength = next.p.length;
      return next;
    });
    leaveShared();
    if (mergedLength === MAX_PERSONAL_DATES) notify.warning(`تتسع الدائرة لـ${MAX_PERSONAL_DATES} موعداً. قد لا تكون كل المواعيد أضيفت.`);
    else notify.success('أضيفت إلى دائرتك');
  }, [shared, updateOwn, leaveShared]);

  return { state: shared ?? own, isShared: shared !== null, update, updateOwn, keepShared, leaveShared };
}
