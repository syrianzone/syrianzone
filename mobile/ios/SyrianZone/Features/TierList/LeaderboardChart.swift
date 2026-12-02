import Charts
import SwiftUI

/// The web's `TimeseriesChart`: the chosen candidates' points or votes over
/// time, as a running total or per period, by day, week, month or year.
struct LeaderboardChartSection: View {
  let title: String
  /// The category's candidates, best first. Their order picks their colours.
  let rows: [LeaderboardEntry]
  /// The candidates drawn: the picked ones, or the top five.
  let shown: [LeaderboardEntry]
  let showsTopFive: Bool
  let history: [String: [TierChart.Point]]
  /// Picks a candidate's chip, or nil for the top five.
  let pick: (String?) -> Void
  @State private var mode = TierChart.Mode.cumulative
  @State private var metric = TierChart.Metric.score
  @State private var timeframe = TierChart.Timeframe.day
  @Environment(\.colorScheme) private var colorScheme

  /// The web chart's palette, in its order, as system colours.
  private static let palette: [Color] = [.blue, .red, .green, .orange, .purple, .cyan, .pink, .indigo, .yellow, .mint]

  private struct Plot: Identifiable, Sendable {
    let id: String
    let candidateID: String
    /// The legend name, unique among the drawn lines.
    let name: String
    let date: Date
    let value: Int
  }

  var body: some View {
    let series = TierChart.rows(history: history, candidates: shown.map(\.candidateId), metric: metric, timeframe: timeframe, mode: mode)
    let names = TierChart.seriesNames(shown.map { ($0.candidateId, $0.name, $0.rank) })
    // Each day is plotted at noon in the device's calendar, so the axis
    // shows the day the server counted in every time zone.
    let plots = shown.flatMap { row in
      series.compactMap { point in
        TierChart.noon(point.day, in: .current).map {
          Plot(id: row.candidateId + point.day, candidateID: row.candidateId, name: names[row.candidateId] ?? row.name, date: $0, value: point.values[row.candidateId] ?? 0)
        }
      }
    }
    let legend = shown.map { (name: names[$0.candidateId] ?? $0.name, color: color(of: $0.candidateId)) }
    let value = metric.label
    let subtitle = [metric.label, mode.label, timeframe.label].joined(separator: " · ")
    Section {
      Picker("طريقة العرض", selection: $mode) {
        ForEach(TierChart.Mode.allCases, id: \.self) { Text($0.label).tag($0) }
      }
      .pickerStyle(.segmented)
      Picker("القيمة المعروضة", selection: $metric) {
        ForEach(TierChart.Metric.allCases, id: \.self) { Text($0.label).tag($0) }
      }
      .pickerStyle(.segmented)
      Picker("المدى الزمني", selection: $timeframe) {
        ForEach(TierChart.Timeframe.allCases, id: \.self) { Text($0.label).tag($0) }
      }
      .pickerStyle(.segmented)

      Self.lines(plots, value: value, legend: legend)
        .frame(height: 240)
        .padding(.vertical, 8)
        .accessibilityLabel("\(title): \([metric.label, mode.label, timeframe.label].joined(separator: "، "))")

      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          CategoryChip(title: "الكل (أفضل 5)", selected: showsTopFive) { pick(nil) }
          ForEach(rows, id: \.candidateId) { row in
            CategoryChip(title: row.name, selected: !showsTopFive && shown.contains { $0.candidateId == row.candidateId }) {
              pick(row.candidateId)
            }
          }
        }
      }

      // The image is drawn only when the person shares it: drawing it on
      // each option change stalled the screen.
      ShareLink(
        item: ShareCard { [title, subtitle, plots, value, legend, colorScheme] in
          sharePNG(of: VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.headline)
            Text(subtitle).font(.caption).foregroundStyle(.secondary)
            Self.lines(plots, value: value, legend: legend).frame(height: 260)
            Text(verbatim: "syrian.zone/tierlist/leaderboard").font(.caption).foregroundStyle(.secondary)
          }, width: 480, colorScheme: colorScheme)
        },
        preview: SharePreview(title, image: Image(systemName: "chart.xyaxis.line"))
      ) {
        Label("مشاركة صورة المخطط", systemImage: "square.and.arrow.up")
      }
    } header: {
      Text(title)
    } footer: {
      Text("تقدم المرشحين عبر الزمن")
    }
  }

  private static func lines(_ plots: [Plot], value: String, legend: [(name: String, color: Color)]) -> some View {
    Chart(plots) { plot in
      // One line per official's record: two officials can share a name.
      LineMark(x: .value("التاريخ", plot.date), y: .value(value, plot.value), series: .value("المسؤول", plot.candidateID))
        .foregroundStyle(by: .value("المسؤول", plot.name))
        // A shape per line as well as a colour: colour alone fails colour-blind
        // readers, and the palette repeats after ten officials.
        .symbol(by: .value("المسؤول", plot.name))
        .symbolSize(16)
        .interpolationMethod(.monotone)
    }
    .chartForegroundStyleScale(domain: legend.map(\.name), range: legend.map(\.color))
    .chartLegend(position: .bottom, alignment: .leading)
    // Time runs left to right, as on the web chart.
    .environment(\.layoutDirection, .leftToRight)
  }

  private func color(of id: String) -> Color {
    let index = rows.firstIndex { $0.candidateId == id } ?? 0
    return Self.palette[index % Self.palette.count]
  }
}
