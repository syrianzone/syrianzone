import { useSyncExternalStore } from 'react';
import { useClientHints } from '@/Lib/clientHints';

const subscribe = () => () => {};

function detectMac(): boolean {
    return typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');
}

/**
 * Whether the browser is on macOS. The platform cannot change during a session,
 * so there is nothing to subscribe to. The server snapshot is the platform the
 * server read from the request (Lib/clientHints.tsx), so the shortcut label the
 * server renders ("⌘ K" or "Ctrl K") is the one the browser keeps.
 */
export function useIsMac(): boolean {
    const isMacHint = useClientHints().platform === 'mac';
    return useSyncExternalStore(subscribe, detectMac, () => isMacHint);
}
