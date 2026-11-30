import { addBookmark, listBookmarks, removeBookmark } from '@/Domain/quran/bookmarksApi';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, HardDrive, Loader2, Maximize, Minimize } from 'lucide-react';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import AudioPlayer from './AudioPlayer';
import MushafPage from './MushafPage';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/Components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/Components/ui/dialog';
import QuranUsageCard from '@/Domain/quran/QuranUsageCard';
import { ChevronDown, Check } from 'lucide-react';

import { Link } from '@inertiajs/react';
import { guestBookmarkKeys, toggleGuestBookmark } from '../../../Domain/quran/guestBookmarks';
import { useAppShell } from '@/Lib/appShell';
import { useQuranTarget } from '@/Domain/quran/targetAyah';
import {
  SURAH_NAMES_AR, TOTAL_PAGES, findPageForAyah, renderMushafPage, type Ayah, type QuranPage,
} from '../../../Domain/quran/quran';
import { alignWordIndexes, wordsOfText } from '../../../Domain/quran/quranAudio';
import { useQuranPlayer } from '@/Domain/quran/quranPlayer';

interface Props {
  page: number;
  setPage: (p: number) => void;
  isLoggedIn: boolean;
  reciterCode: string;
  /**
   * False until the saved preferences are read. The player persists every
   * recitation it is given, so pushing the default before then would
   * overwrite a guest's saved reciter.
   */
  recitationReady?: boolean;
  setReciterCode: (code: string) => void;
}

function clampPage(p: number): number {
  return Math.min(TOTAL_PAGES, Math.max(1, p));
}

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return desktop;
}

export default function QuranReader({ page, setPage, isLoggedIn, reciterCode, recitationReady = true, setReciterCode }: Props) {
  const isDesktop = useIsDesktop();
  const step = isDesktop ? 2 : 1;
  // Desktop spread (RTL: right = page, left = page+1); mobile single page.
  const visiblePages = isDesktop ? [page, page + 1].filter((p) => p <= TOTAL_PAGES) : [page];

  const isFocused = useAppShell((s) => s.quranFocus);
  const setIsFocused = useAppShell((s) => s.setQuranFocus);
  const [pages, setPages] = useState<QuranPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [jump, setJump] = useState('');
  // Fixed at 25px — the size that keeps the Madina layout proportions correct.
  const fontSize = 25;
  // Bookmarked "surah:ayah" keys: server list when logged in, guest
  // device list otherwise (union covers partially-pushed leftovers).
  const [savedKeys, setSavedKeys] = useState<Set<string>>(() => guestBookmarkKeys());
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [currentAyahKey, setCurrentAyahKey] = useState<string | null>(null);

  // Global player: the reader follows its own queue; the word highlight comes
  // from the shared player, so it also works while reading along with the radio.
  const playerCurrent = useQuranPlayer((s) => s.current);
  const playerSource = useQuranPlayer((s) => s.source);
  const activeWord = useQuranPlayer((s) => s.activeWord);
  const setBookmarksOpen = useAppShell((s) => s.setBookmarksOpen);
  const targetAyah = useQuranTarget((s) => s.targetAyah);
  const setTargetAyah = useQuranTarget((s) => s.setTargetAyah);

  // Mobile 100vh layout refs (the parent locks the exact remaining height).
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  const pagesKey = pages.map((d) => d.page).join(',');

  const go = useCallback((p: number) => {
    setPage(clampPage(p));
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }, [setPage]);

  // Madina 15-line pages from the vendored skill database (offline-capable).
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    Promise.all(visiblePages.map((p) => renderMushafPage(p, fontSize, ctrl.signal)))
      .then((list) => {
        if (ctrl.signal.aborted) return;
        setPages(list);
        const ayahs = list.flatMap((d) => d.ayahs);
        setCurrentAyahKey((k) => (ayahs.some((x) => x.key === k) ? k : (ayahs[0]?.key ?? null)));
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') setError('تعذر تحميل الصفحة — تحقق من الاتصال ثم أعد المحاولة');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, isDesktop, fontSize]);

  useEffect(() => {
    if (!recitationReady) return;
    useQuranPlayer.getState().setRecitation(reciterCode);
  }, [reciterCode, recitationReady]);

  useEffect(() => {
    if (playerSource !== 'reader' || !playerCurrent) return;
    const key = `${playerCurrent.surah}:${playerCurrent.ayah}`;
    setCurrentAyahKey((k) => (k === key ? k : key));
    if (!ayahs.some((a) => a.key === key)) {
      void findPageForAyah(playerCurrent.surah, playerCurrent.ayah).then((p) => {
        if (p) setPage(clampPage(p));
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerSource, playerCurrent, pagesKey]);

  // Saved ayahs: server list when logged in, guest device list otherwise
  // (union covers partially-pushed leftovers after a login merge).
  useEffect(() => {
    if (!isLoggedIn) {
      setSavedKeys(guestBookmarkKeys());
      return;
    }
    let live = true;
    listBookmarks().then((list) => {
      if (!live) return;
      setSavedKeys(new Set([...list.map((b) => `${b.surah}:${b.ayah}`), ...guestBookmarkKeys()]));
    }).catch(() => {
      if (live) setSavedKeys(guestBookmarkKeys());
    });
    return () => { live = false; };
  }, [isLoggedIn]);

  const ayahs = pages.flatMap((d) => d.ayahs);
  const currentAyah: Ayah | undefined = ayahs.find((a) => a.key === currentAyahKey) ?? ayahs[0];
  const ayahSaved = currentAyah ? savedKeys.has(currentAyah.key) : false;

  // Map the API word position to the local Madina word index for highlighting.
  // Only when the local and API word sequences agree (identity alignment).
  const activeWordKey = (() => {
    if (!activeWord?.apiWords) return null;
    const ayah = ayahs.find((a) => a.surah === activeWord.surah && a.ayah === activeWord.ayah);
    if (!ayah) return null;
    const local = wordsOfText(ayah.text);
    const map = alignWordIndexes(local, activeWord.apiWords);
    if (!map) return null;
    const localIdx = map[activeWord.position - 1];
    return localIdx != null && localIdx >= 0
      ? `${activeWord.surah}:${activeWord.ayah}:${localIdx}`
      : null;
  })();

  // Letter-level sweep fill for the active word (0..1), when letter timings exist.
  const activeWordProgress =
    activeWord?.letterIndex != null && activeWord.letterCount
      ? Math.min(1, activeWord.letterIndex / activeWord.letterCount)
      : null;

  useEffect(() => {
    if (targetAyah && ayahs.some((a) => a.key === targetAyah)) {
      setCurrentAyahKey(targetAyah);
      setTargetAyah(null);
    }
  }, [targetAyah, pagesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleBookmark = async () => {
    if (bookmarkBusy || !currentAyah) return;
    if (!isLoggedIn) {
      const saved = toggleGuestBookmark({
        surah: currentAyah.surah,
        ayah: currentAyah.ayah,
        page: currentAyah.page,
        juz: currentAyah.juz,
      });
      const key = currentAyah.key;
      setSavedKeys((prev) => {
        const next = new Set(prev);
        if (saved) next.add(key);
        else next.delete(key);
        return next;
      });
      return;
    }
    const key = currentAyah.key;
    setBookmarkBusy(true);
    try {
      if (savedKeys.has(key)) {
        await removeBookmark(currentAyah.surah, currentAyah.ayah);
        setSavedKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      } else {
        await addBookmark(currentAyah);
        setSavedKeys((prev) => new Set(prev).add(key));
      }
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حفظ العلامة'));
    } finally {
      setBookmarkBusy(false);
    }
  };

  // The viewport takes whatever the header/footer leave; each Mushaf page
  // scales into it (ResizeObserver = self-correcting on any shift).
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const apply = () => setMaxHeight(Math.max(160, vp.clientHeight));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(vp);
    return () => ro.disconnect();
  }, [isDesktop, page, pagesKey, fontSize, isFocused]);

  // Keyboard: h/l page (RTL), [ ] Juz jump (~20 pages).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A focused ayah moves between ayahs itself; at the page edge it leaves
      // the arrow unhandled so the page turns here.
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      // Single-key shortcuts stay out of open dialogs, menus and pickers.
      if (el?.closest?.('[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"], [cmdk-root], [data-radix-popper-content-wrapper]')) return;
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      if (e.key === 'ArrowLeft') {
        go(page + step);
        return;
      }
      if (e.key === 'ArrowRight') {
        go(page - step);
        return;
      }
      if (tag === 'BUTTON' || tag === 'A') return;
      if (e.key === 'h') go(page + step);
      else if (e.key === 'l') go(page - step);
      else if (e.key === '[') go(page - 20);
      else if (e.key === ']') go(page + 20);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page, step]);

  // Single click highlights the Ayah; double click plays its recitation.
  const requestPlay = (key: string) => setCurrentAyahKey(key);

  const startReader = (startKey: string | null) => {
    const start = ayahs.find((a) => a.key === startKey) ?? ayahs[0];
    if (!start) return;
    useQuranPlayer.getState().playReader({ surah: start.surah, ayah: start.ayah });
  };

  // Jump box accepts a Page ("100") or a ayah ("2:255", "2 255", "البقرة 255").
  const [jumpHint, setJumpHint] = useState<string | null>(null);
  const [surahSelectOpen, setSurahSelectOpen] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);

  const resolveJump = async (raw: string): Promise<{ page: number; ayahKey: string | null } | null> => {
    const input = raw.trim();
    if (/^\d{1,3}$/.test(input)) return { page: clampPage(Number(input)), ayahKey: null };
    const m = input.match(/^(\d{1,3}|[^\d\s:：\-/]+)\s*[:：\-/ ]\s*(\d{1,3})$/);
    if (!m) return null;
    let surah: number;
    if (/^\d+$/.test(m[1])) {
      surah = Number(m[1]);
    } else {
      const name = m[1].replace(/^(سورة|سوره)\s+/, '').trim();
      surah = SURAH_NAMES_AR.indexOf(name);
      if (surah <= 0) return null;
    }
    const ayah = Number(m[2]);
    const page = await findPageForAyah(surah, ayah);
    if (!page) return null;
    return { page, ayahKey: `${surah}:${ayah}` };
  };

  const surahs = [...new Set(pages.map((d) => d.surahName))].join(' · ');
  const juzs = [...new Set(pages.map((d) => d.juz))].join('، ');
  const lastVisible = visiblePages[visiblePages.length - 1] ?? page;
  const pageLabel = isDesktop
    ? (lastVisible > page ? `الصفحتان ${page} و ${lastVisible} من ${TOTAL_PAGES}` : `صفحة ${page} من ${TOTAL_PAGES}`)
    : `صفحة ${page} من ${TOTAL_PAGES}`;

  return (
    <div className="flex h-full flex-col">
      {/* Top row: back to index; bookmarks button here on PC
          (on mobile it lives in the navbar). */}
      {!isFocused && (
        <div className="mb-2 flex shrink-0 items-center justify-between gap-2 px-1">
        <Button asChild variant="ghost" size="sm" className="gap-1 px-2 text-xs text-muted-foreground">
          <Link href="/muslim">
            <ArrowRight className="h-4 w-4" /> رجوع
          </Link>
        </Button>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost" size="sm" onClick={() => setBookmarksOpen(true)}
            className="hidden gap-1.5 px-2 text-xs text-muted-foreground lg:inline-flex"
          >
            <Bookmark className="h-4 w-4" /> العلامات
          </Button>
          <Button aria-label="استهلاك البيانات"
            variant="ghost" size="sm" onClick={() => setUsageOpen(true)}
            className="gap-1.5 px-2 text-xs text-muted-foreground"
            title="استهلاك البيانات"
          >
            <HardDrive className="h-4 w-4" />
          </Button>
        </div>
      </div>
      )}
      {!isFocused && (
        <div className="mb-2 flex shrink-0 items-baseline justify-between gap-3 px-1">
          <div className="flex min-w-0 items-center gap-1">
            <Popover open={surahSelectOpen} onOpenChange={setSurahSelectOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={`اختر السورة — الحالية: ${currentAyah ? SURAH_NAMES_AR[currentAyah.surah] : surahs}`}
                  className="flex items-center gap-1 truncate text-sm font-bold text-primary bg-transparent cursor-pointer appearance-none px-1.5 py-0.5 rounded hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                >
                  <span className="truncate">{currentAyah ? SURAH_NAMES_AR[currentAyah.surah] : surahs}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-[180px] p-0" align="start">
                <Command>
                  <CommandInput placeholder="ابحث عن سورة..." />
                  <CommandList>
                    <CommandEmpty>لا يوجد تطابق.</CommandEmpty>
                    <CommandGroup>
                      {SURAH_NAMES_AR.map((name, i) => {
                        if (i === 0) return null;
                        return (
                          <CommandItem
                            key={i}
                            value={name}
                            onSelect={() => {
                              setSurahSelectOpen(false);
                              void resolveJump(`${i}:1`).then(res => res && go(res.page));
                            }}
                          >
                            <Check className={`ms-2 h-4 w-4 ${currentAyah?.surah === i ? 'opacity-100' : 'opacity-0'}`} />
                            {name}
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {juzs && <span className="text-xs text-muted-foreground">الجزء {juzs}</span>}
            <span className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-9 w-9 ms-1 text-xs"
                title="وضع التركيز" aria-label="وضع التركيز" onClick={() => setIsFocused(true)}>
                <Maximize className="h-4 w-4" />
              </Button>
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <div role="status" className="flex flex-col items-center gap-2 py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          <p className="text-xs">جاري تحميل الصفحة…</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-2 py-12 text-sm text-destructive">
          <AlertCircle className="h-8 w-8" /><p role="alert">{error}</p>
          <Button variant="outline" size="sm" onClick={() => go(page)}>إعادة المحاولة</Button>
        </div>
      ) : (
        <div ref={viewportRef} className="min-h-0 flex-1 overflow-hidden relative">
          {isFocused && (
            <Button aria-label="إلغاء وضع التركيز" variant="secondary" size="icon" className="absolute top-4 start-4 z-50 h-10 w-10 rounded-full shadow-lg opacity-50 hover:opacity-100 transition-opacity" title="إلغاء وضع التركيز" onClick={() => setIsFocused(false)}>
              <Minimize className="h-5 w-5" />
            </Button>
          )}
          {isDesktop ? (
            <div className="flex flex-row items-start justify-center gap-8" dir="rtl">
              {pages.map((d) => (
                <div key={d.page} className="min-w-0 flex-1 flex justify-center">
                  <MushafPage
                    data={d}
                    currentAyahKey={currentAyahKey}
                    onSelectAyah={requestPlay}
                    onPlayAyah={(key) => startReader(key)}
                    maxHeight={maxHeight}
                    savedKeys={savedKeys}
                    forceFit={isFocused}
                    onToggleBookmark={toggleBookmark}
                    bookmarkBusy={bookmarkBusy}
                    activeWordKey={activeWordKey}
                    activeWordProgress={activeWordProgress}
                  />
                </div>
              ))}
              {page >= TOTAL_PAGES && (
                <div className="flex min-h-64 items-center justify-center px-10 text-xs text-muted-foreground">
                  نهاية المصحف
                </div>
              )}
            </div>
          ) : (
            pages.slice(0, 1).map((d) => (
              <div key={d.page} className="flex h-full items-center justify-center min-w-0 flex-1">
                <MushafPage
                  data={d}
                  currentAyahKey={currentAyahKey}
                  onSelectAyah={requestPlay}
                  onPlayAyah={(key) => startReader(key)}
                  maxHeight={maxHeight}
                  savedKeys={savedKeys}
                    forceFit={isFocused}
                  onToggleBookmark={toggleBookmark}
                  bookmarkBusy={bookmarkBusy}
                />
              </div>
            ))
          )}
        </div>
      )}

      <div className={`mt-3 flex shrink-0 items-center justify-between gap-2 ${isFocused ? 'hidden' : ''}`}>
        {/* Phones show the arrows alone (the name stays for assistive tech and
            as a tooltip), so the go-to field between them fits on one line. */}
        <Button variant="outline" size="sm" onClick={() => go(page - step)} disabled={page <= 1}
          aria-label="الصفحة السابقة" title="الصفحة السابقة" className="px-2.5 sm:px-3">
          <ChevronRight className="h-4 w-4" /> <span className="hidden sm:inline">السابق</span>
        </Button>
        <div className="flex flex-col items-center gap-1.5">
          <span dir="rtl" aria-live="polite" className="text-xs font-semibold tabular-nums text-muted-foreground">{pageLabel}</span>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const raw = jump;
              setJump('');
              setJumpHint(null);
              void resolveJump(raw).then((res) => {
                if (!res) {
                  setJumpHint('لم يتم العثور على المطلوب — جرّب رقم صفحة أو آية مثل 2:255');
                  return;
                }
                if (res.ayahKey) setTargetAyah(res.ayahKey);
                go(res.page);
              });
            }}
          >
            <Input aria-label="صفحة أو آية 2:255" value={jump} onChange={(e) => { setJump(e.target.value); setJumpHint(null); }}
              placeholder="صفحة أو آية 2:255"
              inputMode="text" enterKeyHint="go" dir="auto" className="h-8 w-36 px-2 text-center text-xs md:text-xs" />
            <Button type="submit" variant="secondary" size="sm" className="h-8 text-xs">انتقال</Button>
          </form>
          {jumpHint && <span role="alert" className="text-[11px] text-destructive">{jumpHint}</span>}
        </div>
        <Button variant="outline" size="sm" onClick={() => go(page + step)} disabled={page >= TOTAL_PAGES}
          aria-label="الصفحة التالية" title="الصفحة التالية" className="px-2.5 sm:px-3">
          <span className="hidden sm:inline">التالي</span> <ChevronLeft className="h-4 w-4" />
        </Button>
      </div>
      {!isLoggedIn && !isFocused && (
        <p className="mt-3 shrink-0 text-center text-[11px] text-muted-foreground">
          <a href="/auth/google" className="font-semibold text-primary hover:underline">سجّل الدخول</a> لمزامنة علاماتك على حسابك (تُحفظ على هذا الجهاز حالياً).
        </p>
      )}

      <div className="mt-3 shrink-0">
        <AudioPlayer
          ayahs={ayahs}
          reciterCode={reciterCode}
          setReciterCode={setReciterCode}
          onPlayRequest={() => startReader(currentAyahKey)}
        />
      </div>

      <Dialog open={usageOpen} onOpenChange={setUsageOpen}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-primary" />
              استهلاك البيانات
            </DialogTitle>
            <DialogDescription>بيانات التلاوة في القارئ والإذاعة</DialogDescription>
          </DialogHeader>
          <QuranUsageCard bare />
        </DialogContent>
      </Dialog>
    </div>
  );
}
