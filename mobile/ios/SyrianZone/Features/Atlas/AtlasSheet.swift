import Charts
import ComposableArchitecture
import SwiftUI

/// The website's panel for one governorate on the rainfall or the climate
/// layer. The map stays usable behind it at medium height, so another tap
/// on the map changes the governorate.
struct AtlasGovernorateSheet: View {
  let store: StoreOf<AtlasFeature>
  let pick: AtlasPick

  var body: some View {
    let id = pick.governorate
    NavigationStack {
      Group {
        if pick.layer == .rainfall {
          let years = store.state.rainfall(GovernorateFacts.all.first { $0.id == id }?.pcode ?? "")
          if years.isEmpty {
            ContentUnavailableView("لا توجد بيانات مطرية", systemImage: "cloud.rain")
          } else {
            AtlasRainfallDetail(name: store.state.name(id), years: years)
          }
        } else if let city = store.cities[id] {
          AtlasClimateDetail(city: city, sources: store.environment?.metadata.dataSources ?? [])
        } else {
          ContentUnavailableView("لا توجد بيانات بيئية", systemImage: "thermometer.sun")
        }
      }
      .navigationTitle(store.state.name(id))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("إغلاق", systemImage: "xmark") { store.send(.governorateTapped(nil)) }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    .presentationBackgroundInteraction(.enabled(upThrough: .medium))
  }
}

private struct AtlasRainfallDetail: View {
  let name: String
  let years: [AtlasRainfallYear]

  var body: some View {
    List {
      Section {
        Chart(years, id: \.year) { year in
          BarMark(x: .value("العام", String(year.year)), y: .value("الهطول", year.rainfall))
            .foregroundStyle(.cyan.gradient)
        }
        .frame(height: 160)
        .padding(.vertical, 6)
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityLabel("الهطول السنوي في \(name)")
      } footer: {
        Text("تفاصيل الهطولات المطرية السنوية")
      }
      Section("الهطول (ملم)") {
        ForEach(years.reversed(), id: \.year) { year in
          LabeledContent(String(year.year)) {
            Text(AtlasNumber.fixed(year.rainfall, 1)).monospacedDigit()
          }
        }
      }
    }
  }
}

/// The website's climate panel for one governorate. A reading that the
/// weather source did not give is left out.
private struct AtlasClimateDetail: View {
  let city: AtlasCity
  let sources: [String]

  var body: some View {
    let now = city.currentConditions
    let tomorrow = city.dailyForecastSummary
    let air = city.airQuality
    let drought = city.droughtRisk
    List {
      Section {
        // A failed hourly fetch leaves the current reading empty.
        if let temperature = now.temperatureCelsius {
          VStack(alignment: .leading, spacing: 4) {
            Text("\(AtlasNumber.plain(temperature))°C")
              .font(.system(size: 44, weight: .bold, design: .rounded).monospacedDigit())
            if let feelsLike = now.feelsLikeCelsius {
              // The isolate keeps "6.8°C" in order after Arabic text.
              Text("المحسوسة \u{2066}\(AtlasNumber.plain(feelsLike))°C\u{2069}").font(.subheadline).foregroundStyle(.secondary)
            }
            if let description = now.weatherDescription {
              Text(AtlasFeature.weather(description))
            }
          }
          .accessibilityElement(children: .combine)
        }
        InfoRow("الإحداثيات", "\(AtlasNumber.fixed(city.coordinates.latitude, 2))°N, \(AtlasNumber.fixed(city.coordinates.longitude, 2))°E")
        InfoRow("السكان", city.population.map(AtlasNumber.grouped))
      }
      AtlasReadings(title: "توقعات الغد", rows: [
        ("القصوى", tomorrow.tomorrowMaxTempC.map { "\(AtlasNumber.plain($0))°" }),
        ("الدنيا", tomorrow.tomorrowMinTempC.map { "\(AtlasNumber.plain($0))°" }),
        ("الهطول المتوقع", tomorrow.tomorrowPrecipitationMm.map { "\(AtlasNumber.plain($0)) ملم" })
      ])
      AtlasReadings(title: "الحالة الجوية", rows: conditions)
      if let aqi = air.estimatedAqi {
        Section {
          LabeledContent("مؤشر جودة الهواء (AQI)") {
            Pill(text: "\(aqi)", color: aqi <= 50 ? .green : aqi <= 100 ? .orange : .red)
          }
          InfoRow("التصنيف", air.category)
        } header: {
          Text("جودة الهواء")
        } footer: {
          if let advice = air.healthRecommendation {
            Text(advice)
          }
        }
      }
      if let risk = drought.droughtRisk {
        Section("مخاطر الجفاف") {
          LabeledContent("درجة الخطر") {
            Pill(text: AtlasNumber.droughtLabel(risk), color: Self.droughtColor(risk))
          }
          InfoRow("التصنيف", drought.classification)
          InfoRow("الهطول السنوي", drought.annualPrecipitationMm.map { "\(AtlasNumber.fixed($0, 1)) ملم" })
          InfoRow("أشهر الجفاف", drought.drySeasonMonths.map { "\($0.count) أشهر" })
        }
      }
      AtlasReadings(title: "اتجاهات المناخ", rows: trends)
      AtlasReadings(title: "الملخص التاريخي", rows: history)
      if !sources.isEmpty {
        Section("مصادر البيانات") {
          Text(sources.joined(separator: "، ")).font(.subheadline)
        }
      }
    }
  }

  private var conditions: [(String, String?)] {
    let now = city.currentConditions
    let direction = now.windDirectionDegrees.map { " · " + AtlasNumber.compassPoint($0) } ?? ""
    return [
      ("درجة الحرارة", now.temperatureCelsius.map { "\(AtlasNumber.plain($0))°C" }),
      ("الرطوبة", now.humidityPercent.map { "\(AtlasNumber.plain($0))%" }),
      ("الرياح", now.windSpeedKmh.map { "\(AtlasNumber.plain($0)) كم/س" + direction }),
      ("الضغط الجوي", now.pressureMslHpa.map { "\(AtlasNumber.fixed($0, 0)) hPa" }),
      ("الغطاء السحابي", now.cloudCoverPercent.map { "\(AtlasNumber.plain($0))%" }),
      ("الهطول الحالي", now.precipitationMm.map { "\(AtlasNumber.plain($0)) ملم" })
    ]
  }

  private var trends: [(String, String?)] {
    let trends = city.climateTrends
    return [
      ("انحراف الحرارة", trends.temperatureTrendCelsius.map { "\(AtlasNumber.plain($0))°C" }),
      ("معدل التغير السنوي", trends.temperatureChangeRatePerYear.map { "\u{2066}\(AtlasNumber.plain($0))°C\u{2069}/سنة" }),
      ("تغير الهطول", trends.rainfallTrendMm.map { "\(AtlasNumber.plain($0)) ملم" }),
      ("متوسط الهطول السنوي", trends.averageAnnualRainfallMm.map { "\(AtlasNumber.plain($0)) ملم" }),
      ("متوسط الضغط السطحي", trends.avgSurfacePressureHpa.map { "\(AtlasNumber.fixed($0, 1)) hPa" })
    ]
  }

  private var history: [(String, String?)] {
    let history = city.historicalSummary
    let period = history.periodStart.flatMap { start in history.periodEnd.map { "\(start) إلى \($0)" } }
    let range = history.avgMinTempC.flatMap { low in history.avgMaxTempC.map { "\(AtlasNumber.plain(low))° - \(AtlasNumber.plain($0))°" } }
    return [
      ("الفترة", period),
      ("نطاق الحرارة", range),
      ("إجمالي الهطول", history.totalPrecipitationMm.map { "\(AtlasNumber.plain($0)) ملم" }),
      ("أعلى سرعة رياح", history.maxWindSpeedKmh.map { "\(AtlasNumber.plain($0)) كم/س" }),
      ("متوسط الضغط السطحي", history.avgSurfacePressureHpa.map { "\(AtlasNumber.fixed($0, 1)) hPa" })
    ]
  }

  private static func droughtColor(_ risk: String) -> Color {
    switch risk.lowercased() {
    case "very high": .red
    case "high", "moderate", "medium": .orange
    default: .green
    }
  }
}

/// A titled group of readings. A missing reading is left out, and a group
/// with no readings is left out.
private struct AtlasReadings: View {
  let title: String
  let rows: [(String, String?)]

  var body: some View {
    let shown = rows.compactMap { label, value in value.map { (label, $0) } }
    if !shown.isEmpty {
      Section(title) {
        ForEach(shown, id: \.0) { label, value in
          LabeledContent(label) {
            Text(value).monospacedDigit()
          }
        }
      }
    }
  }
}
