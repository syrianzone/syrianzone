import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/Lib/notify';
import { fetchNightsDetail, type NightsDetailGrid, type NightsDetailMonth, type NightsDetailPlane } from './nightsDetail';

type DetailState = { key: string; status: 'loading' | 'error' } |
  { key: string; status: 'ready'; plane: NightsDetailPlane };

export function useNightsDetail(grid: NightsDetailGrid | undefined, month: NightsDetailMonth | undefined) {
  const [state, setState] = useState<DetailState>();
  const cache = useRef(new Map<string, NightsDetailPlane>());
  const pending = useRef<{ key: string; controller: AbortController } | null>(null);
  const current = state && state.key === month?.sha256 ? state : undefined;

  const close = useCallback(() => {
    pending.current?.controller.abort();
    pending.current = null;
    setState(undefined);
  }, []);

  useEffect(() => {
    const planes = cache.current;
    return () => {
      pending.current?.controller.abort();
      pending.current = null;
      planes.clear();
    };
  }, [grid]);

  useEffect(() => () => {
    const request = pending.current;
    if (request?.key === month?.sha256) request?.controller.abort();
  }, [month]);

  function open() {
    if (!grid || !month) return;
    const key = month.sha256;
    const cached = cache.current.get(key);
    if (cached) {
      cache.current.delete(key);
      cache.current.set(key, cached);
      setState({ key, status: 'ready', plane: cached });
      return;
    }
    const controller = new AbortController();
    pending.current?.controller.abort();
    pending.current = { key, controller };
    setState({ key, status: 'loading' });
    void fetchNightsDetail(grid, month, controller.signal, current?.status === 'error').then((plane) => {
      if (controller.signal.aborted) return;
      if (cache.current.size >= 2) {
        const oldest = cache.current.keys().next().value;
        if (oldest !== undefined) cache.current.delete(oldest);
      }
      cache.current.set(key, plane);
      setState({ key, status: 'ready', plane });
    }).catch(() => {
      if (controller.signal.aborted) return;
      notify.error('تعذّر فتح تفاصيل شبكة المصدر.');
      setState({ key, status: 'error' });
    }).finally(() => {
      if (pending.current?.controller === controller) pending.current = null;
    });
  }

  const renderError = useCallback(() => {
    if (!month) return;
    cache.current.delete(month.sha256);
    notify.error('تعذّر رسم تفاصيل شبكة المصدر.');
    setState({ key: month.sha256, status: 'error' });
  }, [month]);

  return { state: current, open, close, renderError };
}
