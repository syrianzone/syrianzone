import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { governorateOptions } from '@/Domain/geography/governorates';
import { useTabList } from '@/Lib/useTabList';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { NIGHTS_MODES, type NightsMode } from '../_lib/nightsMode';

const places = governorateOptions();
const ALL_GOV = '__all__';
const LABELS: Record<NightsMode, string> = {
  sky: nightsCopy.modeSky,
  light: nightsCopy.modeLight,
  change: nightsCopy.modeChange,
  returned: nightsCopy.modeReturned,
};
const TAB =
  'min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-card aria-selected:text-foreground aria-selected:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-9';
export const themedControl =
  'min-h-11 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-9';

export interface NightsStageProps {
  mode: NightsMode;
  /** The tabs this record can open. */
  modes?: readonly NightsMode[];
  onMode: (mode: NightsMode) => void;
  /** The stage replaced another one because its tab was pressed: keep focus on the tab. */
  focusTab?: boolean;
  gov?: string;
  onGov: (gov?: string) => void;
  govRef?: Ref<HTMLButtonElement>;
  tools?: ReactNode;
  map: ReactNode;
  /** The readout beside the map; without one the map takes the whole width. */
  side?: ReactNode;
  /** Controls directly driving the dark map viewport (timeline, comparison, cell history). */
  children?: ReactNode;
  /** Themed below-the-fold sections rendered outside the dark observatory viewport. */
  below?: ReactNode;
}

/**
 * Hybrid Observatory stage shared by all four tabs:
 * - Themed Atlas toolbar above (mode tabs, governorate scope, satellite selector).
 * - Split grid matching `/atlas` & `/atlas/telecom`: themed side readout card + calibrated dark map viewport.
 * - Full-width themed `below` slot for secondary content (places, methodology, data tables).
 */
export function NightsStage({ mode, modes = NIGHTS_MODES, onMode, focusTab, gov, onGov, govRef, tools, map, side, children, below }: NightsStageProps) {
  const tabs = useTabList({ ids: modes, active: mode, onChange: onMode });
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusTab) list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [focusTab]);
  return (
    <div id="nights-stage" tabIndex={-1} className="scroll-mt-20 focus-visible:outline-none" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-y border-border py-3">
        <div
          ref={list}
          {...tabs.tabListProps}
          aria-label={nightsCopy.modeGroup}
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 max-sm:w-full sm:inline-flex sm:max-w-full sm:flex-wrap"
        >
          {modes.map((id) => (
            <button key={id} type="button" {...tabs.tabProps(id)} className={TAB}>{LABELS[id]}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tools}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <label htmlFor="nights-scope" className="sr-only">{nightsCopy.scopeLabel}</label>
            <Select value={gov ?? ALL_GOV} onValueChange={(value) => onGov(value === ALL_GOV ? undefined : value)}>
              <SelectTrigger id="nights-scope" ref={govRef} className="h-11 min-w-[11rem] bg-card sm:h-9">
                <SelectValue placeholder={nightsCopy.scopeAll} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_GOV}>{nightsCopy.scopeAll}</SelectItem>
                {places.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>{fillNightsCopy(nightsCopy.scopeGovernorate, { place: label })}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div
        {...tabs.panelProps(mode)}
        className="mt-4 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,2.4fr)] lg:gap-5">
          <div className={`sz-nights-stage min-w-0 space-y-3 overflow-hidden rounded-xl border border-border bg-nights-bg p-3 text-nights-ink sm:p-4 ${side ? 'lg:col-start-2 lg:row-start-1' : 'lg:col-span-2'}`}>
            {map}
            {children}
          </div>
          {side && (
            <aside className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5 lg:col-start-1 lg:row-start-1">
              {side}
            </aside>
          )}
        </div>
        {below}
      </div>
      {modes.filter((id) => id !== mode).map((id) => <div key={id} {...tabs.panelProps(id)} hidden />)}
    </div>
  );
}
