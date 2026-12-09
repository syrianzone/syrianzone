import Charts
import SwiftUI

/// The promises the list is showing, drawn as charts: the list's other view,
/// as on the website. The sections go inside the list in place of the rows.
struct PromiseChartsView: View {
  let promises: [PromiseSummary]

  var body: some View {
    Section("حالة الوعود") {
      StateChart(counts: PromiseCharts.counts(promises), total: promises.count)
    }
    Section("الوعود التي أُطلقت والتي حُسمت، تراكمياً") {
      TrendChart(points: PromiseCharts.trend(promises, today: PromiseCharts.today(promises)))
    }
    Section("الوعود حسب القطاع") {
      BreakdownChart(rows: PromiseCharts.bySector(promises), limit: 6)
    }
    Section("الوعود حسب المسؤول") {
      BreakdownChart(rows: PromiseCharts.bySpeaker(promises), limit: 8)
    }
  }
}

/// A ring split by group with the total in its hole, and each group's count
/// and share. The list of groups is also the legend of the bars below.
private struct StateChart: View {
  let counts: [PromiseStateFilter: Int]
  let total: Int
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    Group {
      // Under the ring at the accessibility text sizes: beside it there is
      // no room for a whole label.
      if typeSize.isAccessibilitySize {
        VStack(spacing: 16) {
          ring
          legend
        }
      } else {
        HStack(spacing: 16) {
          ring
          legend
        }
      }
    }
    .padding(.vertical, 4)
  }

  private var ring: some View {
    Chart {
      ForEach(PromiseCharts.groups) { group in
        SectorMark(angle: .value("الوعود", counts[group, default: 0]), innerRadius: .ratio(0.7), angularInset: 1.5)
          .cornerRadius(4)
          .foregroundStyle(group.color)
      }
    }
    .chartLegend(.hidden)
    .frame(width: 116, height: 116)
    .overlay {
      VStack(spacing: 0) {
        Text("\(total)").font(.system(size: 28, weight: .black, design: .rounded).monospacedDigit())
        // The hole has a fixed size, and the caption would grow out of it.
        if !typeSize.isAccessibilitySize {
          Text("وعداً معروضاً").font(.caption2).foregroundStyle(.secondary)
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("حالة الوعود المعروضة")
    .accessibilityValue(PromiseCharts.describe(counts))
  }

  private var legend: some View {
    VStack(spacing: 8) {
      ForEach(PromiseCharts.groups) { group in
        HStack(spacing: 8) {
          RoundedRectangle(cornerRadius: 4, style: .continuous).fill(group.color).frame(width: 12, height: 12)
          Text(group.groupLabel).foregroundStyle(.secondary)
          Spacer(minLength: 4)
          Text("\(counts[group, default: 0])").bold()
          Text("\(PromiseText.percent(counts[group, default: 0], of: total))%")
            .font(.caption.monospacedDigit())
            .foregroundStyle(.secondary)
            .frame(minWidth: 34, alignment: .trailing)
        }
        .font(.subheadline.monospacedDigit())
        .accessibilityElement(children: .combine)
      }
    }
  }
}

/// Two running totals as stepped lines. The gap between them is what was
/// awaiting a verdict.
private struct TrendChart: View {
  let points: [PromiseCharts.TrendPoint]

  var body: some View {
    if let last = points.last {
      let summary = "أُطلقت \(last.made) · حُسمت \(last.settled) · بانتظار الحسم \(last.made - last.settled)"
      VStack(alignment: .leading, spacing: 8) {
        Text("حتى اليوم: \(summary)").font(.footnote).foregroundStyle(.secondary)
        Chart {
          ForEach(series, id: \.name) { item in
            ForEach(item.points, id: \.date) { point in
              LineMark(x: .value("الشهر", point.date, unit: .month), y: .value("الوعود", point.count))
                .foregroundStyle(by: .value("السلسلة", item.name))
                .interpolationMethod(.stepEnd)
            }
          }
        }
        .chartForegroundStyleScale(["أُطلقت": Color.primary, "حُسمت": Color.green])
        .chartLegend(position: .bottom, alignment: .leading)
        // Time runs left to right, as in the app's other charts.
        .environment(\.layoutDirection, .leftToRight)
        .frame(height: 200)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("الوعود التي أُطلقت والتي حُسمت حتى نهاية كل شهر")
        .accessibilityValue(summary)
      }
      .padding(.vertical, 4)
    }
  }

  private var series: [(name: String, points: [(date: Date, count: Int)])] {
    // Mid-month, so no time zone can move a point into the month beside it.
    let dated = points.compactMap { point in
      SyriaCalendar.date(year: point.year, month: point.month, day: 15).map { (date: $0, point: point) }
    }
    return [
      (name: "أُطلقت", points: dated.map { (date: $0.date, count: $0.point.made) }),
      (name: "حُسمت", points: dated.map { (date: $0.date, count: $0.point.settled) })
    ]
  }
}

/// One bar a row, as long as the row's share of the largest and split by
/// group, with the name before it and the total after.
private struct BreakdownChart: View {
  let rows: [PromiseCharts.Row]
  /// Rows shown before "show all".
  let limit: Int
  @State private var expanded = false
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    let largest = rows.first?.total ?? 1
    ForEach(expanded ? rows : Array(rows.prefix(limit))) { row in
      Group {
        // The name goes above its bar at the accessibility text sizes:
        // beside the bar it was cut.
        if typeSize.isAccessibilitySize {
          VStack(alignment: .leading, spacing: 4) {
            Text(row.label).font(.footnote)
            bar(row, largest: largest)
          }
        } else {
          HStack(spacing: 8) {
            Text(row.label).font(.footnote).lineLimit(2).frame(width: 116, alignment: .leading)
            bar(row, largest: largest)
          }
        }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("\(row.label): \(row.total)")
      .accessibilityValue(PromiseCharts.describe(row.counts))
    }
    if rows.count > limit {
      Button(expanded ? "عرض أقل" : "عرض الكل (\(rows.count))") { expanded.toggle() }
        .font(.footnote)
    }
  }

  /// The bar, then the row's total.
  private func bar(_ row: PromiseCharts.Row, largest: Int) -> some View {
    HStack(spacing: 8) {
      Chart {
        ForEach(PromiseCharts.groups) { group in
          BarMark(x: .value("الوعود", row.counts[group, default: 0]))
            .foregroundStyle(group.color)
        }
      }
      .chartXScale(domain: 0...largest)
      .chartXAxis(.hidden)
      .chartYAxis(.hidden)
      .chartLegend(.hidden)
      .frame(height: 14)
      Text("\(row.total)").font(.footnote.bold().monospacedDigit()).frame(minWidth: 24, alignment: .trailing)
    }
  }
}
