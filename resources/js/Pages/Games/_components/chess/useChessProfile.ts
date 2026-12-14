import { useEffect, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { chessApi } from '@/Domain/chess/api';
import type { ChessPlayerRef } from '@/Domain/chess/types';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';

/** Local games can display the account's public chess identity. Only online
 * games write ratings. Never substitute the Google name for a missing handle. */
export function useChessProfile(enabled: boolean) {
  const id = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user?.id;
  const [profile, setProfile] = useState<ChessPlayerRef | null | undefined>();
  useEffect(() => {
    setProfile(undefined);
    if (!id || !enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    chessApi.me({ signal }).then(({ player }) => {
      if (!signal.aborted) setProfile(player);
    }).catch((error) => {
      if (!signal.aborted) notify.error(apiErrorMessage(error, 'تعذّر تحميل تصنيفك.'));
    });
    return () => controller.abort();
  }, [enabled, id]);
  return id ? profile : null;
}
