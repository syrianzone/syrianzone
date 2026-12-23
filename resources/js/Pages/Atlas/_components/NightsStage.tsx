import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { governorateOptions } from '@/Domain/geography/governorates';
import { useTabList } from '@/Lib/useTabList';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { NIGHTS_MODES, type NightsMode } from '../_lib/nightsMode';
import { nightsControl } from './NightsTimeline';

const places = governorateOptions();
const LABELS: Record<NightsMode, string> = {
  sky: nightsCopy.modeSky,
  light: nightsCopy.modeLight,
  change: nightsCopy.modeChange,
};
const TAB = 'min-h-11 shrink-0 border-b-2 border-transparent px-1 text-sm font-semibold text-nights-muted hover:text-nights-ink aria-selected:border-nights-accent aria-selected:text-nights-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent disabled:opacity-50 sm:text-base';

export interface NightsStageProps {
  mode: NightsMode;
  /** The tabs this record can open. */
  modes?: readonly NightsMode[];
  onMode: (mode: NightsMode) => void;
  /** The stage replaced another one because its tab was pressed: keep focus on the tab. */
  focusTab?: boolean;
  gov?: string;
  onGov: (gov?: string) => void;
  govRef?: Ref<HTMLSelectElement>;
  tools?: ReactNode;
  map: ReactNode;
  side: ReactNode;
  children?: ReactNode;
}

/** The dark stage all three tabs share. It reads map, answer, then controls; from `lg` the answer sits beside both. */
export function NightsStage({ mode, modes = NIGHTS_MODES, onMode, focusTab, gov, onGov, govRef, tools, map, side, children }: NightsStageProps) {
  const tabs = useTabList({ ids: modes, active: mode, onChange: onMode });
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusTab) list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [focusTab]);
  return (
    <article id="nights-stage" tabIndex={-1} className="sz-nights-stage scroll-mt-20 rounded-2xl bg-nights-bg p-3 text-nights-ink sm:p-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div ref={list} {...tabs.tabListProps} aria-label={nightsCopy.modeGroup} className="flex max-w-full flex-wrap gap-x-5">
          {modes.map((id) => (
            <button key={id} type="button" {...tabs.tabProps(id)} className={TAB}>{LABELS[id]}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tools}
          <label className="flex items-center gap-2 text-sm text-nights-muted">
            <span className="sr-only">{nightsCopy.scopeLabel}</span>
            <select ref={govRef} value={gov ?? ''} onChange={(event) => onGov(event.target.value || undefined)} className={nightsControl}>
              <option value="">{nightsCopy.scopeAll}</option>
              {places.map(({ value, label }) => (
                <option key={value} value={value}>{fillNightsCopy(nightsCopy.scopeGovernorate, { place: label })}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div {...tabs.panelProps(mode)} className="mt-3 grid gap-x-8 gap-y-4 rounded-lg focus-visible:outline-2 focus-visible:outline-nights-accent lg:grid-cols-[19rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">{map}</div>
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">{side}</div>
        <div className="min-w-0 lg:col-start-2 lg:row-start-2">{children}</div>
      </div>
      {modes.filter((id) => id !== mode).map((id) => <div key={id} {...tabs.panelProps(id)} hidden />)}
    </article>
  );
}
