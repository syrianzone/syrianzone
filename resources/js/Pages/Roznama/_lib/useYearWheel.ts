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
    const load = () => setShared(sharedInUrl());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage and the URL hash exist only in the browser
    setOwn(read());
    load();
    window.addEventListener('hashchange', load);
    return () => window.removeEventListener('hashchange', load);
  }, []);

  const update = useCallback((patch: Partial<WheelState>) => {
    if (shared) {
      setShared({ ...shared, ...patch });
      return;
    }
    const next = { ...own, ...patch };
    setOwn(next);
    write(next);
  }, [own, shared]);

  const leaveShared = useCallback(() => {
    clearHash();
    setShared(null);
  }, []);

  const keepShared = useCallback(() => {
    if (!shared) return;
    const next = mergeStates(own, shared);
    setOwn(next);
    write(next);
    leaveShared();
    if (next.p.length === MAX_PERSONAL_DATES) notify.warning(`تتسع الدائرة لـ${MAX_PERSONAL_DATES} موعداً. قد لا تكون كل المواعيد أضيفت.`);
    else notify.success('أضيفت إلى دائرتك');
  }, [own, shared, leaveShared]);

  return { state: shared ?? own, isShared: shared !== null, update, keepShared, leaveShared };
}
