import { useTabList } from '@/Lib/useTabList';
import { NIGHTS_MODES, type NightsMode } from '../_lib/nightsMode';
import { nightsCopy } from '../_lib/nightsCopy';

const LABELS: Record<NightsMode, string> = {
  light: nightsCopy.modeLight,
  change: nightsCopy.modeChange,
  recurrence: nightsCopy.modeRecurrence,
};

const TAB = 'relative min-h-11 rounded-lg px-3 text-sm font-semibold text-nights-muted transition-colors hover:text-nights-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-nights-muted aria-selected:bg-nights-accent aria-selected:text-nights-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent';

/**
 * The stage's three layers, side by side: brightness, change across two dates,
 * and recurrence across years. Recurrence is disabled when the selected
 * calendar month has fewer than two published years in this record.
 *
 * The tab list is built by `Nights.tsx` alongside the stage's matching
 * tabpanel, so `tabs` carries its ids, roving tabIndex and arrow-key handling.
 */
export function NightsModeTabs({ recurrenceAvailable, tabs }: {
  recurrenceAvailable: boolean;
  tabs: ReturnType<typeof useTabList<NightsMode>>;
}) {
  return (
    <div {...tabs.tabListProps} aria-label={nightsCopy.modeGroup}
      className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-nights-border bg-nights-bg p-1">
      {NIGHTS_MODES.map((id) => {
        const unavailable = id === 'recurrence' && !recurrenceAvailable;
        return (
          <button
            key={id}
            type="button"
            {...tabs.tabProps(id)}
            disabled={unavailable}
            title={unavailable ? nightsCopy.recurrenceNeedsYears : undefined}
            className={TAB}
          >
            {LABELS[id]}
          </button>
        );
      })}
    </div>
  );
}
