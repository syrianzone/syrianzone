import ComposableArchitecture
import SwiftUI

// The Roznama's top sections. Each takes `now` from the screen's once-a-minute
// timeline, so the day, the next prayer and the countdowns move together.

// MARK: - Ramadan

/// The web's banner: how long until Ramadan, and the imsakiya.
struct RoznamaRamadanSection: View {
  let now: Date

  var body: some View {
    if let ramadan = RamadanStatus.on(now) {
      Section {
        VStack(alignment: .leading, spacing: 4) {
          Text("كم باقي على رمضان \(String(ramadan.hijriYear))؟")
            .font(.headline)
          Text(status(ramadan))
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.tint)
          Text("الغرة الفلكية المتوقعة: \(SyriaCalendar.label(ramadan.start))، مواعيد الإمساك والفجر والإفطار لجميع المحافظات.")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        NavigationLink(state: Route.State.ramadan(RamadanFeature.State())) {
          Label("عرض إمساكية رمضان", systemImage: "moon.stars")
        }
      }
    }
  }

  private func status(_ ramadan: RamadanStatus) -> String {
    switch ramadan.phase {
    case .upcoming(let daysLeft): "متبقٍ \(RoznamaText.days(daysLeft))"
    case .during: "شهر رمضان جارٍ حالياً"
    case .after: "إمساكية رمضان \(String(ramadan.hijriYear)) هـ / \(String(SyriaCalendar.year(ramadan.start))) م"
    }
  }
}

// MARK: - Today

struct RoznamaTodaySection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 6) {
        TimelineView(.periodic(from: .now, by: 1)) { context in
          Text(RoznamaText.clock(context.date))
            .font(.system(.largeTitle, design: .rounded).weight(.bold))
            .monospacedDigit()
        }
        Text(SyriaCalendar.label(now, weekday: true))
          .font(.headline)
        Text(store.prayer?.hijriLabel ?? SyriaCalendar.hijriLabel(now))
          .font(.subheadline)
          .foregroundStyle(.tint)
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
        Label("المدينة", systemImage: "mappin.and.ellipse")
      }
      .tint(.primary)

      if let weather = store.weather {
        WeatherRow(weather: weather, place: store.governorate.nameAr)
      }
    } footer: {
      Text("المدينة للمواقيت والطقس والفعاليات. الوقت بتوقيت دمشق.")
    }
  }
}

private struct WeatherRow: View {
  let weather: Weather
  let place: String

  var body: some View {
    let labels = RoznamaData.shared.weather
    VStack(alignment: .leading, spacing: 12) {
      HStack(spacing: 12) {
        WeatherImage(symbol: WeatherSymbols.current(weather.icon))
          .font(.largeTitle)
          .accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 2) {
          Text("الطقس في \(place)").font(.caption).foregroundStyle(.secondary)
          Text("\(weather.temp)°C").font(.title2.weight(.semibold))
          if let description = labels.text(for: weather.description) {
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
              WeatherImage(symbol: WeatherSymbols.forecast(day.code))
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

/// A weather symbol in the web's colour (`WeatherIcon`). SF Symbols'
/// multicolour clouds are white, and a light card hides them.
private struct WeatherImage: View {
  let symbol: String

  var body: some View {
    Image(systemName: symbol)
      .symbolRenderingMode(.hierarchical)
      .foregroundStyle(color)
  }

  private var color: Color {
    switch symbol {
    case "sun.max.fill": .yellow
    case "cloud.sun.fill", "cloud.moon.fill": .orange
    case "cloud.drizzle.fill", "cloud.rain.fill", "cloud.heavyrain.fill": .blue
    case "cloud.bolt.rain.fill": .purple
    default: .gray
    }
  }
}

// MARK: - The next occasion

/// The next official holiday with the days left, and the next event.
struct RoznamaNextSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    Section {
      if let holiday = Holidays.next(onOrAfter: now) {
        let daysLeft = SyriaCalendar.days(from: now, to: holiday.date)
        HStack(spacing: 12) {
          VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
              Text(holiday.name).font(.headline)
              if holiday.isNew {
                Pill(text: "جديد", color: .green)
              }
            }
            Text(holiday.detail).font(.caption).foregroundStyle(.secondary)
            Label(SyriaCalendar.label(holiday.date, weekday: true), systemImage: "calendar")
              .font(.caption.weight(.medium))
              .foregroundStyle(.tint)
          }
          Spacer()
          VStack(spacing: 2) {
            Text("متبقٍ عليها").font(.caption2)
            Text("\(daysLeft)")
              .font(.system(.title, design: .rounded).weight(.heavy))
              .monospacedDigit()
            Text(RoznamaText.dayUnit(daysLeft)).font(.caption2)
          }
          .foregroundStyle(.tint)
          .padding(12)
          .frame(minWidth: 88)
          .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
      }
      if let event = store.state.upcomingEvents(on: now).first {
        Link(destination: event.link) {
          HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
              Label("الفعالية القادمة: \(event.name)", systemImage: "sparkles")
                .font(.subheadline.weight(.semibold))
                .multilineTextAlignment(.leading)
              Text(event.summary).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            Label("التفاصيل", systemImage: "arrow.up.forward").font(.caption.weight(.semibold))
          }
        }
        .accessibilityElement(children: .combine)
      }
    } header: {
      Text("المناسبة القادمة")
    }
  }
}

// MARK: - Prayer

struct RoznamaPrayerSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    Section {
      if let prayer = store.prayer {
        let moments = PrayerSchedule.moments(prayer.timings.additionalProperties, on: now)
        let next = PrayerSchedule.next(in: moments, after: now)
        let active = PrayerSchedule.active(in: moments, at: now)
        if let next {
          // At accessibility text sizes the time left goes under the name.
          let stacked = dynamicTypeSize.isAccessibilitySize
          HStack(spacing: 12) {
            Image(systemName: next.systemImage)
              .font(.title2)
              .legibleTint()
              .frame(width: 32)
              .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
              Text(next.isPrayer ? "صلاة \(next.name)" : next.name).font(.headline)
              if stacked {
                remaining(until: next.date)
              }
            }
            Spacer()
            if !stacked {
              remaining(until: next.date)
            }
          }
          .padding(.vertical, 4)
          .accessibilityElement(children: .combine)
        }
        ForEach(moments) { moment in
          MomentRow(moment: moment, isActive: moment.key == active?.key, isNext: moment.key == next?.key)
        }
      } else {
        switch store.prayerLoading {
        case .failed:
          Button("تعذّر تحميل المواقيت. إعادة المحاولة") { store.send(.retryPrayerTapped) }
        default:
          ProgressView().frame(maxWidth: .infinity)
        }
      }
      Picker(selection: Binding(
        get: { store.prayerMethod },
        set: { store.send(.prayerMethodSelected($0)) }
      )) {
        ForEach(RoznamaData.shared.prayer.methods) { method in
          Text(method.name).tag(method.id)
        }
      } label: {
        Label("طريقة الحساب", systemImage: "function")
      }
      .tint(.primary)
    } header: {
      Text("مواقيت الصلاة في \(store.governorate.nameAr)")
    } footer: {
      VStack(alignment: .leading, spacing: 4) {
        Text(methodNote)
        if let error = store.accountSaveError {
          Text(error).foregroundStyle(.red)
        }
      }
    }
  }

  /// `04:35:10` left, as the web's `formatDuration` writes it.
  private func remaining(until date: Date) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text("المتبقي").font(.caption).foregroundStyle(.secondary)
      TimelineView(.periodic(from: .now, by: 1)) { context in
        Text(PrayerSchedule.countdown(from: context.date, to: date))
          .font(.system(.title3, design: .rounded).weight(.bold))
          .monospacedDigit()
          .foregroundStyle(.tint)
      }
    }
  }

  /// The web's line under the times.
  private var methodNote: String {
    let data = RoznamaData.shared.prayer
    guard store.prayerMethod != data.defaultMethod, let method = data.methods.first(where: { $0.id == store.prayerMethod }) else {
      return "طريقة رابطة العالم الإسلامي (فجر 18° وعشاء 17°)، معتمد من وزارة الأوقاف."
    }
    return "طريقة \(method.name) (\(method.detail))، اخترتها أعلاه."
  }
}

/// One of the six times: the one it is now says so, the next one is bold.
private struct MomentRow: View {
  let moment: PrayerMoment
  let isActive: Bool
  let isNext: Bool
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    // At accessibility text sizes the pill and the time go under the name.
    let stacked = dynamicTypeSize.isAccessibilitySize
    HStack(spacing: 12) {
      Image(systemName: moment.systemImage)
        .foregroundStyle(moment.isPrayer ? Color.accentColor : .orange)
        .frame(width: 24)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 4) {
        Text(moment.name)
        if stacked {
          if isActive {
            Pill(text: "الآن")
          }
          Text(moment.time).monospacedDigit()
        }
      }
      if isActive, !stacked {
        Pill(text: "الآن")
      }
      Spacer()
      if !stacked {
        Text(moment.time).monospacedDigit()
      }
    }
    .fontWeight(isActive || isNext ? .semibold : .regular)
    .foregroundStyle(moment.isPrayer ? .primary : .secondary)
    .listRowBackground(isActive ? Color.accentColor.opacity(0.15) : nil)
    .accessibilityElement(children: .combine)
  }
}
