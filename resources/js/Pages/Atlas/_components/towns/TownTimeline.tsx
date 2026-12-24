import { Pause, Play } from 'lucide-react';

export interface TimelineBar {
  /** Written under the bar. Where only a few bars have one, all of them are shown. */
  label: string;
  /** What the slider says of the bar. */
  name: string;
  /** Null where the satellite has no reading. */
  value: number | null;
}

/** The bars under the map, oldest on the right as on `/atlas/nights`. One slider lies over them, so they can be dragged through. */
export function TownTimeline({ bars, step, playing, disabled, playable = true, playLabel = 'شغّل السنوات', onPlay, onPause, onStep }: {
  bars: TimelineBar[];
  step: number;
  playing: boolean;
  disabled: boolean;
  /** Whether there is a map to play on. */
  playable?: boolean;
  playLabel?: string;
  onPlay: () => void;
  onPause: () => void;
  onStep: (step: number) => void;
}) {
  // Below 0.5 is the sensor's own noise: it never fills the height.
  const top = Math.max(0.5, ...bars.map((bar) => bar.value ?? 0));
  const last = bars.length - 1;
  // A narrow row names the ends and the shown year; an end makes room for a neighbour.
  const few = bars.some(({ label }) => !label);
  const named = (i: number) => few || i === step || (i === 0 && step > 2) || (i === last && step < last - 2);
  return (
    <div className="flex items-end gap-3 px-[18px] pb-[18px] pt-2.5 lg:gap-4 lg:px-7 lg:pb-5 lg:pt-3.5">
      <button
        type="button"
        onClick={playing ? onPause : onPlay}
        disabled={disabled || !playable}
        aria-label={playing ? 'إيقاف' : playLabel}
        className="grid size-12 shrink-0 place-items-center rounded-full bg-nights-accent text-nights-accent-ink hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nights-accent focus-visible:ring-offset-2 focus-visible:ring-offset-nights-bg disabled:opacity-60"
      >
        {playing ? <Pause aria-hidden="true" className="size-5 fill-current" /> : <Play aria-hidden="true" className="size-5 fill-current" />}
      </button>
      <div className="@container relative min-w-0 flex-1 rounded-md has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-4 has-[input:focus-visible]:outline-nights-accent">
        <div aria-hidden="true" className="flex min-h-[74px] items-end gap-[3px] lg:gap-1">
          {bars.map((bar, i) => {
            const on = i === step;
            return (
              <div key={bar.name} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <i
                  className={`block w-full rounded-t-[3px] ${on ? 'bg-nights-accent' : 'bg-nights-land-line/55'}`}
                  style={{ height: Math.max(2, Math.round(((bar.value ?? 0) / top) * 48)) }}
                />
                <span className={`flex w-0 justify-center whitespace-nowrap text-sm tabular-nums ${named(i) ? '' : 'invisible @[34rem]:visible'} ${on ? 'font-bold text-nights-ink' : 'text-nights-muted'}`}>{bar.label || '\u00a0'}</span>
              </div>
            );
          })}
        </div>
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={step}
          disabled={disabled}
          onChange={(event) => onStep(Number(event.target.value))}
          aria-label="تاريخ الضوء على الخريطة"
          aria-valuetext={bars[step]?.name}
          className="sz-town-slider absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          style={{ ['--thumb' as string]: `${100 / bars.length}%` }}
        />
      </div>
    </div>
  );
}
