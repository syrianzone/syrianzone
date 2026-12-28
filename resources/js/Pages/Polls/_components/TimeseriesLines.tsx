import { useEffect } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts"

/** One drawn series: the data key, its legend label and its stroke colour. */
export interface TimeseriesLine {
    key: string
    name: string
    color: string
}

/**
 * The recharts drawing behind `TimeseriesChart`. It is its own module so the
 * charting library loads after the leaderboard instead of with it: the card,
 * its controls and the text table render (and server-render) without it.
 * `onReady` fires once the drawing has mounted, so the card can hold its PNG
 * download until there is a chart to capture.
 */
/**
 * `framed` draws for a share image: explicit axis and grid colours (the
 * capture cannot resolve Tailwind's), no tooltip or legend (the card prints
 * its own), and thicker lines that survive being scaled down in a chat.
 */
export interface ChartFrame {
    grid: string
    text: string
}

export default function TimeseriesLines({ data, lines, onReady, framed }: { data: object[]; lines: readonly TimeseriesLine[]; onReady?: () => void; framed?: ChartFrame }) {
    useEffect(() => {
        onReady?.()
    }, [onReady])

    return (
        <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                {framed ? (
                    <>
                        <CartesianGrid vertical={false} stroke={framed.grid} />
                        <XAxis dataKey="displayDate" minTickGap={40} tickMargin={10} tick={{ fill: framed.text, fontSize: 11, direction: "rtl" }} axisLine={{ stroke: framed.grid }} tickLine={false} />
                        <YAxis width={40} tick={{ fill: framed.text, fontSize: 11 }} axisLine={false} tickLine={false} />
                    </>
                ) : (
                    <>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-gray-200 dark:stroke-gray-700" />
                        <XAxis
                            dataKey="displayDate"
                            className="text-xs"
                            minTickGap={30}
                            tick={{ direction: "rtl" }}
                            tickMargin={10}
                        />
                        <YAxis className="text-xs" />
                        <Tooltip
                            contentStyle={{ backgroundColor: '#020817', borderColor: '#1e293b', borderRadius: '8px', direction: 'rtl' }}
                            itemStyle={{ color: '#f8fafc' }}
                        />
                        <Legend />
                    </>
                )}
                {lines.map((line) => (
                    <Line
                        key={line.key}
                        type="monotone"
                        dataKey={line.key}
                        name={line.name}
                        stroke={line.color}
                        strokeWidth={framed ? 2.5 : 2}
                        dot={false}
                        isAnimationActive={!framed}
                    />
                ))}
            </LineChart>
        </ResponsiveContainer>
    )
}
