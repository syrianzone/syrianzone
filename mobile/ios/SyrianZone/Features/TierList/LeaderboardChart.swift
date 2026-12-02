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
  @State private var image: Image?
  @Environment(\.colorScheme) private var colorScheme

  /// The web chart's palette, in its order, as system colours.
  private static let palette: [Color] = [.blue, .red, .green, .orange, .purple, .cyan, .pink, .indigo, .yellow, .mint]

  private struct Plot: Identifiable {
    let id: String
    let candidateID: String
    /// The legend name, unique among the drawn lines.
    let name: String
    let date: Date
    let value: Int
  }

  var body: some View {
    let series = TierChart.rows(history: history, candidates: shown.map(\.candidateId), metric: metric, timeframe: timeframe, mode: mode)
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

      lines(shown, series)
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

      let preview = image ?? Image(systemName: "chart.xyaxis.line")
      ShareLink(item: preview, preview: SharePreview(title, image: preview)) {
        Label("مشاركة صورة المخطط", systemImage: "square.and.arrow.up")
      }
      .disabled(image == nil)
      .task(id: series) {
        image = shareImage(of: card(shown, series), width: 480, colorScheme: colorScheme)
      }
    } header: {
      Text(title)
    } footer: {
      Text("تقدم المرشحين عبر الزمن")
    }
  }

  /// The chart as the shared image shows it, under its title and choices.
  private func card(_ shown: [LeaderboardEntry], _ series: [TierChart.Row]) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(title).font(.headline)
      Text([metric.label, mode.label, timeframe.label].joined(separator: " · "))
        .font(.caption)
        .foregroundStyle(.secondary)
      lines(shown, series).frame(height: 260)
      Text(verbatim: "syrian.zone/tierlist/leaderboard")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
  }

  private func lines(_ shown: [LeaderboardEntry], _ series: [TierChart.Row]) -> some View {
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
    return Chart(plots) { plot in
      // One line per official's record: two officials can share a name.
      LineMark(x: .value("التاريخ", plot.date), y: .value(metric.label, plot.value), series: .value("المسؤول", plot.candidateID))
        .foregroundStyle(by: .value("المسؤول", plot.name))
        // A shape per line as well as a colour: colour alone fails colour-blind
        // readers, and the palette repeats after ten officials.
        .symbol(by: .value("المسؤول", plot.name))
        .symbolSize(16)
        .interpolationMethod(.monotone)
    }
    .chartForegroundStyleScale(domain: shown.map { names[$0.candidateId] ?? $0.name }, range: shown.map { color(of: $0.candidateId) })
    .chartLegend(position: .bottom, alignment: .leading)
    // Time runs left to right, as on the web chart.
    .environment(\.layoutDirection, .leftToRight)
  }

  private func color(of id: String) -> Color {
    let index = rows.firstIndex { $0.candidateId == id } ?? 0
    return Self.palette[index % Self.palette.count]
  }
}
