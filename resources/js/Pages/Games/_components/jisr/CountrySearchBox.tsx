import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { searchEntities, type SearchResult } from '../../_lib/jisr/search';
import CountryFlag from './CountryFlag';

interface CountrySearchBoxProps {
  targetId: string;
  guessedIds: ReadonlySet<string>;
  disabled?: boolean;
  disabledPlaceholder?: string;
  onSelect: (entityId: string) => void;
  className?: string;
}

export default function CountrySearchBox({
  targetId,
  guessedIds,
  disabled = false,
  disabledPlaceholder = 'اكتمل الجسر!',
  onSelect,
  className,
}: CountrySearchBoxProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const keyboardNavRef = useRef(false);
  const listId = useId();

  const results: SearchResult[] = useMemo(() => {
    if (!query.trim()) return [];
    return searchEntities(query, { targetId, guessedIds, limit: 8 });
  }, [query, targetId, guessedIds]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, results.length]);

  // Close suggestions on outside pointer down
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const commitSelection = (item: SearchResult) => {
    if (disabled) return;
    if (item.alreadyGuessed) {
      // Friendly no-op: keep input cleared without penalty
      setQuery('');
      setOpen(false);
      onSelect(item.entity.id);
      return;
    }
    onSelect(item.entity.id);
    setQuery('');
    setOpen(false);
    // Keep keyboard flow effortless on desktop; avoid popping virtual keyboard awkwardly after win
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      if (results.length > 0) setOpen(true);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length > 0) {
        keyboardNavRef.current = true;
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length > 0) {
        keyboardNavRef.current = true;
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (event.key === 'Enter') {
      if (open && results[activeIndex]) {
        event.preventDefault();
        commitSelection(results[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const showDropdown = open && query.trim().length > 0;
  const activeOptionId =
    showDropdown && results[activeIndex]
      ? `${listId}-opt-${results[activeIndex].entity.id}`
      : undefined;

  useEffect(() => {
    if (!showDropdown || !activeOptionId || !keyboardNavRef.current) return;
    keyboardNavRef.current = false;
    document.getElementById(activeOptionId)?.scrollIntoView({ block: 'nearest' });
  }, [showDropdown, activeOptionId, activeIndex]);

  return (
    <div ref={wrapRef} className={cn('relative w-full', className)}>
      <div className="relative flex items-center">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 h-4 w-4 text-muted-foreground"
        />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="ابحث عن دولة أو إقليم لتخمينه"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={listId}
          aria-activedescendant={activeOptionId}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? disabledPlaceholder : 'اكتب اسم دولة بالعربية أو الإنجليزية…'}
          className={cn(
            'h-11 w-full text-ellipsis rounded-xl border border-border bg-card ps-9 pe-9 text-base font-medium text-foreground shadow-xs outline-none transition-colors placeholder:text-muted-foreground/80 pointer-fine:text-sm',
            'focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25',
            'disabled:cursor-not-allowed disabled:opacity-60',
          )}
        />
        {query.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="مسح البحث"
            className="absolute end-2 inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {showDropdown && (
        <ul
          id={listId}
          role="listbox"
          aria-label="اقتراحات الدول"
          className="absolute z-40 mt-1.5 max-h-72 w-full overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-center text-xs text-muted-foreground">
              لا توجد نتائج مطابقة لـ «{query.trim()}»
            </li>
          ) : (
            results.map((item, index) => {
              const isActive = index === activeIndex;
              const { entity, alreadyGuessed, matchedEnglish } = item;
              return (
                <li
                  key={entity.id}
                  id={`${listId}-opt-${entity.id}`}
                  role="option"
                  aria-selected={isActive}
                  // Moving, not entering: the list opens under a resting mouse, and that is not a choice.
                  onMouseMove={() => {
                    keyboardNavRef.current = false;
                    setActiveIndex(index);
                  }}
                  onMouseDown={(e) => {
                    // Prevent input blur before click commits on touch/mouse
                    e.preventDefault();
                    commitSelection(item);
                  }}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors',
                    isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CountryFlag code={entity.id} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold">{entity.nameAr}</span>
                        {entity.isTerritory && (
                          <span className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            {entity.sovereignAr ? `إقليم · ${entity.sovereignAr}` : 'إقليم'}
                          </span>
                        )}
                      </div>
                      {matchedEnglish && (
                      <span dir="ltr" className="block truncate text-[11px]">
                          {entity.nameEn}
                        </span>
                      )}
                    </div>
                  </div>
                  {alreadyGuessed && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      مكتشفة
                    </span>
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
