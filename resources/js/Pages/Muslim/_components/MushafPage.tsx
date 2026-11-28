import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import AyahMark from '@/Domain/quran/AyahMark';
import { BASMALAH_LIGATURE, SURAH_NAMES_AR, ensureRtlBidi, type QuranPage } from '../../../Domain/quran/quran';
import { splitPartTokens } from '../../../Domain/quran/quranAudio';
import '@/Domain/quran/quran.css';

interface Props {
  data: QuranPage;
  /** "surah:ayah" of the Ayah the audio player is on (highlight). */
  currentAyahKey: string | null;
  /** "surah:ayah:wordIndex" of the word being recited right now (karaoke). */
  activeWordKey?: string | null;
  /** Letter sweep fill (0..1) for the active word, when letter timings exist. */
  activeWordProgress?: number | null;
  onSelectAyah: (key: string) => void;
  /** Double-click on an Ayah plays its recitation. */
  onPlayAyah?: (key: string) => void;
  /** Cap the rendered height (mobile fit-to-viewport); null = natural size. */
  maxHeight?: number | null;
  /** "surah:ayah" keys with a bookmark (subtle in-text marking). */
  savedKeys?: Set<string>;
  onToggleBookmark?: () => void;
  bookmarkBusy?: boolean;
  /** Kept for compat — the page always scales to fill the viewport now. */
  forceFit?: boolean;
}

/** Widths of the original inline marker tokens per digit-count, measured in
 *  the Hafs font so SVG rosettes match the advance the scaleX factor expects. */
function useMarkerWidths(fontSize: number): {
  ref: React.RefObject<HTMLDivElement | null>;
  widths: Record<number, number>;
} {
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [widths, setWidths] = useState<Record<number, number>>({});

  useLayoutEffect(() => {
    const measure = () => {
      const root = measureRef.current;
      if (!root) return;
      const spans = root.querySelectorAll<HTMLElement>('[data-digits]');
      if (spans.length === 0) return;
      const next: Record<number, number> = {};
      spans.forEach((el) => {
        const n = Number(el.dataset.digits);
        if (el.offsetWidth > 0) next[n] = el.offsetWidth;
      });
      if (Object.keys(next).length > 0) setWidths(next);
    };
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(() => measure()).catch(() => measure());
    } else {
      measure();
    }
  }, [fontSize]);

  return { ref: measureRef, widths };
}

/**
 * Pixel-faithful Madina page — port of the skill's web-reader renderer:
 * header (Surah right, Juz left), exactly 15 lines, footer (Page number).
 * Justified lines get GPU scaleX from the right edge with the skill's dynamic
 * clamp min(s·stretchScale, LW(S)/W_measured); centered slots skip it.
 * Parts render continuous (white-space: pre, never word-split per skill §10);
 * inline ﴿﴾ tokens are swapped for quranpedia SVG rosettes sized to the
 * original advance so justification is preserved.
 */
export default function MushafPage({ data, currentAyahKey, activeWordKey, activeWordProgress, onSelectAyah, onPlayAyah, maxHeight, savedKeys, onToggleBookmark, bookmarkBusy, forceFit }: Props) {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  const [pageHeight, setPageHeight] = useState<number | null>(null);
  const markerWidths = useMarkerWidths(data.fontSize);
  const markerW = markerWidths.widths;
  // Per-ayah word counter, so word spans get stable indices across lines.
  const wordCounters = new Map<string, number>();

  const frameWidth = data.lineWidth + 4; // line box + page padding (2px each side)

  // Screen readers hear the Quran text itself (the part's content); the surah
  // and ayah number ride along as a description, one hidden node per ayah.
  const descPrefix = useId();
  const descId = (key: string) => `${descPrefix}-${key.replace(':', '-')}`;
  const ayahKeys: string[] = [];
  for (const line of data.lines) {
    if (line.isTitle || line.isBasmalah) continue;
    for (const part of line.parts) {
      if (part.realAyah <= 0) continue;
      const key = `${part.surah + 1}:${part.realAyah}`;
      if (!ayahKeys.includes(key)) ayahKeys.push(key);
    }
  }

  // Roving focus: the page is one tab stop (the focused, else the current,
  // else the first ayah); arrows move between ayahs in reading order.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const tabKey =
    (focusKey && ayahKeys.includes(focusKey) && focusKey) ||
    (currentAyahKey && ayahKeys.includes(currentAyahKey) && currentAyahKey) ||
    ayahKeys[0] ||
    null;
  const tabStopPlaced = new Set<string>();

  const focusAyah = (key: string) => {
    pageRef.current
      ?.querySelector<HTMLElement>(`.quran-part[data-key="${key}"]`)
      ?.focus();
  };

  const onPartKeyDown = (e: React.KeyboardEvent<HTMLElement>, key: string) => {
    if (e.target !== e.currentTarget) return; // the in-text bookmark button
    if (e.key === 'Enter') {
      e.preventDefault();
      onSelectAyah(key);
      return;
    }
    if (e.key === ' ' && onPlayAyah) {
      e.preventDefault();
      onPlayAyah(key);
      return;
    }
    const at = ayahKeys.indexOf(key);
    // RTL: the left arrow moves forward in reading order.
    let target: string | undefined;
    if (e.key === 'ArrowLeft') target = ayahKeys[at + 1];
    else if (e.key === 'ArrowRight') target = ayahKeys[at - 1];
    else if (e.key === 'Home') target = ayahKeys[0];
    else if (e.key === 'End') target = ayahKeys[ayahKeys.length - 1];
    else return;
    // At the page edge the arrow falls through to the reader's page turn.
    if (!target) return;
    e.preventDefault();
    setFocusKey(target);
    focusAyah(target);
  };

  const hoverAyah = (surah: number, ayah: number, on: boolean) => {
    pageRef.current
      ?.querySelectorAll(`.quran-part[data-surah="${surah}"][data-ayah="${ayah}"]`)
      .forEach((el) => el.classList.toggle('is-hovered', on));
  };

  // Measure + justify after fonts are ready (wrong widths otherwise).
  useLayoutEffect(() => {
    let cancelled = false;
    const root = pageRef.current;
    if (!root) return;

    const justify = () => {
      if (cancelled || !root) return;
      const target = data.lineWidth;
      const stretchScale = data.stretchScale;
      root.querySelectorAll<HTMLElement>('.quran-line').forEach((lineEl, idx) => {
        const line = data.lines[idx];
        const content = lineEl.querySelector<HTMLElement>('.line-content');
        if (!line || !content) return;
        if (!line || line.isTitle || line.isBasmalah || line.stretch < 0) return;
        const measured = content.scrollWidth;
        const requested = line.stretch * stretchScale;
        let effective = requested;
        if (measured > 0 && measured * requested > target + 0.5) {
          effective = target / measured;
        }
        content.style.transformOrigin = '100% 0%';
        content.style.transform = `scaleX(${effective.toFixed(4)})`;
      });
    };

    const fit = () => {
      if (cancelled || !root) return;
      // NOTE: root.parentElement is the w-fit wrapper (shrinks to content),
      // so measure the slot column (grandparent) for real available width.
      const slot = root.parentElement?.parentElement ?? root.parentElement;
      const availW = slot ? slot.clientWidth : frameWidth;
      const wFit = availW / frameWidth;
      const naturalH = root.offsetHeight;
      const hFit = (maxHeight && naturalH > 0) ? maxHeight / naturalH : wFit;

      setFitScale(Math.min(wFit, hFit));
      setPageHeight(naturalH);
    };

    const run = () => {
      justify();
      fit();
    };

    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(() => run()).catch(() => run());
    } else {
      run();
    }
    window.addEventListener('resize', fit);
    const slot = root.parentElement?.parentElement;
    const ro = slot ? new ResizeObserver(fit) : null;
    if (slot) ro!.observe(slot);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', fit);
      ro?.disconnect();
    };
  }, [data, frameWidth, markerW, maxHeight]);

  const scaled = fitScale !== 1 && pageHeight;
  return (
    <div
      style={
        scaled
          ? { width: frameWidth * fitScale, height: pageHeight * fitScale }
          : { width: 'fit-content', maxWidth: '100%' }
      }
      className="mx-auto flex flex-none items-start justify-center"
    >
      <div
        ref={pageRef}
        className="mushaf-page flex-none"
        dir="rtl"
        translate="no"
        style={
          {
            width: frameWidth,
            transform: scaled ? `scale(${fitScale})` : undefined,
            transformOrigin: 'top center',
            '--quran-font-size': `${data.fontSize}px`,
            '--target-line-width': `${data.lineWidth}px`,
          } as React.CSSProperties
        }
      >
        {/* Hidden measurer for original marker advances (Hafs, current size). */}
        <div
          ref={markerWidths.ref}
          aria-hidden="true"
          style={{
            position: 'absolute',
            visibility: 'hidden',
            pointerEvents: 'none',
            whiteSpace: 'pre',
            fontFamily: "'KFGQPC HAFS Uthmanic Script', serif",
            fontSize: data.fontSize,
          }}
        >
          <span data-digits="1">﴿١﴾</span>
          <span data-digits="2">﴿١٢﴾</span>
          <span data-digits="3">﴿١٢٣﴾</span>
        </div>

        <div hidden>
          {ayahKeys.map((key) => {
            const [surah, ayah] = key.split(':');
            return (
              <span key={key} id={descId(key)}>
                {`سورة ${SURAH_NAMES_AR[Number(surah)] ?? surah}، الآية ${ayah}${savedKeys?.has(key) ? '، محفوظة' : ''}`}
              </span>
            );
          })}
        </div>

        <div className="mushaf-lines-container">
          {data.lines.map((line) => (
            <div key={line.lineNumber} className="quran-line" data-line-num={line.lineNumber}>
              {line.isTitle ? (
                <div className="surah-title-frame">
                  <span className="surah-title-text">{line.titleText}</span>
                </div>
              ) : line.isBasmalah ? (
                <div className="line-content centered">
                  <span className="basmalah-ligature">
                    {line.basmalahText ? ensureRtlBidi(line.basmalahText) : BASMALAH_LIGATURE}
                  </span>
                </div>
              ) : (
                <div className={`line-content ${line.stretch < 0 ? 'centered' : ''}`} data-stretch={line.stretch}>
                  {line.parts.map((part, i) => {
                    const key = part.realAyah > 0 ? `${part.surah + 1}:${part.realAyah}` : null;
                    const active = key !== null && key === currentAyahKey;
                    const saved = key !== null && savedKeys?.has(key);
                    const isTabStop = key !== null && key === tabKey && !tabStopPlaced.has(key);
                    if (isTabStop) tabStopPlaced.add(key);
                    return (
                      <span
                        key={i}
                        className={`quran-part${active ? ' is-active' : ''}${saved ? ' is-saved' : ''}`}
                        data-surah={part.surah}
                        data-ayah={part.ayah}
                        data-real-ayah={part.realAyah}
                        data-key={key ?? undefined}
                        // Name from content: the button reads the ayah text.
                        role={key ? (active && onToggleBookmark ? 'group' : 'button') : undefined}
                        tabIndex={key ? (isTabStop ? 0 : -1) : undefined}
                        aria-describedby={key ? descId(key) : undefined}
                        aria-current={active ? 'true' : undefined}
                        onFocus={key ? (e) => { if (e.target === e.currentTarget) setFocusKey(key); } : undefined}
                        onClick={key ? () => onSelectAyah(key) : undefined}
                        onDoubleClick={key && onPlayAyah ? () => onPlayAyah(key) : undefined}
                        onKeyDown={key ? (e) => onPartKeyDown(e, key) : undefined}
                        onMouseEnter={() => hoverAyah(part.surah, part.ayah, true)}
                        onMouseLeave={() => hoverAyah(part.surah, part.ayah, false)}
                      >
                        {splitPartTokens(part.text).map((seg, j) => {
                          if (seg.kind === 'space' || seg.kind === 'symbol') {
                            return (
                              <span key={j} className="quran-chunk">
                                {seg.value}
                              </span>
                            );
                          }
                          if (seg.kind === 'marker') {
                            return (
                              <span key={j} className="relative inline-block leading-none">
                                <AyahMark
                                  digits={seg.digits}
                                  width={markerW[seg.digits.length] ?? data.fontSize * 2.4}
                                />
                                {active && onToggleBookmark && (
                                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50">
                                    <Button aria-label={saved ? 'إزالة العلامة' : 'إضافة علامة'}
                                      variant="secondary"
                                      size="icon"
                                      className="h-10 w-10 rounded-full shadow-lg border border-border bg-card/95 backdrop-blur hover:bg-muted"
                                      title={saved ? 'إزالة العلامة' : 'إضافة علامة'}
                                      disabled={bookmarkBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleBookmark();
                                      }}
                                      onDoubleClick={(e) => e.stopPropagation()}
                                    >
                                      {saved ? <BookmarkCheck className="h-5 w-5 text-primary" /> : <Bookmark className="h-5 w-5" />}
                                    </Button>
                                  </div>
                                )}
                              </span>
                            );
                          }
                          const counterKey = key ?? `${part.surah}:${part.ayah}`;
                          const wIdx = wordCounters.get(counterKey) ?? 0;
                          wordCounters.set(counterKey, wIdx + 1);
                          const isActiveWord = key !== null && activeWordKey === `${key}:${wIdx}`;
                          return (
                            <span
                              key={j}
                              className={`quran-word${isActiveWord ? ' is-active-word' : ''}`}
                              style={
                                isActiveWord && activeWordProgress != null
                                  ? ({ '--word-sweep': `${Math.round(activeWordProgress * 100)}%` } as React.CSSProperties)
                                  : undefined
                              }
                            >
                              {seg.value}
                            </span>
                          );
                        })}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
