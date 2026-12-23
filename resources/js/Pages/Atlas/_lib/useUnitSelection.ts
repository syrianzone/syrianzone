import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The picked, hovered and focused units of an atlas page, and where the
 * keyboard goes: picking a unit opens its card and moves focus to the card's
 * heading; closing it returns focus to the row it was picked from. Escape
 * closes the card, then leaves the focused governorate.
 */
export function useUnitSelection(byId: ReadonlyMap<string, { governorate_id: string }>) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const mapHeadingRef = useRef<HTMLHeadingElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const focusDetailRef = useRef(false);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (selectedId !== null && focusDetailRef.current) {
      focusDetailRef.current = false;
      detailHeadingRef.current?.focus();
    }
    if (selectedId === null && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      const origin = returnFocusRef.current;
      if (origin?.isConnected && origin.getClientRects().length > 0) origin.focus();
      else (searchRef.current ?? mapHeadingRef.current)?.focus();
      returnFocusRef.current = null;
    }
  }, [selectedId]);

  // A tap fires mouseenter with no mouseleave, which would latch a preview on a
  // phone: only devices that can hover preview. The list and the map share it.
  const preview = useCallback((unitId: string | null) => {
    if (unitId !== null && !window.matchMedia('(hover: hover)').matches) return;
    setHoveredId(unitId);
  }, []);

  // Picking a unit, from the list or the map, focuses its governorate.
  const select = useCallback(
    (unitId: string, origin?: HTMLButtonElement) => {
      const unit = byId.get(unitId);
      if (!unit) return;
      if (unitId === selectedId) {
        detailHeadingRef.current?.focus();
      } else {
        returnFocusRef.current = origin ?? mapHeadingRef.current;
        focusDetailRef.current = true;
      }
      setSelectedId(unitId);
      setHoveredId(null);
      setFocused(unit.governorate_id);
    },
    [byId, selectedId],
  );

  const closeDetail = useCallback(() => {
    restoreFocusRef.current = true;
    setSelectedId(null);
    setHoveredId(null);
  }, []);
  const unfocus = useCallback(() => setFocused(null), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"]')) return;
      if (selectedId !== null) closeDetail();
      else if (focused !== null) unfocus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, focused, closeDetail, unfocus]);

  return { selectedId, setSelectedId, hoveredId, focused, setFocused, mapHeadingRef, detailHeadingRef, searchRef, preview, select, closeDetail, unfocus };
}
