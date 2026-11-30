import ComposableArchitecture
import SwiftUI

// The Roznama's sections. Each takes `now` from the screen's once-a-minute
// timeline, so the day, the next prayer and the countdowns move together.

// MARK: - Today

struct RoznamaTodaySection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 6) {
        TimelineView(.periodic(from: .now, by: 1)) { context in
          Text(SyriaCalendar.clock(context.date))
            .font(.system(.largeTitle, design: .rounded).weight(.bold))
            .monospacedDigit()
        }
        Text(SyriaCalendar.label(now, weekday: true))
          .font(.headline)
        Text(store.prayer?.hijriLabel ?? SyriaCalendar.hijriLabel(now))
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      .accessibilityElement(children: .combine)

      Picker(selection: Binding(
        get: { store.governorate },
        set: { store.send(.governorateSelected($0)) }
      )) {
        ForEach(SyrianGovernorate.allCases) { governorate in
          Text(governorate.nameAr).tag(governorate)
        }
      } label: {
        Label("المحافظة", systemImage: "location")
      }
      .tint(.primary)

      if let weather = store.weather {
        WeatherRow(weather: weather)
      }
    } footer: {
      Text("بتوقيت دمشق")
    }
  }
}

private struct WeatherRow: View {
  let weather: Weather

  var body: some View {
    let labels = RoznamaData.shared.weather
    VStack(alignment: .leading, spacing: 12) {
      HStack(spacing: 12) {
        Image(systemName: WeatherSymbols.current(weather.icon))
          .symbolRenderingMode(.multicolor)
          .font(.largeTitle)
        VStack(alignment: .leading) {
          Text("\(weather.temp)°").font(.title2.weight(.semibold))
          if let description = labels.descriptions[weather.description.lowercased()] ?? weather.description.nonEmptyArabic {
            Text(description).font(.subheadline).foregroundStyle(.secondary)
          }
        }
      }
      .accessibilityElement(children: .combine)
      if !weather.forecast.isEmpty {
        HStack {
          ForEach(weather.forecast, id: \.date) { day in
            VStack(spacing: 4) {
              Text(weekday(day.date)).font(.caption).foregroundStyle(.secondary)
              Image(systemName: WeatherSymbols.forecast(day.code))
                .symbolRenderingMode(.multicolor)
                .frame(height: 22)
              Text("\(day.max)°").font(.caption.weight(.semibold))
              Text("\(day.min)°").font(.caption).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(
              "\(weekday(day.date)): \(labels.codes[String(day.code)] ?? "") العظمى \(day.max) والصغرى \(day.min)"
            )
          }
        }
      }
    }
    .padding(.vertical, 4)
  }

  private func weekday(_ iso: String) -> String {
    guard let date = SyriaCalendar.parseISODay(iso) else { return "" }
    let index = SyriaCalendar.gregorian.component(.weekday, from: date)
    return SyriaCalendar.weekdays[index - 1]
  }
}

extension String {
  /// The text when it's Arabic; nil for an untranslated English description.
  fileprivate var nonEmptyArabic: String? {
    contains { ("\u{0600}"..."\u{06FF}").contains($0) } ? self : nil
  }
}

// MARK: - Prayer

struct RoznamaPrayerSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    Section {
      if let prayer = store.prayer {
        let moments = PrayerSchedule.moments(prayer.timings.additionalProperties, on: now)
        let next = PrayerSchedule.next(in: moments, after: now)
        if let next {
          HStack {
            VStack(alignment: .leading, spacing: 2) {
              Text(next.isPrayer ? "الصلاة القادمة" : "القادم").font(.caption).foregroundStyle(.secondary)
              Text(next.name).font(.title3.weight(.semibold))
            }
            Spacer()
            Text(timerInterval: now...max(now, next.date), countsDown: true)
              .font(.title3.monospacedDigit().weight(.semibold))
              .foregroundStyle(.tint)
          }
          .accessibilityElement(children: .combine)
        }
        ForEach(moments) { moment in
          let isNext = moment.key == next?.key
          LabeledContent {
            Text(moment.time).monospacedDigit()
          } label: {
            Text(moment.name)
          }
          .fontWeight(isNext ? .semibold : .regular)
          .foregroundStyle(moment.isPrayer ? .primary : .secondary)
        }
      } else {
        switch store.prayerLoading {
        case .failed:
          Button("تعذّر تحميل المواقيت. إعادة المحاولة") { store.send(.retryPrayerTapped) }
        default:
          ProgressView().frame(maxWidth: .infinity)
        }
      }
    } header: {
      Text("مواقيت الصلاة في \(store.governorate.nameAr)")
    } footer: {
      Menu {
        Picker("طريقة الحساب", selection: Binding(
          get: { store.prayerMethod },
          set: { store.send(.prayerMethodSelected($0)) }
        )) {
          ForEach(RoznamaData.shared.prayer.methods) { method in
            Text(method.name).tag(method.id)
          }
        }
      } label: {
        Text("طريقة الحساب: \(RoznamaData.shared.methodName(store.prayerMethod) ?? "—")")
          .font(.footnote)
      }
    }
  }
}

// MARK: - Ramadan and the next holiday

struct RoznamaSeasonSection: View {
  let now: Date

  var body: some View {
    Section {
      if let ramadan = RamadanStatus.on(now) {
        switch ramadan {
        case .upcoming(let year, let start, let daysLeft):
          CountdownRow(
            systemImage: "moon.stars.fill",
            title: "رمضان \(year)",
            subtitle: "يبدأ متوقّعاً في \(SyriaCalendar.label(start))",
            badge: RoznamaText.daysLeft(daysLeft)
          )
        case .during(let year, let day, let daysLeft):
          CountdownRow(
            systemImage: "moon.stars.fill",
            title: "اليوم \(day) من رمضان \(year)",
            subtitle: daysLeft == 0 ? "آخر أيام الشهر" : "يبقى \(RoznamaText.days(daysLeft))",
            badge: "رمضان كريم"
          )
        }
      }
      if let holiday = Holidays.next(onOrAfter: now) {
        let daysLeft = SyriaCalendar.days(from: now, to: holiday.date)
        CountdownRow(
          systemImage: "gift.fill",
          title: holiday.name,
          subtitle: SyriaCalendar.label(holiday.date, weekday: true),
          badge: daysLeft == 0 ? "اليوم" : RoznamaText.daysLeft(daysLeft)
        )
      }
    } header: {
      Text("المناسبة القادمة")
    }
  }
}

private struct CountdownRow: View {
  let systemImage: String
  let title: String
  let subtitle: String
  let badge: String

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: systemImage)
        .font(.title2)
        .foregroundStyle(.tint)
        .frame(width: 32)
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.body.weight(.semibold))
        Text(subtitle).font(.subheadline).foregroundStyle(.secondary)
      }
      Spacer()
      Pill(text: badge)
    }
    .accessibilityElement(children: .combine)
  }
}

enum RoznamaText {
  /// `يوم واحد`، `يومان`، `3 أيام`، `11 يوماً`.
  static func days(_ count: Int) -> String {
    switch count {
    case 1: "يوم واحد"
    case 2: "يومان"
    case 3...10: "\(count) أيام"
    default: "\(count) يوماً"
    }
  }

  static func daysLeft(_ count: Int) -> String {
    count == 1 ? "غداً" : "بعد \(days(count))"
  }
}

// MARK: - Holidays

struct RoznamaHolidaysSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    let today = SyriaCalendar.startOfDay(now)
    let holidays = Holidays.forYear(SyriaCalendar.year(now))
      .filter { !store.hidePassedHolidays || $0.date >= today }
    Section {
      Toggle("إخفاء العطل الماضية", isOn: Binding(
        get: { store.hidePassedHolidays },
        set: { _ in store.send(.hidePassedHolidaysToggled) }
      ))
      ForEach(holidays) { holiday in
        let passed = holiday.date < today
        VStack(alignment: .leading, spacing: 4) {
          HStack {
            Text(holiday.name).font(.body.weight(.medium))
            if holiday.isNew {
              Pill(text: "جديد", color: .green)
            }
            Spacer()
            Text(SyriaCalendar.label(holiday.date, year: false))
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
          Text(holiday.detail)
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .opacity(passed ? 0.5 : 1)
        .accessibilityElement(children: .combine)
        .accessibilityHint(passed ? "مضت" : "")
      }
    } header: {
      Text("العطل الرسمية \(String(SyriaCalendar.year(now)))")
    } footer: {
      Text("تواريخ الأعياد الدينية تقريبية وتتبع رؤية الهلال.")
    }
  }
}

// MARK: - Events

struct RoznamaEventsSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date
  @Environment(\.openURL) private var openURL

  var body: some View {
    Section {
      Toggle("كل المحافظات", isOn: Binding(
        get: { store.allGovernorateEvents },
        set: { _ in store.send(.allGovernorateEventsToggled) }
      ))
      if let events = store.events {
        let today = SyriaCalendar.isoDay(now)
        let upcoming = events.events
          .filter { $0.eventDate >= today }
          .sorted { ($0.eventDate, $0.eventTime ?? "") < ($1.eventDate, $1.eventTime ?? "") }
        if upcoming.isEmpty {
          Text("لا فعاليات قادمة").foregroundStyle(.secondary)
        }
        ForEach(upcoming, id: \.id) { event in
          Button {
            if let url = URL(string: event.url), url.scheme == "https" {
              openURL(url)
            }
          } label: {
            EventRow(event: event, showsProvince: store.allGovernorateEvents || events.isFallback)
          }
          .tint(.primary)
        }
      } else {
        switch store.eventsLoading {
        case .failed:
          Button("تعذّر تحميل الفعاليات. إعادة المحاولة") { store.send(.retryEventsTapped) }
        default:
          ProgressView().frame(maxWidth: .infinity)
        }
      }
    } header: {
      Text("الفعاليات")
    } footer: {
      if store.events?.isFallback == true, !store.allGovernorateEvents {
        Text("لا فعاليات في \(store.governorate.nameAr)، فهذه من محافظات أخرى.")
      } else {
        Text("من منصة فعالية.")
      }
    }
  }
}

private struct EventRow: View {
  let event: TodayEvent
  let showsProvince: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(event.name).font(.body.weight(.medium)).multilineTextAlignment(.leading)
      HStack(spacing: 6) {
        if let category = event.category.nonEmpty {
          Pill(text: category, color: .secondary)
        }
        if event.isFree {
          Pill(text: "مجاني", color: .green)
        }
      }
      Label(dateLine, systemImage: "calendar")
        .font(.caption)
        .foregroundStyle(.secondary)
      Label(placeLine, systemImage: event.isOnline ? "globe" : "mappin")
        .font(.caption)
        .foregroundStyle(.secondary)
        .lineLimit(2)
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }

  private var dateLine: String {
    let date = SyriaCalendar.parseISODay(event.eventDate).map { SyriaCalendar.label($0, weekday: true) } ?? event.eventDate
    guard let time = event.eventTime.nonEmpty else { return date }
    return "\(date) - \(time.prefix(5))"
  }

  private var placeLine: String {
    let place = event.isOnline ? "عبر الإنترنت" : event.address
    guard showsProvince else { return place }
    let province = SyrianGovernorate.nameAr(forEventProvince: event.province) ?? event.provinceName
    return [province, place].filter { !$0.isEmpty }.joined(separator: "، ")
  }
}
