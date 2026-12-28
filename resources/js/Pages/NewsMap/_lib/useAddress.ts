import { useEffect, useRef } from 'react';

interface Entry {
  page?: { url?: string };
}

/** The entry the page stands in, for another address: Inertia reads it from here when the reader comes back. */
function entryAt(target: string): Entry | null {
  const state = window.history.state as Entry | null;
  return state?.page?.url ? { ...state, page: { ...state.page, url: `${window.location.pathname}${target}` } } : state;
}

/**
 * Keeps the browser's address in step with the page. An opened story is an
 * entry of its own, so a phone's back button returns to the map, and closing it
 * on the page goes back too: otherwise each story would leave a press of "back"
 * that does nothing. Every other change rewrites the entry it is in.
 *
 * These entries stay on one page, so Inertia is not asked to load it again: it
 * would build the map anew on each press of "back".
 */
export function useAddress(target: string | null, isOpen: boolean, onReturn: (search: string) => void) {
  const wasOpen = useRef(isOpen);
  /** Whether the entry the page stands in was added for a story. Kept here: Inertia writes its own state into the entries. */
  const added = useRef(false);
  /** Set while the page itself goes back: the address the entry below then gets. */
  const leavingFor = useRef<string | null>(null);
  const returned = useRef(onReturn);
  useEffect(() => {
    returned.current = onReturn;
  });

  useEffect(() => {
    if (target === null) return;
    const opened = isOpen && !wasOpen.current;
    const closed = !isOpen && wasOpen.current;
    wasOpen.current = isOpen;
    if (leavingFor.current !== null) leavingFor.current = target;
    else if (window.location.search === target) return;
    else if (closed && added.current) {
      leavingFor.current = target;
      window.history.back();
    } else if (opened) {
      added.current = true;
      window.history.pushState(entryAt(target), '', `${window.location.pathname}${target}`);
    } else window.history.replaceState(entryAt(target), '', `${window.location.pathname}${target}`);
  }, [target, isOpen]);

  useEffect(() => {
    const { pathname } = window.location;
    const onPop = (event: PopStateEvent) => {
      if (window.location.pathname !== pathname) return;
      event.stopImmediatePropagation();
      const target = leavingFor.current;
      leavingFor.current = null;
      added.current = new URLSearchParams(window.location.search).has('p');
      if (target === null) returned.current(window.location.search);
      else if (window.location.search !== target) window.history.replaceState(entryAt(target), '', `${pathname}${target}`);
    };
    window.addEventListener('popstate', onPop, { capture: true });
    return () => window.removeEventListener('popstate', onPop, { capture: true });
  }, []);
}
