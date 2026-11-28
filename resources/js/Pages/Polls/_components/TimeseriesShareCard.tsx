import { forwardRef, lazy, Suspense } from "react"
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT, ShareNode } from "@/Components/share/BrandShareFrame"
import type { TimeseriesLine } from "./TimeseriesLines"

const TimeseriesLines = lazy(() => import("./TimeseriesLines"))

interface Props {
    id: string
    title: string
    subtitleText: string
    chartData: object[]
    chartLines: readonly TimeseriesLine[]
    themeId: string
}

/** The poll progress chart framed for sharing: title, the lines on the card's own ground, and a legend. */
const TimeseriesShareCard = forwardRef<HTMLDivElement, Props>(function TimeseriesShareCard(
    { id, title, subtitleText, chartData, chartLines, themeId },
    ref,
) {
    return (
        <BrandShareFrame ref={ref} id={id} themeId={themeId} moduleLabel="استطلاعات الرأي" shareUrl="syrian.zone/polls" format="landscape" width={680}>
            {(tokens) => (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div>
                        <div style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 30, lineHeight: 1.2, color: tokens.ink }}>{title}</div>
                        <div style={{ fontSize: 12.5, color: tokens.muted, marginTop: 6 }}>{subtitleText}</div>
                    </div>

                    <div style={{ height: 280, width: "100%" }} dir="ltr">
                        <Suspense fallback={null}>
                            <TimeseriesLines
                                data={chartData}
                                lines={chartLines}
                                framed={{ grid: tokens.isDark ? "rgba(238,240,255,0.10)" : "rgba(23,26,46,0.08)", text: tokens.muted }}
                            />
                        </Suspense>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px", paddingTop: 12, borderTop: `1px solid ${tokens.border}` }}>
                        {chartLines.map((line) => (
                            <span key={line.key} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 600, color: tokens.ink }}>
                                <ShareNode size={9} color={line.color} />
                                {line.name}
                            </span>
                        ))}
                    </div>
                </div>
            )}
        </BrandShareFrame>
    )
})

export default TimeseriesShareCard
