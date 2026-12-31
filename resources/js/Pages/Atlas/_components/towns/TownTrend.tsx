import { useUnitHistory } from '@/Domain/atlas/api';
import { periodAr } from '@/Domain/atlas/datasets';
import { formatNumber } from '@/Lib/number';

const WIDTH = 560;
const HEIGHT = 150;
const PAD = 6;

export interface TrendPoint {
  ym: string;
  count: number;
}

const monthsOf = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));

/**
 * The list of surveyed places changed between rounds, so a district's total
 * can fall though nobody left. A line with such a drop is not drawn.
 */
export function isSteady(points: readonly TrendPoint[]): boolean {
  return points.length > 2 && points.every((point, i) => i === 0 || point.count >= points[i - 1].count * 0.9);
}

/** People back in the town's district, survey by survey. Nothing is shown while it loads, fails, or cannot be compared. */
export function TownTrend({ districtId, districtName }: { districtId: string; districtName: string }) {
  const { data } = useUnitHistory(`dist:${districtId}`);
  const points = (data?.releases ?? []).flatMap(({ reference_period, values }) =>
    !reference_period || values.idp_returnees === undefined || values.abroad_arrivals === undefined ? [] : [{ ym: reference_period, count: values.idp_returnees + values.abroad_arrivals }]);
  if (!isSteady(points)) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const start = monthsOf(first.ym);
  const top = Math.max(...points.map((point) => point.count));
  const at = (point: TrendPoint) => ({
    x: WIDTH - PAD - ((monthsOf(point.ym) - start) / (monthsOf(last.ym) - start)) * (WIDTH - 2 * PAD),
    y: HEIGHT - PAD - (point.count / top) * (HEIGHT - 3 * PAD),
  });
  const line = points.map((point) => `${at(point).x.toFixed(1)} ${at(point).y.toFixed(1)}`).join('L');

  return (
    <section>
      <h2 className="font-display text-xl font-bold">العائدون إلى {districtId === 'damascus' ? '' : 'منطقة '}{districtName}</h2>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className="mt-3 block w-full overflow-visible">
        <path d={`M${line}L${PAD} ${HEIGHT}L${WIDTH - PAD} ${HEIGHT}Z`} className="fill-primary/10" />
        <path d={`M0 ${HEIGHT}H${WIDTH}`} className="stroke-border" />
        <path d={`M${line}`} fill="none" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" className="stroke-primary" />
        {[first, last].map((point) => <circle key={point.ym} cx={at(point).x} cy={at(point).y} r={5} className="fill-primary" />)}
      </svg>
      <div className="mt-2 flex justify-between text-[15px]">
        {[first, last].map((point, i) => (
          <p key={point.ym} className={i === 1 ? 'text-end' : undefined}>
            <b className="block tabular-nums">{formatNumber(point.count)}</b>
            {periodAr(point.ym)}
          </p>
        ))}
      </div>
    </section>
  );
}
