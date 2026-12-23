import { LIT_THRESHOLD, logPosition, type NightsManifest } from '../_lib/nights';
import { nightsCopy } from '../_lib/nightsCopy';

/**
 * The shared brightness key: ramp, threshold ticks and the qualitative words
 * under the ramp. Put it in `overlay` form inside the map, or inline beside a
 * thumbnail sheet.
 */
export function NightsRadianceLegend({ manifest, variant = 'inline' }: {
  manifest: NightsManifest;
  variant?: 'inline' | 'overlay';
}) {
  const { min, max } = manifest.display;
  const content = (
    <>
      <div className="sz-nights-legend min-w-[min(100%,10rem)] grow">
        <p className="text-xs text-nights-muted">
          {nightsCopy.legendTitle} <bdi dir="ltr">· {manifest.source.units}</bdi>
        </p>
        <div dir="ltr" className="relative mt-1 h-8 text-xs tabular-nums text-nights-muted">
          <div className="sz-nights-ramp h-2 rounded-sm" />
          <span className="absolute start-0 top-2">≤ {min}</span>
          {[LIT_THRESHOLD, 5, 50].filter((value) => value > min && value < max).map((value) => (
            <span key={value} className="sz-nights-legend-tick absolute top-0 -translate-x-1/2 pt-2"
              data-tick={value} style={{ insetInlineStart: `${logPosition(value, min, max) * 100}%` }}>{value}</span>
          ))}
          <span className="absolute end-0 top-2">≥ {max}</span>
        </div>
        <div className="flex justify-between text-[0.65rem] text-nights-muted">
          <span>{nightsCopy.legendDark}</span>
          <span>{nightsCopy.legendMid}</span>
          <span>{nightsCopy.legendBright}</span>
        </div>
        <p className="mt-0.5 text-[0.65rem] text-nights-muted">{nightsCopy.legendScaleNote}</p>
      </div>
      <span className="flex items-center gap-1.5 text-xs text-nights-muted">
        <span aria-hidden="true" className="sz-nights-hatch size-3 rounded-sm" />
        {nightsCopy.legendNone}
      </span>
    </>
  );
  if (variant === 'overlay') {
    return (
      <div className="sz-nights-legend-box flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-nights-border bg-nights-bg/85 p-2 backdrop-blur-sm">
        {content}
      </div>
    );
  }
  return <>{content}</>;
}
