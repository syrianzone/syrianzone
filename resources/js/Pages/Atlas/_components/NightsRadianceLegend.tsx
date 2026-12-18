import { LIT_THRESHOLD, logPosition, type NightsManifest } from '../_lib/nights';

export function NightsRadianceLegend({ manifest }: { manifest: NightsManifest }) {
  const { min, max } = manifest.display;
  return (
    <>
      <div className="sz-nights-legend min-w-[min(100%,10rem)] grow">
        <p className="text-xs text-nights-muted">المفتاح اللوني <span dir="ltr">· {manifest.source.units}</span></p>
        <div dir="ltr" className="relative mt-1 h-7 text-xs tabular-nums text-nights-muted">
          <div className="sz-nights-ramp h-2 rounded-sm" />
          <span className="absolute start-0 top-2">≤ {min}</span>
          {[LIT_THRESHOLD, 5, 50].filter((value) => value > min && value < max).map((value) => (
            <span key={value} className="sz-nights-legend-tick absolute top-0 -translate-x-1/2 pt-2"
              data-tick={value} style={{ insetInlineStart: `${logPosition(value, min, max) * 100}%` }}>{value}</span>
          ))}
          <span className="absolute end-0 top-2">≥ {max}</span>
        </div>
      </div>
      <span className="flex items-center gap-1.5 text-xs text-nights-muted">
        <span aria-hidden="true" className="sz-nights-hatch size-3 rounded-sm" />
        لا بيانات
      </span>
    </>
  );
}
