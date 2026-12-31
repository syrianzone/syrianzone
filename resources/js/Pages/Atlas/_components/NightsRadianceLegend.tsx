import { LIT_THRESHOLD, logPosition, type NightsManifest } from '../_lib/nights';
import { nightsCopy } from '../_lib/nightsCopy';

/** The fixed brightness key. It sits under the map, where its labels have room. */
export function NightsRadianceLegend({ manifest }: { manifest: NightsManifest }) {
  const { min, max } = manifest.display;
  return (
    <div className="mt-2 flex w-full flex-wrap items-start gap-x-6 gap-y-1 text-xs text-nights-muted">
      <div className="sz-nights-legend min-w-[min(100%,14rem)] flex-1">
        <p>{nightsCopy.legendTitle} <bdi dir="ltr">({manifest.source.units})</bdi> · {nightsCopy.legendScaleNote}</p>
        <div dir="ltr" className="relative mt-1.5 h-7 tabular-nums">
          <div className="sz-nights-ramp h-2 rounded-sm" />
          <span className="absolute start-0 top-2.5">≤ {min}</span>
          {[LIT_THRESHOLD, 5, 50].filter((value) => value > min && value < max).map((value) => (
            <span key={value} className="sz-nights-legend-tick absolute top-0 -translate-x-1/2 pt-2.5"
              data-tick={value} style={{ insetInlineStart: `${logPosition(value, min, max) * 100}%` }}>{value}</span>
          ))}
          <span className="absolute end-0 top-2.5">≥ {max}</span>
        </div>
      </div>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="sz-nights-hatch size-3 rounded-sm" />
        {nightsCopy.legendNone}
      </span>
    </div>
  );
}
