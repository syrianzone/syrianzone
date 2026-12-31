import { Play, X } from 'lucide-react';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nights-accent focus-visible:ring-offset-2 focus-visible:ring-offset-nights-bg';

/** Asks, under the town the map has just reached, whether to play its nights from the first year. */
export function YearsPrompt({ from, onPlay, onClose }: { from: string; onPlay: () => void; onClose: () => void }) {
  return (
    <div role="group" aria-label="عرض السنوات" className="absolute start-1/2 top-[calc(50%+46px)] flex w-max max-w-[calc(100%-24px)] translate-x-1/2 items-center rounded-xl border border-nights-land-line bg-nights-bg/95 p-1.5 ps-3.5 shadow-lg lg:ps-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2">
      <p className="me-2.5 text-sm font-semibold leading-snug text-balance lg:me-3 lg:text-[15px]">هل نعرض ليلها منذ {from}؟</p>
      <button type="button" onClick={onPlay} className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-nights-accent px-3 lg:gap-2 lg:px-4 font-semibold text-nights-accent-ink hover:brightness-110 ${FOCUS}`}>
        <Play aria-hidden="true" className="size-4 fill-current" />
        شغّل
      </button>
      <button type="button" onClick={onClose} aria-label="إغلاق" className={`grid size-11 shrink-0 place-items-center max-lg:-me-1 rounded-lg text-nights-muted hover:bg-nights-raised hover:text-nights-ink ${FOCUS}`}>
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
