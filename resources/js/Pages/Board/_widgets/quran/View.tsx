import { ChevronLeft, ChevronRight, Loader2, Pause, Play, Radio } from 'lucide-react';
import { WidgetShell } from '../../_components/WidgetShell';
import type { WidgetProps } from '../../_lib/types';
import type { QuranConfig } from './index';
import QuranWordWindow from '@/Domain/quran/QuranWordWindow';
import RecitationPicker from '@/Domain/quran/RecitationPicker';
import { SURAH_NAMES_AR, recitationByCode } from '@/Domain/quran/quran';
import { useQuranPlayer } from '@/Domain/quran/quranPlayer';

const ARROW = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

/**
 * Followed recitation on the board: the words around the one being recited,
 * sharing playback with the Muslim corner's radio/reader.
 */
export default function QuranView({ rows }: WidgetProps<QuranConfig>) {
  const playing = useQuranPlayer((s) => s.playing);
  const loading = useQuranPlayer((s) => s.loading);
  const error = useQuranPlayer((s) => s.error);
  const current = useQuranPlayer((s) => s.current);
  const recitationCode = useQuranPlayer((s) => s.recitationCode);
  const setRecitation = useQuranPlayer((s) => s.setRecitation);
  const playContinuous = useQuranPlayer((s) => s.playContinuous);
  const toggle = useQuranPlayer((s) => s.toggle);
  const next = useQuranPlayer((s) => s.next);
  const prev = useQuranPlayer((s) => s.prev);

  const startOrToggle = () => {
    if (current) toggle();
    else playContinuous({ recitationCode });
  };

  return (
    <WidgetShell title="إذاعة القرآن الكريم" icon={Radio}>
      <div dir="rtl" className="flex h-full flex-col justify-center gap-1.5 px-3 py-2">
        <p className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
          {current && (
            <span className="font-semibold text-foreground">
              {SURAH_NAMES_AR[current.surah] ?? `سورة ${current.surah}`} · آية {current.ayah}
            </span>
          )}
          {/* from sm up the picker itself names the reciter */}
          <span className="sm:hidden">{recitationByCode(recitationCode).nameAr}</span>
        </p>

        {current && <QuranWordWindow compact={rows < 3} showSurahName={false} />}

        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={prev} className={ARROW} title="الآية السابقة" aria-label="الآية السابقة">
              <ChevronRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={startOrToggle}
              disabled={loading}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
              title={playing ? 'إيقاف مؤقت' : 'تشغيل'}
              aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : playing ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current ms-0.5" />
              )}
            </button>

            <button type="button" onClick={next} className={ARROW} title="الآية التالية" aria-label="الآية التالية">
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          <RecitationPicker value={recitationCode} onChange={setRecitation} />
        </div>
      </div>
    </WidgetShell>
  );
}
