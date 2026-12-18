import { useEffect, useState } from 'react';

// Each key includes the decoded grid and manifest identity through the caller's
// memoized request. Switching views cannot display a response for an old month.
export function useNightsEvidence<T>(request: (() => Promise<T>) | undefined) {
  const [result, setResult] = useState<{
    request: () => Promise<T>;
    data?: T;
    failed?: boolean;
  }>();
  useEffect(() => {
    if (!request || result?.request === request) return;
    let active = true;
    void request().then((data) => {
      if (active) setResult({ request, data });
    }).catch(() => {
      if (active) setResult({ request, failed: true });
    });
    return () => { active = false; };
  }, [request, result]);
  return request && result?.request === request ? result : undefined;
}
