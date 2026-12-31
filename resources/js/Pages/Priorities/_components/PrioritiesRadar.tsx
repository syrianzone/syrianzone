import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer
} from 'recharts';

export interface PrioritiesRadarRow {
  topic: string;
  current: number;
  comparison: number;
}

/**
 * The radar drawing in PrioritiesApp. It is its own module so recharts loads
 * after the page instead of with it: the surrounding card and its text table
 * render (and server-render) without it.
 */
export default function PrioritiesRadar({
  data,
  currentTitle,
  comparisonTitle,
}: {
  data: PrioritiesRadarRow[];
  currentTitle: string;
  comparisonTitle: string;
}) {
  return (
    <div className="flex h-full flex-col gap-1">
      {/* Left to right, or the labels beside the web are drawn back over it. */}
      <div dir="ltr" className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart cx="50%" cy="50%" outerRadius="66%" data={data} accessibilityLayer={false}>
            <PolarGrid stroke="hsl(var(--muted-foreground) / 0.25)" />
            <PolarAngleAxis
              dataKey="topic"
              tick={{
                fontSize: 13,
                fontWeight: 'bold',
                fontFamily: 'IBM Plex Sans Arabic',
                fill: 'hsl(var(--foreground))'
              }}
            />
            <PolarRadiusAxis
              angle={90}
              domain={[0, 45]}
              tick={false}
              axisLine={false}
            />
            <RechartsTooltip
              contentStyle={{ direction: 'rtl', backgroundColor: 'hsl(var(--popover))', borderColor: 'hsl(var(--border))', borderRadius: 8 }}
              labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 700 }}
              formatter={(value, name) => {
                const label = name === 'current' ? currentTitle : comparisonTitle;
                return [`%${String(value ?? '')}`, label];
              }}
            />
            <Radar
              name="current"
              dataKey="current"
              stroke="hsl(var(--primary))"
              strokeWidth={2.5}
              fill="hsl(var(--primary))"
              fillOpacity={0.15}
              dot={{ r: 4, fill: 'hsl(var(--primary))', stroke: 'hsl(var(--card))', strokeWidth: 1 }}
            />
            <Radar
              name="comparison"
              dataKey="comparison"
              stroke="hsl(var(--muted-foreground))"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              fill="hsl(var(--muted-foreground) / 0.06)"
              fillOpacity={1}
              dot={{ r: 3, fill: 'hsl(var(--muted-foreground))', stroke: 'hsl(var(--card))', strokeWidth: 1 }}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] font-semibold text-foreground">
        <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-primary" />{currentTitle}</li>
        <li className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-muted-foreground" />{comparisonTitle}</li>
      </ul>
    </div>
  );
}
